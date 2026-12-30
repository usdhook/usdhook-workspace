package sqlite

import (
	"context"
	"database/sql"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"sort"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"github.com/usdhook/usdhook-workspace/pkg/api/httputil"
	"github.com/usdhook/usdhook-workspace/pkg/domain"
)

func normalizeFinanceFilter(f domain.FinanceFilter) (domain.FinanceFilter, error) {
	f.TenantID = strings.TrimSpace(f.TenantID)
	if f.TenantID == "" {
		return f, fmt.Errorf("%w: tenant_id is required", domain.ErrInvalidInput)
	}
	f.ProjectID = strings.TrimSpace(f.ProjectID)
	f.Chain = strings.ToLower(strings.TrimSpace(f.Chain))
	f.Asset = strings.ToUpper(strings.TrimSpace(f.Asset))
	if f.Location == nil {
		f.Location = time.UTC
	}
	if f.Now.IsZero() {
		f.Now = time.Now().UTC()
	} else {
		f.Now = f.Now.UTC()
	}
	if f.From.IsZero() || f.To.IsZero() || !f.To.After(f.From) {
		return f, fmt.Errorf("%w: valid [from, to) range is required", domain.ErrInvalidInput)
	}
	if f.To.Sub(f.From) > domain.MaxFinanceSpanDays*24*time.Hour {
		return f, fmt.Errorf("%w: date range exceeds maximum of %d days", domain.ErrInvalidInput, domain.MaxFinanceSpanDays)
	}
	gran, err := domain.ResolveFinanceGranularity(f.Granularity, f.From, f.To)
	if err != nil {
		return f, err
	}
	f.Granularity = gran

	if f.Page <= 0 {
		f.Page = 1
	}
	if f.Limit <= 0 {
		f.Limit = domain.DefaultLedgerLimit
	}
	if f.Limit > domain.MaxLedgerLimit {
		f.Limit = domain.MaxLedgerLimit
	}
	if f.Offset <= 0 && f.Page > 1 {
		f.Offset = (f.Page - 1) * f.Limit
	}
	if f.Offset < 0 {
		f.Offset = 0
	}
	return f, nil
}

func (s *Store) verifyFinanceProjectOwnership(ctx context.Context, tenantID, projectID string) error {
	if projectID == "" {
		return nil
	}
	var one int
	err := s.ReadDB().QueryRowContext(ctx,
		`SELECT 1 FROM projects WHERE tenant_id = ? AND id = ?`,
		tenantID, projectID,
	).Scan(&one)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.ErrNotFound
	}
	return err
}

func appendOrderScopeFilters(where []string, args []any, alias string, f domain.FinanceFilter) ([]string, []any) {
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	if f.ProjectID != "" {
		where = append(where, prefix+"project_id = ?")
		args = append(args, f.ProjectID)
	}
	if f.Chain != "" {
		where = append(where, prefix+"chain = ?")
		args = append(args, f.Chain)
	}
	if f.Asset != "" {
		where = append(where, prefix+"asset = ?")
		args = append(args, f.Asset)
	}
	return where, args
}

func computeDeltaPct(current, prev decimal.Decimal) *string {
	if prev.IsZero() {
		return nil
	}
	pct := current.Sub(prev).Mul(decimal.NewFromInt(100)).Div(prev).StringFixed(2)
	return &pct
}

func formatBucket(t time.Time, granularity string, multiDayHours bool) (key, label string) {
	switch granularity {
	case domain.FinanceGranularityHour:
		key = t.Format("2006-01-02T15:00")
		if multiDayHours {
			label = t.Format("01-02 15:00")
		} else {
			label = t.Format("15:04")
		}
	case domain.FinanceGranularityMonth:
		key = t.Format("2006-01")
		label = key
	default:
		key = t.Format("2006-01-02")
		label = t.Format("01-02")
	}
	return key, label
}

type seriesAcc struct {
	bucketKey  string
	label      string
	volume     decimal.Decimal
	orderCount int
	byAsset    map[string]decimal.Decimal
	byChain    map[string]decimal.Decimal
}

func initSeriesBuckets(from, to time.Time, loc *time.Location, granularity string) ([]*seriesAcc, map[string]*seriesAcc) {
	fromLocal := from.In(loc)
	toLocal := to.In(loc)
	multiDayHours := to.Sub(from) > 24*time.Hour

	var cur time.Time
	switch granularity {
	case domain.FinanceGranularityHour:
		cur = time.Date(fromLocal.Year(), fromLocal.Month(), fromLocal.Day(), fromLocal.Hour(), 0, 0, 0, loc)
	case domain.FinanceGranularityMonth:
		cur = time.Date(fromLocal.Year(), fromLocal.Month(), 1, 0, 0, 0, 0, loc)
	default:
		cur = time.Date(fromLocal.Year(), fromLocal.Month(), fromLocal.Day(), 0, 0, 0, 0, loc)
	}

	var list []*seriesAcc
	byKey := make(map[string]*seriesAcc)

	for cur.Before(toLocal) {
		key, label := formatBucket(cur, granularity, multiDayHours)
		if _, exists := byKey[key]; !exists {
			b := &seriesAcc{
				bucketKey: key,
				label:     label,
				byAsset:   make(map[string]decimal.Decimal),
				byChain:   make(map[string]decimal.Decimal),
			}
			list = append(list, b)
			byKey[key] = b
		}
		switch granularity {
		case domain.FinanceGranularityHour:
			cur = cur.Add(time.Hour)
		case domain.FinanceGranularityMonth:
			cur = cur.AddDate(0, 1, 0)
		default:
			cur = cur.AddDate(0, 0, 1)
		}
	}
	return list, byKey
}

type breakdownAcc struct {
	key        string
	label      string
	volume     decimal.Decimal
	orderCount int
}

func finalizeBreakdown(m map[string]*breakdownAcc, totalVolume decimal.Decimal) []domain.FinanceBreakdownItem {
	items := make([]*breakdownAcc, 0, len(m))
	for _, v := range m {
		items = append(items, v)
	}
	sort.Slice(items, func(i, j int) bool {
		if cmp := items[i].volume.Cmp(items[j].volume); cmp != 0 {
			return cmp > 0
		}
		if items[i].orderCount != items[j].orderCount {
			return items[i].orderCount > items[j].orderCount
		}
		return items[i].key < items[j].key
	})
	out := make([]domain.FinanceBreakdownItem, 0, len(items))
	hundred := decimal.NewFromInt(100)
	for _, it := range items {
		share := "0.00"
		if !totalVolume.IsZero() {
			share = it.volume.Mul(hundred).Div(totalVolume).StringFixed(2)
		}
		out = append(out, domain.FinanceBreakdownItem{
			Key:        it.key,
			Label:      it.label,
			VolumeUSD:  it.volume.String(),
			OrderCount: it.orderCount,
			SharePct:   share,
		})
	}
	return out
}

func decimalMapToStrings(m map[string]decimal.Decimal) map[string]string {
	out := make(map[string]string, len(m))
	for k, v := range m {
		out[k] = v.String()
	}
	return out
}

func (s *Store) loadChainLabels(ctx context.Context) map[string]string {
	labels := make(map[string]string)
	rows, err := s.ReadDB().QueryContext(ctx, `SELECT chain_id, name FROM chain_configs`)
	if err != nil {
		return labels
	}
	defer rows.Close()
	for rows.Next() {
		var id, name string
		if err := rows.Scan(&id, &name); err == nil && id != "" && name != "" {
			labels[strings.ToLower(id)] = name
		}
	}
	return labels
}

// GetFinanceReport computes the full Finance & Asset Dashboard payload strictly on s.ReadDB()
// using Go shopspring/decimal accumulation (zero SQL float CAST/SUM).
func (s *Store) GetFinanceReport(ctx context.Context, rawFilter domain.FinanceFilter) (*domain.FinanceReport, error) {
	f, err := normalizeFinanceFilter(rawFilter)
	if err != nil {
		return nil, err
	}
	if err := s.verifyFinanceProjectOwnership(ctx, f.TenantID, f.ProjectID); err != nil {
		return nil, err
	}

	db := s.ReadDB()
	chainLabels := s.loadChainLabels(ctx)

	// 1. Today's Revenue & Same-Time Yesterday (independent of selected period).
	localNow := f.Now.In(f.Location)
	todayStart := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), 0, 0, 0, 0, f.Location)
	elapsed := localNow.Sub(todayStart)
	prevDayStart := todayStart.AddDate(0, 0, -1)
	prevDaySameTime := prevDayStart.Add(elapsed)
	prevInclusive := true
	// Guard against 25-hour DST fall-back days where elapsed >= 24h would otherwise overlap into today.
	if !prevDaySameTime.Before(todayStart) {
		prevDaySameTime = todayStart
		prevInclusive = false
	}

	todayVol, todayCount, todayByAsset, err := s.queryConfirmedWindow(ctx, db, f, todayStart.UTC(), f.Now.UTC(), true)
	if err != nil {
		return nil, err
	}
	prevSameTimeVol, _, _, err := s.queryConfirmedWindow(ctx, db, f, prevDayStart.UTC(), prevDaySameTime.UTC(), prevInclusive)
	if err != nil {
		return nil, err
	}

	// 2. Selected Period Confirmed Revenue, Overpaid Excess, Series, Breakdown & Wallets.
	seriesList, seriesByKey := initSeriesBuckets(f.From, f.To, f.Location, f.Granularity)
	multiDayHours := f.To.Sub(f.From) > 24*time.Hour

	periodWhere := []string{
		"o.tenant_id = ?",
		"o.status IN ('paid', 'overpaid')",
		"o.paid_at IS NOT NULL",
		"o.paid_at >= ?",
		"o.paid_at < ?",
	}
	periodArgs := []any{f.TenantID, f.From.UTC(), f.To.UTC()}
	periodWhere, periodArgs = appendOrderScopeFilters(periodWhere, periodArgs, "o", f)

	rows, err := db.QueryContext(ctx, `
		SELECT o.project_id, COALESCE(p.name, o.project_id),
		       COALESCE(o.chain, ''), COALESCE(o.asset, ''), COALESCE(o.receive_address, ''),
		       COALESCE(o.expected_amount, '0'), o.paid_amount, o.status, o.paid_at
		FROM orders o
		LEFT JOIN projects p ON p.id = o.project_id AND p.tenant_id = o.tenant_id
		WHERE `+strings.Join(periodWhere, " AND "), periodArgs...)
	if err != nil {
		return nil, err
	}

	type walletKey struct {
		chain string
		asset string
		addr  string
	}
	type walletAcc struct {
		chain      string
		asset      string
		addr       string
		volume     decimal.Decimal
		orderCount int
		lastPaidAt time.Time
	}

	var (
		periodVol      decimal.Decimal
		periodCount    int
		overpaidCount  int
		overpaidExcess decimal.Decimal
	)
	periodByAsset := make(map[string]decimal.Decimal)
	chainMap := make(map[string]*breakdownAcc)
	assetMap := make(map[string]*breakdownAcc)
	projectMap := make(map[string]*breakdownAcc)
	walletMap := make(map[walletKey]*walletAcc)

	for rows.Next() {
		var (
			projectID, projectName, ch, asset, recvAddr, expStr, paidStr, statusStr string
			paidAt                                                                  time.Time
		)
		if err := rows.Scan(&projectID, &projectName, &ch, &asset, &recvAddr, &expStr, &paidStr, &statusStr, &paidAt); err != nil {
			_ = rows.Close()
			return nil, err
		}
		paidAmt, err := decimal.NewFromString(paidStr)
		if err != nil {
			_ = rows.Close()
			return nil, fmt.Errorf("parse paid_amount %q: %w", paidStr, err)
		}
		expAmt := decimal.Zero
		if expStr != "" {
			if expAmt, err = decimal.NewFromString(expStr); err != nil {
				_ = rows.Close()
				return nil, fmt.Errorf("parse expected_amount %q: %w", expStr, err)
			}
		}

		chKey := strings.ToLower(strings.TrimSpace(ch))
		assetKey := strings.ToUpper(strings.TrimSpace(asset))
		paidUTC := paidAt.UTC()

		periodVol = periodVol.Add(paidAmt)
		periodCount++
		if assetKey != "" {
			periodByAsset[assetKey] = periodByAsset[assetKey].Add(paidAmt)
		}

		if statusStr == string(domain.OrderStatusOverpaid) {
			overpaidCount++
			if diff := paidAmt.Sub(expAmt); diff.IsPositive() {
				overpaidExcess = overpaidExcess.Add(diff)
			}
		}

		bKey, _ := formatBucket(paidUTC.In(f.Location), f.Granularity, multiDayHours)
		if bucket, ok := seriesByKey[bKey]; ok {
			bucket.volume = bucket.volume.Add(paidAmt)
			bucket.orderCount++
			if assetKey != "" {
				bucket.byAsset[assetKey] = bucket.byAsset[assetKey].Add(paidAmt)
			}
			if chKey != "" {
				bucket.byChain[chKey] = bucket.byChain[chKey].Add(paidAmt)
			}
		}

		if chKey != "" {
			acc, ok := chainMap[chKey]
			if !ok {
				lbl := chainLabels[chKey]
				if lbl == "" {
					lbl = chKey
				}
				acc = &breakdownAcc{key: chKey, label: lbl}
				chainMap[chKey] = acc
			}
			acc.volume = acc.volume.Add(paidAmt)
			acc.orderCount++
		}

		if assetKey != "" {
			acc, ok := assetMap[assetKey]
			if !ok {
				acc = &breakdownAcc{key: assetKey, label: assetKey}
				assetMap[assetKey] = acc
			}
			acc.volume = acc.volume.Add(paidAmt)
			acc.orderCount++
		}

		if projectID != "" {
			acc, ok := projectMap[projectID]
			if !ok {
				lbl := projectName
				if lbl == "" {
					lbl = projectID
				}
				acc = &breakdownAcc{key: projectID, label: lbl}
				projectMap[projectID] = acc
			}
			acc.volume = acc.volume.Add(paidAmt)
			acc.orderCount++
		}

		if recvAddr != "" {
			wk := walletKey{chain: chKey, asset: assetKey, addr: recvAddr}
			wa, ok := walletMap[wk]
			if !ok {
				wa = &walletAcc{chain: chKey, asset: assetKey, addr: recvAddr}
				walletMap[wk] = wa
			}
			wa.volume = wa.volume.Add(paidAmt)
			wa.orderCount++
			if paidUTC.After(wa.lastPaidAt) {
				wa.lastPaidAt = paidUTC
			}
		}
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, err
	}
	_ = rows.Close()

	// 3. Previous Period Volume (same duration immediately preceding [From, To)).
	prevSpan := f.To.Sub(f.From)
	prevPeriodVol, _, _, err := s.queryConfirmedWindow(ctx, db, f, f.From.Add(-prevSpan).UTC(), f.From.UTC(), false)
	if err != nil {
		return nil, err
	}

	// 4. Conversion & AOV within [From, To) by created_at.
	createdWhere := []string{
		"tenant_id = ?",
		"created_at >= ?",
		"created_at < ?",
	}
	createdArgs := []any{f.TenantID, f.From.UTC(), f.To.UTC()}
	createdWhere, createdArgs = appendOrderScopeFilters(createdWhere, createdArgs, "", f)

	var totalCreated, convertedCreated int
	cRows, err := db.QueryContext(ctx, `SELECT status FROM orders WHERE `+strings.Join(createdWhere, " AND "), createdArgs...)
	if err != nil {
		return nil, err
	}
	for cRows.Next() {
		var st string
		if err := cRows.Scan(&st); err != nil {
			_ = cRows.Close()
			return nil, err
		}
		totalCreated++
		if st == string(domain.OrderStatusPaid) || st == string(domain.OrderStatusOverpaid) {
			convertedCreated++
		}
	}
	if err := cRows.Err(); err != nil {
		_ = cRows.Close()
		return nil, err
	}
	_ = cRows.Close()

	successRate := "0.00"
	if totalCreated > 0 {
		successRate = decimal.NewFromInt(int64(convertedCreated)).
			Mul(decimal.NewFromInt(100)).
			Div(decimal.NewFromInt(int64(totalCreated))).
			StringFixed(2)
	}
	aovUSD := "0.00"
	if periodCount > 0 {
		aovUSD = periodVol.Div(decimal.NewFromInt(int64(periodCount))).StringFixed(2)
	}

	// 5. Underpaid Exceptions (excluded from confirmed revenue; attributed by COALESCE(paid_at, updated_at, created_at)).
	underWhere := []string{
		"tenant_id = ?",
		"status = 'underpaid'",
		"COALESCE(paid_at, updated_at, created_at) >= ?",
		"COALESCE(paid_at, updated_at, created_at) < ?",
	}
	underArgs := []any{f.TenantID, f.From.UTC(), f.To.UTC()}
	underWhere, underArgs = appendOrderScopeFilters(underWhere, underArgs, "", f)

	var (
		underpaidCount     int
		underpaidPaid      decimal.Decimal
		underpaidShortfall decimal.Decimal
	)
	uRows, err := db.QueryContext(ctx, `
		SELECT COALESCE(expected_amount, '0'), paid_amount
		FROM orders
		WHERE `+strings.Join(underWhere, " AND "), underArgs...)
	if err != nil {
		return nil, err
	}
	for uRows.Next() {
		var expStr, paidStr string
		if err := uRows.Scan(&expStr, &paidStr); err != nil {
			_ = uRows.Close()
			return nil, err
		}
		expAmt := decimal.Zero
		if expStr != "" {
			var parseErr error
			if expAmt, parseErr = decimal.NewFromString(expStr); parseErr != nil {
				_ = uRows.Close()
				return nil, fmt.Errorf("parse underpaid expected_amount %q: %w", expStr, parseErr)
			}
		}
		paidAmt, parseErr := decimal.NewFromString(paidStr)
		if parseErr != nil {
			_ = uRows.Close()
			return nil, fmt.Errorf("parse underpaid paid_amount %q: %w", paidStr, parseErr)
		}
		underpaidCount++
		underpaidPaid = underpaidPaid.Add(paidAmt)
		if short := expAmt.Sub(paidAmt); short.IsPositive() {
			underpaidShortfall = underpaidShortfall.Add(short)
		}
	}
	if err := uRows.Err(); err != nil {
		_ = uRows.Close()
		return nil, err
	}
	_ = uRows.Close()

	// 6. Orphan / Unmatched Transactions (is_reorged = 0, detected_at in [From, To)).
	orphanWhere := []string{
		"tenant_id = ?",
		"match_status = 'unmatched'",
		"is_reorged = 0",
		"detected_at >= ?",
		"detected_at < ?",
	}
	orphanArgs := []any{f.TenantID, f.From.UTC(), f.To.UTC()}
	orphanWhere, orphanArgs = appendOrderScopeFilters(orphanWhere, orphanArgs, "", f)

	var (
		orphanCount  int
		orphanVolume decimal.Decimal
	)
	oRows, err := db.QueryContext(ctx, `
		SELECT amount FROM chain_transactions
		WHERE `+strings.Join(orphanWhere, " AND "), orphanArgs...)
	if err != nil {
		return nil, err
	}
	for oRows.Next() {
		var amtStr string
		if err := oRows.Scan(&amtStr); err != nil {
			_ = oRows.Close()
			return nil, err
		}
		if amt, err := decimal.NewFromString(amtStr); err == nil {
			orphanCount++
			orphanVolume = orphanVolume.Add(amt)
		}
	}
	if err := oRows.Err(); err != nil {
		_ = oRows.Close()
		return nil, err
	}
	_ = oRows.Close()

	// Finalize series & wallets.
	seriesOut := make([]domain.FinanceSeriesPoint, 0, len(seriesList))
	for _, b := range seriesList {
		seriesOut = append(seriesOut, domain.FinanceSeriesPoint{
			BucketKey:  b.bucketKey,
			Label:      b.label,
			VolumeUSD:  b.volume.String(),
			OrderCount: b.orderCount,
			ByAsset:    decimalMapToStrings(b.byAsset),
			ByChain:    decimalMapToStrings(b.byChain),
		})
	}

	walletList := make([]*walletAcc, 0, len(walletMap))
	for _, w := range walletMap {
		walletList = append(walletList, w)
	}
	sort.Slice(walletList, func(i, j int) bool {
		if cmp := walletList[i].volume.Cmp(walletList[j].volume); cmp != 0 {
			return cmp > 0
		}
		if walletList[i].orderCount != walletList[j].orderCount {
			return walletList[i].orderCount > walletList[j].orderCount
		}
		return walletList[i].addr < walletList[j].addr
	})
	walletsOut := make([]domain.FinanceWalletSummary, 0, len(walletList))
	for _, w := range walletList {
		t := w.lastPaidAt
		walletsOut = append(walletsOut, domain.FinanceWalletSummary{
			Chain:          w.chain,
			Asset:          w.asset,
			ReceiveAddress: w.addr,
			VolumeUSD:      w.volume.String(),
			OrderCount:     w.orderCount,
			LastPaidAt:     &t,
		})
	}

	return &domain.FinanceReport{
		Today: domain.FinanceTodaySummary{
			VolumeUSD:       todayVol.String(),
			OrderCount:      todayCount,
			PrevSameTimeUSD: prevSameTimeVol.String(),
			DeltaPct:        computeDeltaPct(todayVol, prevSameTimeVol),
			ByAsset:         decimalMapToStrings(todayByAsset),
		},
		Period: domain.FinancePeriodSummary{
			From:               f.From.In(f.Location).Format(time.RFC3339),
			To:                 f.To.In(f.Location).Format(time.RFC3339),
			Timezone:           f.Location.String(),
			VolumeUSD:          periodVol.String(),
			OrderCount:         periodCount,
			PrevPeriodUSD:      prevPeriodVol.String(),
			DeltaPct:               computeDeltaPct(periodVol, prevPeriodVol),
			TotalCreatedOrders:     totalCreated,
			ConvertedCreatedOrders: convertedCreated,
			SuccessRatePct:         successRate,
			AOVUSD:             aovUSD,
			ByAsset:            decimalMapToStrings(periodByAsset),
		},
		Exceptions: domain.FinanceExceptionsSummary{
			UnderpaidCount:        underpaidCount,
			UnderpaidPaidUSD:      underpaidPaid.String(),
			UnderpaidShortfallUSD: underpaidShortfall.String(),
			OverpaidCount:         overpaidCount,
			OverpaidExcessUSD:     overpaidExcess.String(),
			OrphanCount:           orphanCount,
			OrphanVolumeUSD:       orphanVolume.String(),
		},
		Granularity: f.Granularity,
		Series:      seriesOut,
		Breakdown: domain.FinanceBreakdown{
			ByChain:   finalizeBreakdown(chainMap, periodVol),
			ByAsset:   finalizeBreakdown(assetMap, periodVol),
			ByProject: finalizeBreakdown(projectMap, periodVol),
		},
		Wallets: walletsOut,
	}, nil
}

func (s *Store) queryConfirmedWindow(ctx context.Context, db *sql.DB, f domain.FinanceFilter, fromUTC, toUTC time.Time, inclusiveEnd bool) (decimal.Decimal, int, map[string]decimal.Decimal, error) {
	endOp := "paid_at < ?"
	if inclusiveEnd {
		endOp = "paid_at <= ?"
	}
	where := []string{
		"tenant_id = ?",
		"status IN ('paid', 'overpaid')",
		"paid_at IS NOT NULL",
		"paid_at >= ?",
		endOp,
	}
	args := []any{f.TenantID, fromUTC, toUTC}
	where, args = appendOrderScopeFilters(where, args, "", f)

	rows, err := db.QueryContext(ctx, `
		SELECT COALESCE(asset, ''), paid_amount
		FROM orders
		WHERE `+strings.Join(where, " AND "), args...)
	if err != nil {
		return decimal.Zero, 0, nil, err
	}
	defer rows.Close()

	var (
		total decimal.Decimal
		count int
	)
	byAsset := make(map[string]decimal.Decimal)
	for rows.Next() {
		var asset, paidStr string
		if err := rows.Scan(&asset, &paidStr); err != nil {
			return decimal.Zero, 0, nil, err
		}
		amt, err := decimal.NewFromString(paidStr)
		if err != nil {
			return decimal.Zero, 0, nil, err
		}
		total = total.Add(amt)
		count++
		if a := strings.ToUpper(strings.TrimSpace(asset)); a != "" {
			byAsset[a] = byAsset[a].Add(amt)
		}
	}
	return total, count, byAsset, rows.Err()
}

// ListFinanceLedger returns paginated settled (paid/overpaid) orders in [From, To) ordered by paid_at DESC.
func (s *Store) ListFinanceLedger(ctx context.Context, rawFilter domain.FinanceFilter) (*domain.FinanceLedgerPage, error) {
	f, err := normalizeFinanceFilter(rawFilter)
	if err != nil {
		return nil, err
	}
	if err := s.verifyFinanceProjectOwnership(ctx, f.TenantID, f.ProjectID); err != nil {
		return nil, err
	}

	db := s.ReadDB()
	where := []string{
		"o.tenant_id = ?",
		"o.status IN ('paid', 'overpaid')",
		"o.paid_at IS NOT NULL",
		"o.paid_at >= ?",
		"o.paid_at < ?",
	}
	args := []any{f.TenantID, f.From.UTC(), f.To.UTC()}
	where, args = appendOrderScopeFilters(where, args, "o", f)
	whereClause := " WHERE " + strings.Join(where, " AND ")

	var total int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(1) FROM orders o`+whereClause, args...).Scan(&total); err != nil {
		return nil, err
	}

	queryArgs := append(append([]any{}, args...), f.Limit, f.Offset)
	rows, err := db.QueryContext(ctx, `
		SELECT o.id, o.merchant_order_id, o.project_id, COALESCE(p.name, o.project_id),
		       COALESCE(o.chain, ''), COALESCE(o.asset, ''), COALESCE(o.receive_address, ''),
		       COALESCE(o.expected_amount, '0'), o.paid_amount, o.status, o.paid_at,
		       COALESCE((
		           SELECT t.tx_hash FROM chain_transactions t
		           WHERE t.order_id = o.id AND t.is_reorged = 0
		           ORDER BY t.detected_at DESC LIMIT 1
		       ), '')
		FROM orders o
		LEFT JOIN projects p ON p.id = o.project_id AND p.tenant_id = o.tenant_id`+
		whereClause+`
		ORDER BY o.paid_at DESC, o.id DESC
		LIMIT ? OFFSET ?`, queryArgs...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.FinanceLedgerItem, 0)
	for rows.Next() {
		item, err := scanFinanceLedgerItem(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return &domain.FinanceLedgerPage{
		Items: items,
		Total: total,
		Page:  f.Page,
		Limit: f.Limit,
	}, nil
}

func scanFinanceLedgerItem(rs rowScanner) (domain.FinanceLedgerItem, error) {
	var (
		it            domain.FinanceLedgerItem
		expStr, paidS string
		paidAt        time.Time
	)
	err := rs.Scan(
		&it.OrderID, &it.MerchantOrderID, &it.ProjectID, &it.ProjectName,
		&it.Chain, &it.Asset, &it.ReceiveAddress,
		&expStr, &paidS, &it.Status, &paidAt, &it.TxHash,
	)
	if err != nil {
		return it, err
	}
	expAmt := decimal.Zero
	if expStr != "" {
		if expAmt, err = decimal.NewFromString(expStr); err != nil {
			return it, err
		}
	}
	paidAmt, err := decimal.NewFromString(paidS)
	if err != nil {
		return it, err
	}
	it.ExpectedAmount = expAmt.String()
	it.PaidAmount = paidAmt.String()
	it.DiffAmount = paidAmt.Sub(expAmt).String()
	it.PaidAt = paidAt.UTC()
	return it, nil
}

// WriteFinanceCSV streams settled (paid/overpaid) ledger rows to w with UTF-8 BOM,
// formula injection neutralization on all text columns, verbatim 0x/Base58 hashes/addresses,
// and strict shopspring/decimal numeric columns (safe for spreadsheet SUM even on negative tolerance diffs).
func (s *Store) WriteFinanceCSV(ctx context.Context, rawFilter domain.FinanceFilter, w io.Writer) error {
	f, err := normalizeFinanceFilter(rawFilter)
	if err != nil {
		return err
	}
	if err := s.verifyFinanceProjectOwnership(ctx, f.TenantID, f.ProjectID); err != nil {
		return err
	}

	db := s.ReadDB()
	where := []string{
		"o.tenant_id = ?",
		"o.status IN ('paid', 'overpaid')",
		"o.paid_at IS NOT NULL",
		"o.paid_at >= ?",
		"o.paid_at < ?",
	}
	args := []any{f.TenantID, f.From.UTC(), f.To.UTC()}
	where, args = appendOrderScopeFilters(where, args, "o", f)

	rows, err := db.QueryContext(ctx, `
		SELECT o.id, o.merchant_order_id, o.project_id, COALESCE(p.name, o.project_id),
		       COALESCE(o.chain, ''), COALESCE(o.asset, ''), COALESCE(o.receive_address, ''),
		       COALESCE(o.expected_amount, '0'), o.paid_amount, o.status, o.paid_at,
		       COALESCE((
		           SELECT t.tx_hash FROM chain_transactions t
		           WHERE t.order_id = o.id AND t.is_reorged = 0
		           ORDER BY t.detected_at DESC LIMIT 1
		       ), '')
		FROM orders o
		LEFT JOIN projects p ON p.id = o.project_id AND p.tenant_id = o.tenant_id
		WHERE `+strings.Join(where, " AND ")+`
		ORDER BY o.paid_at DESC, o.id DESC`, args...)
	if err != nil {
		return err
	}
	defer rows.Close()

	// Write UTF-8 BOM for Excel / ONLYOFFICE compatibility.
	if _, err := w.Write([]byte{0xEF, 0xBB, 0xBF}); err != nil {
		return err
	}
	cw := csv.NewWriter(w)
	if err := cw.Write([]string{
		"paid_at_utc", "paid_at_local", "order_id", "merchant_order_id", "project_name",
		"chain", "asset", "expected_amount", "paid_amount", "diff_amount",
		"status", "tx_hash", "receive_address",
	}); err != nil {
		return err
	}

	written := 0
	for rows.Next() {
		it, err := scanFinanceLedgerItem(rows)
		if err != nil {
			return err
		}
		if err := cw.Write([]string{
			it.PaidAt.UTC().Format(time.RFC3339),
			it.PaidAt.In(f.Location).Format(time.RFC3339),
			httputil.SafeCSVCell(it.OrderID),
			httputil.SafeCSVCell(it.MerchantOrderID),
			httputil.SafeCSVCell(it.ProjectName),
			httputil.SafeCSVCell(it.Chain),
			httputil.SafeCSVCell(it.Asset),
			it.ExpectedAmount,
			it.PaidAmount,
			it.DiffAmount,
			httputil.SafeCSVCell(it.Status),
			httputil.SafeCSVCell(it.TxHash),
			httputil.SafeCSVCell(it.ReceiveAddress),
		}); err != nil {
			return err
		}
		written++
		if written%500 == 0 {
			cw.Flush()
			if err := cw.Error(); err != nil {
				return err
			}
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	cw.Flush()
	return cw.Error()
}
