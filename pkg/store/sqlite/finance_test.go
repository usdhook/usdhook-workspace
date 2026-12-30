package sqlite

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/shopspring/decimal"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
)

func openFinanceTestStore(t *testing.T) *Store {
	t.Helper()
	ctx := context.Background()
	st, err := Open(ctx, filepath.Join(t.TempDir(), "finance_test.db"))
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.Migrate(ctx); err != nil {
		t.Fatalf("migrate sqlite: %v", err)
	}
	return st
}

func seedTenantAndProject(t *testing.T, st *Store, tenantID, projectID, projectName string) {
	t.Helper()
	ctx := context.Background()
	if tenantID != "default" {
		_, err := st.WriteDB().ExecContext(ctx, `
			INSERT OR IGNORE INTO tenants (id, name, plan, status)
			VALUES (?, ?, 'self_hosted', 'active')`, tenantID, "Tenant "+tenantID)
		if err != nil {
			t.Fatalf("seed tenant %s: %v", tenantID, err)
		}
	}
	err := st.CreateProject(ctx, &domain.Project{
		ID:               projectID,
		TenantID:         tenantID,
		Name:             projectName,
		APIKey:           "uh_live_" + projectID,
		APISecretEnc:     "enc_s",
		WebhookSecretEnc: "enc_w",
		CreatedAt:        time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC),
	})
	if err != nil {
		t.Fatalf("seed project %s: %v", projectID, err)
	}
}

func TestFinanceReport_DecimalPrecisionTimezoneAndAttribution(t *testing.T) {
	ctx := context.Background()
	st := openFinanceTestStore(t)
	seedTenantAndProject(t, st, "default", "proj_1", "Alpha Shop")
	seedTenantAndProject(t, st, "tenant_2", "proj_other", "Other Tenant Shop")

	shanghai, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		t.Fatalf("load Asia/Shanghai: %v", err)
	}

	// Reference now: 2026-03-10 12:00:00+08:00 (2026-03-10 04:00:00 UTC)
	now := time.Date(2026, 3, 10, 4, 0, 0, 0, time.UTC)

	// Order 1: Created on 2026-03-08 UTC, paid at 2026-03-09 23:30:00 UTC = 2026-03-10 07:30:00+08:00 (TODAY in Shanghai!).
	paid1 := time.Date(2026, 3, 9, 23, 30, 0, 0, time.UTC)
	// Order 2: Paid today at 2026-03-10 02:00:00 UTC = 2026-03-10 10:00:00+08:00.
	// 0.123456 + 0.234567 MUST equal exact 0.358023 (no float64 drift).
	paid2 := time.Date(2026, 3, 10, 2, 0, 0, 0, time.UTC)
	// Order 3: Yesterday same-time window in Shanghai: 2026-03-09 08:00:00+08:00 = 2026-03-09 00:00:00 UTC.
	paidPrevSameTime := time.Date(2026, 3, 9, 0, 0, 0, 0, time.UTC)
	// Order 4: Yesterday AFTER same-time in Shanghai: 2026-03-09 18:00:00+08:00 = 2026-03-09 10:00:00 UTC (should NOT count in prev_same_time).
	paidPrevLater := time.Date(2026, 3, 9, 10, 0, 0, 0, time.UTC)
	// Order 5: Other tenant's order in same window (MUST be isolated).
	paidOtherTenant := paid2

	orders := []*domain.Order{
		{
			ID: "ord_1", TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "M-1",
			CheckoutToken: "tok_1", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("0.12"),
			LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
			ReceiveAddress: "0x1111111111111111111111111111111111111111",
			ExpectedAmount: decimal.RequireFromString("0.123456"), PaidAmount: decimal.RequireFromString("0.123456"),
			Status: domain.OrderStatusPaid, Version: 1,
			ExpiresAt: paid1.Add(time.Hour), GraceUntil: paid1.Add(2 * time.Hour),
			PaidAt: &paid1, CreatedAt: time.Date(2026, 3, 8, 1, 0, 0, 0, time.UTC), UpdatedAt: paid1,
		},
		{
			ID: "ord_2", TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "M-2",
			CheckoutToken: "tok_2", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("0.23"),
			LockedRate: decimal.RequireFromString("1"), Chain: "tron", Asset: "USDT",
			ReceiveAddress: "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7",
			ExpectedAmount: decimal.RequireFromString("0.200000"), PaidAmount: decimal.RequireFromString("0.234567"),
			Status: domain.OrderStatusOverpaid, Version: 1,
			ExpiresAt: paid2.Add(time.Hour), GraceUntil: paid2.Add(2 * time.Hour),
			PaidAt: &paid2, CreatedAt: paid2.Add(-10 * time.Minute), UpdatedAt: paid2,
		},
		{
			ID: "ord_3", TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "M-3",
			CheckoutToken: "tok_3", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("0.20"),
			LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
			ReceiveAddress: "0x1111111111111111111111111111111111111111",
			ExpectedAmount: decimal.RequireFromString("0.200000"), PaidAmount: decimal.RequireFromString("0.200000"),
			Status: domain.OrderStatusPaid, Version: 1,
			ExpiresAt: paidPrevSameTime.Add(time.Hour), GraceUntil: paidPrevSameTime.Add(2 * time.Hour),
			PaidAt: &paidPrevSameTime, CreatedAt: paidPrevSameTime.Add(-5 * time.Minute), UpdatedAt: paidPrevSameTime,
		},
		{
			ID: "ord_4", TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "M-4",
			CheckoutToken: "tok_4", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("10.00"),
			LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
			ReceiveAddress: "0x1111111111111111111111111111111111111111",
			ExpectedAmount: decimal.RequireFromString("10.00"), PaidAmount: decimal.RequireFromString("10.00"),
			Status: domain.OrderStatusPaid, Version: 1,
			ExpiresAt: paidPrevLater.Add(time.Hour), GraceUntil: paidPrevLater.Add(2 * time.Hour),
			PaidAt: &paidPrevLater, CreatedAt: paidPrevLater.Add(-5 * time.Minute), UpdatedAt: paidPrevLater,
		},
		{
			ID: "ord_other_tenant", TenantID: "tenant_2", ProjectID: "proj_other", MerchantOrderID: "M-OTHER",
			CheckoutToken: "tok_other", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("999.00"),
			LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
			ReceiveAddress: "0x2222222222222222222222222222222222222222",
			ExpectedAmount: decimal.RequireFromString("999.00"), PaidAmount: decimal.RequireFromString("999.00"),
			Status: domain.OrderStatusPaid, Version: 1,
			ExpiresAt: paidOtherTenant.Add(time.Hour), GraceUntil: paidOtherTenant.Add(2 * time.Hour),
			PaidAt: &paidOtherTenant, CreatedAt: paidOtherTenant.Add(-5 * time.Minute), UpdatedAt: paidOtherTenant,
		},
	}
	for _, o := range orders {
		if err := st.CreateOrder(ctx, o); err != nil {
			t.Fatalf("create order %s: %v", o.ID, err)
		}
	}

	// Query 7d in Asia/Shanghai.
	from, to, loc, _, err := domain.ResolveFinanceRange("7d", "", "", "Asia/Shanghai", now)
	if err != nil {
		t.Fatalf("resolve range: %v", err)
	}
	if loc.String() != shanghai.String() {
		t.Fatalf("expected Asia/Shanghai, got %s", loc.String())
	}

	rep, err := st.GetFinanceReport(ctx, domain.FinanceFilter{
		TenantID:    "default",
		From:        from,
		To:          to,
		Now:         now,
		Location:    loc,
		Granularity: "auto",
	})
	if err != nil {
		t.Fatalf("GetFinanceReport: %v", err)
	}

	// Today in Shanghai (2026-03-10 00:00..12:00+08:00) includes ord_1 (paid 2026-03-09 23:30 UTC) + ord_2.
	if rep.Today.VolumeUSD != "0.358023" {
		t.Fatalf("expected today volume_usd 0.358023, got %s", rep.Today.VolumeUSD)
	}
	if rep.Today.OrderCount != 2 {
		t.Fatalf("expected today order_count 2, got %d", rep.Today.OrderCount)
	}
	// Same-time yesterday only includes ord_3 (0.2), NOT ord_4 (18:00+08:00).
	if rep.Today.PrevSameTimeUSD != "0.2" {
		t.Fatalf("expected prev_same_time_usd 0.2, got %s", rep.Today.PrevSameTimeUSD)
	}
	if rep.Today.DeltaPct == nil || *rep.Today.DeltaPct != "79.01" {
		t.Fatalf("expected today delta_pct 79.01, got %v", rep.Today.DeltaPct)
	}

	// Period 7d total = 0.123456 + 0.234567 + 0.2 + 10 = 10.558023 (tenant_2's 999 excluded!).
	if rep.Period.VolumeUSD != "10.558023" {
		t.Fatalf("expected period volume_usd 10.558023, got %s", rep.Period.VolumeUSD)
	}
	if rep.Period.OrderCount != 4 {
		t.Fatalf("expected period order_count 4, got %d", rep.Period.OrderCount)
	}
	// Series has 7 daily buckets; 2026-03-10 bucket must have 0.358023 (confirming 23:30 UTC landed on Mar 10 in Shanghai!).
	if rep.Granularity != domain.FinanceGranularityDay || len(rep.Series) != 7 {
		t.Fatalf("expected 7 day buckets, got granularity=%s len=%d", rep.Granularity, len(rep.Series))
	}
	lastBucket := rep.Series[len(rep.Series)-1]
	if lastBucket.BucketKey != "2026-03-10" || lastBucket.VolumeUSD != "0.358023" || lastBucket.OrderCount != 2 {
		t.Fatalf("unexpected 2026-03-10 bucket: %+v", lastBucket)
	}

	// Overpaid excess from ord_2: 0.234567 - 0.200000 = 0.034567.
	if rep.Exceptions.OverpaidCount != 1 || rep.Exceptions.OverpaidExcessUSD != "0.034567" {
		t.Fatalf("unexpected overpaid exceptions: %+v", rep.Exceptions)
	}

	// Anti-IDOR: querying tenant_2's project_id as default tenant MUST return ErrNotFound.
	_, err = st.GetFinanceReport(ctx, domain.FinanceFilter{
		TenantID:  "default",
		ProjectID: "proj_other",
		From:      from,
		To:        to,
		Now:       now,
		Location:  loc,
	})
	if !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("expected ErrNotFound for cross-tenant project_id, got %v", err)
	}
}

func TestFinanceReport_ExceptionsEmptyBucketsAndConversion(t *testing.T) {
	ctx := context.Background()
	st := openFinanceTestStore(t)
	seedTenantAndProject(t, st, "default", "proj_1", "Alpha")

	now := time.Date(2026, 4, 15, 10, 0, 0, 0, time.UTC)
	from := time.Date(2026, 4, 9, 0, 0, 0, 0, time.UTC)
	to := time.Date(2026, 4, 16, 0, 0, 0, 0, time.UTC)

	// 1. Empty range check: zero orders -> 7 zero-filled buckets, delta_pct == nil.
	emptyRep, err := st.GetFinanceReport(ctx, domain.FinanceFilter{
		TenantID: "default", From: from, To: to, Now: now, Location: time.UTC, Granularity: "auto",
	})
	if err != nil {
		t.Fatalf("empty report: %v", err)
	}
	if len(emptyRep.Series) != 7 {
		t.Fatalf("expected 7 zero-filled buckets, got %d", len(emptyRep.Series))
	}
	if emptyRep.Today.DeltaPct != nil || emptyRep.Period.DeltaPct != nil {
		t.Fatalf("expected nil delta_pct when prev is 0")
	}
	if emptyRep.Series[0].VolumeUSD != "0" || emptyRep.Series[0].ByAsset == nil || emptyRep.Series[0].ByChain == nil {
		t.Fatalf("expected initialized zero bucket, got %+v", emptyRep.Series[0])
	}

	// 2. Seed underpaid, expired, paid orders + unmatched & reorged orphan txs.
	paidAt := time.Date(2026, 4, 14, 12, 0, 0, 0, time.UTC)
	underUpdated := time.Date(2026, 4, 14, 13, 0, 0, 0, time.UTC)

	for _, o := range []*domain.Order{
		{
			ID: "ord_paid", TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "P1",
			CheckoutToken: "t_p1", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("50"),
			LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
			ReceiveAddress: "0x1111111111111111111111111111111111111111",
			ExpectedAmount: decimal.RequireFromString("50"), PaidAmount: decimal.RequireFromString("50"),
			Status: domain.OrderStatusPaid, Version: 1,
			ExpiresAt: paidAt.Add(time.Hour), GraceUntil: paidAt.Add(2 * time.Hour),
			PaidAt: &paidAt, CreatedAt: paidAt.Add(-time.Minute), UpdatedAt: paidAt,
		},
		{
			ID: "ord_under", TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "U1",
			CheckoutToken: "t_u1", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("100"),
			LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
			ReceiveAddress: "0x1111111111111111111111111111111111111111",
			ExpectedAmount: decimal.RequireFromString("100.00"), PaidAmount: decimal.RequireFromString("75.25"),
			Status: domain.OrderStatusUnderpaid, Version: 1,
			ExpiresAt: underUpdated.Add(time.Hour), GraceUntil: underUpdated.Add(2 * time.Hour),
			CreatedAt: underUpdated.Add(-5 * time.Minute), UpdatedAt: underUpdated,
		},
		{
			ID: "ord_exp", TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "E1",
			CheckoutToken: "t_e1", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("20"),
			LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
			ReceiveAddress: "0x1111111111111111111111111111111111111111",
			ExpectedAmount: decimal.RequireFromString("20"), PaidAmount: decimal.Zero,
			Status: domain.OrderStatusExpired, Version: 1,
			ExpiresAt: underUpdated, GraceUntil: underUpdated.Add(time.Hour),
			CreatedAt: underUpdated.Add(-10 * time.Minute), UpdatedAt: underUpdated,
		},
	} {
		if err := st.CreateOrder(ctx, o); err != nil {
			t.Fatalf("create order %s: %v", o.ID, err)
		}
	}

	// Unmatched active orphan + reorged orphan (reorged must be excluded).
	for _, tx := range []*domain.ChainTransaction{
		{
			ID: "tx_orphan_1", TenantID: "default", ProjectID: "proj_1",
			MatchStatus: domain.MatchStatusUnmatched, Chain: "base", Asset: "USDC",
			TxHash: "0xorphan1", LogIndex: 0, BlockNumber: 100, BlockHash: "0xblk1",
			FromAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
			ToAddress:   "0x1111111111111111111111111111111111111111",
			Amount: decimal.RequireFromString("12.345"), Confirmations: 10, IsReorged: false,
			DetectedAt: paidAt,
		},
		{
			ID: "tx_orphan_reorged", TenantID: "default", ProjectID: "proj_1",
			MatchStatus: domain.MatchStatusUnmatched, Chain: "base", Asset: "USDC",
			TxHash: "0xorphan2", LogIndex: 0, BlockNumber: 101, BlockHash: "0xblk2",
			FromAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
			ToAddress:   "0x1111111111111111111111111111111111111111",
			Amount: decimal.RequireFromString("99.00"), Confirmations: 0, IsReorged: true,
			DetectedAt: paidAt,
		},
	} {
		if err := st.UpsertChainTransaction(ctx, tx); err != nil {
			t.Fatalf("upsert tx %s: %v", tx.ID, err)
		}
	}

	rep, err := st.GetFinanceReport(ctx, domain.FinanceFilter{
		TenantID: "default", From: from, To: to, Now: now, Location: time.UTC, Granularity: "auto",
	})
	if err != nil {
		t.Fatalf("GetFinanceReport: %v", err)
	}

	// Underpaid must be excluded from confirmed revenue (50 only).
	if rep.Period.VolumeUSD != "50" || rep.Period.OrderCount != 1 {
		t.Fatalf("expected period confirmed 50 / 1, got %s / %d", rep.Period.VolumeUSD, rep.Period.OrderCount)
	}
	// Conversion: 1 paid out of 3 created = 33.33%.
	if rep.Period.TotalCreatedOrders != 3 || rep.Period.SuccessRatePct != "33.33" || rep.Period.AOVUSD != "50.00" {
		t.Fatalf("unexpected conversion/AOV: %+v", rep.Period)
	}
	if rep.Exceptions.UnderpaidCount != 1 || rep.Exceptions.UnderpaidPaidUSD != "75.25" || rep.Exceptions.UnderpaidShortfallUSD != "24.75" {
		t.Fatalf("unexpected underpaid exceptions: %+v", rep.Exceptions)
	}
	if rep.Exceptions.OrphanCount != 1 || rep.Exceptions.OrphanVolumeUSD != "12.345" {
		t.Fatalf("unexpected orphan exceptions: %+v", rep.Exceptions)
	}
}

func TestFinanceCSV_BOMFormulaGuardAndHexPreservation(t *testing.T) {
	ctx := context.Background()
	st := openFinanceTestStore(t)
	seedTenantAndProject(t, st, "default", "proj_1", "+FormulaShop")

	shanghai, _ := time.LoadLocation("Asia/Shanghai")
	paidAt := time.Date(2026, 5, 1, 23, 30, 0, 0, time.UTC)
	ordID := "ord_csv_1"
	txHash := "0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890"
	recvAddr := "0x1111111111111111111111111111111111111111"

	if err := st.CreateOrder(ctx, &domain.Order{
		ID: ordID, TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "=HYPERLINK(\"http://evil\")",
		CheckoutToken: "tok_csv", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("10"),
		LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
		ReceiveAddress: recvAddr,
		ExpectedAmount: decimal.RequireFromString("10.0100"), PaidAmount: decimal.RequireFromString("10.0500"),
		Status: domain.OrderStatusOverpaid, Version: 1,
		ExpiresAt: paidAt.Add(time.Hour), GraceUntil: paidAt.Add(2 * time.Hour),
		PaidAt: &paidAt, CreatedAt: paidAt.Add(-time.Minute), UpdatedAt: paidAt,
	}); err != nil {
		t.Fatalf("create order: %v", err)
	}
	if err := st.UpsertChainTransaction(ctx, &domain.ChainTransaction{
		ID: "tx_csv_1", TenantID: "default", ProjectID: "proj_1", OrderID: &ordID,
		MatchStatus: domain.MatchStatusMatched, Chain: "base", Asset: "USDC",
		TxHash: txHash, LogIndex: 0, BlockNumber: 55, BlockHash: "0xblk55",
		FromAddress: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", ToAddress: recvAddr,
		Amount: decimal.RequireFromString("10.0500"), Confirmations: 10, DetectedAt: paidAt,
	}); err != nil {
		t.Fatalf("upsert tx: %v", err)
	}

	var buf bytes.Buffer
	err := st.WriteFinanceCSV(ctx, domain.FinanceFilter{
		TenantID: "default",
		From:     paidAt.Add(-time.Hour),
		To:       paidAt.Add(time.Hour),
		Location: shanghai,
	}, &buf)
	if err != nil {
		t.Fatalf("WriteFinanceCSV: %v", err)
	}

	raw := buf.Bytes()
	if !bytes.HasPrefix(raw, []byte{0xEF, 0xBB, 0xBF}) {
		t.Fatalf("expected UTF-8 BOM prefix")
	}
	rows, err := csv.NewReader(bytes.NewReader(raw[3:])).ReadAll()
	if err != nil {
		t.Fatalf("parse csv: %v", err)
	}
	if len(rows) != 2 {
		t.Fatalf("expected header + 1 row, got %d", len(rows))
	}
	wantHeader := []string{
		"paid_at_utc", "paid_at_local", "order_id", "merchant_order_id", "project_name",
		"chain", "asset", "expected_amount", "paid_amount", "diff_amount",
		"status", "tx_hash", "receive_address",
	}
	for i, col := range wantHeader {
		if rows[0][i] != col {
			t.Fatalf("header[%d]: want %q, got %q", i, col, rows[0][i])
		}
	}
	row := rows[1]
	if row[0] != "2026-05-01T23:30:00Z" || row[1] != "2026-05-02T07:30:00+08:00" {
		t.Fatalf("unexpected timestamps: utc=%q local=%q", row[0], row[1])
	}
	if !strings.HasPrefix(row[3], "'=") {
		t.Fatalf("expected formula guard on merchant_order_id, got %q", row[3])
	}
	if !strings.HasPrefix(row[4], "'+") {
		t.Fatalf("expected formula guard on project_name, got %q", row[4])
	}
	if row[7] != "10.01" || row[8] != "10.05" || row[9] != "0.04" {
		t.Fatalf("unexpected decimal columns: exp=%q paid=%q diff=%q", row[7], row[8], row[9])
	}
	if row[11] != txHash || row[12] != recvAddr {
		t.Fatalf("expected verbatim 0x preservation, got tx=%q addr=%q", row[11], row[12])
	}
}

func TestParseFinanceQuery_GranularityAndValidation(t *testing.T) {
	now := time.Date(2026, 6, 15, 12, 0, 0, 0, time.UTC)

	// Invalid tz falls back to UTC; today -> hour granularity.
	f, err := domain.ParseFinanceQuery(url.Values{"preset": {"today"}, "tz": {"Invalid/Zone"}}, "default", now)
	if err != nil {
		t.Fatalf("today query: %v", err)
	}
	if f.Location != time.UTC || f.Granularity != domain.FinanceGranularityHour {
		t.Fatalf("expected UTC + hour, got %v / %s", f.Location, f.Granularity)
	}

	// Custom > 90d -> month granularity.
	f, err = domain.ParseFinanceQuery(url.Values{
		"preset": {"custom"}, "from": {"2026-01-01"}, "to": {"2026-06-01"},
	}, "default", now)
	if err != nil {
		t.Fatalf("custom 5m query: %v", err)
	}
	if f.Granularity != domain.FinanceGranularityMonth {
		t.Fatalf("expected month granularity, got %s", f.Granularity)
	}

	// Span > 366d rejected.
	_, err = domain.ParseFinanceQuery(url.Values{
		"preset": {"custom"}, "from": {"2025-01-01"}, "to": {"2026-06-01"},
	}, "default", now)
	if !errors.Is(err, domain.ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput for >366d span, got %v", err)
	}
}

func TestFinanceReport_DSTFallBackYesterdayNoOverlap(t *testing.T) {
	ctx := context.Background()
	st := openFinanceTestStore(t)
	seedTenantAndProject(t, st, "default", "proj_1", "DST Shop")

	ny, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatalf("load America/New_York: %v", err)
	}
	// 2026-11-01 is a 25-hour DST fall-back day in America/New_York.
	// 23:30 EST -> elapsed since 00:00 EDT is 24h30m; yesterday's comparison window must NOT overlap into today.
	nowLocal := time.Date(2026, 11, 1, 23, 30, 0, 0, ny)
	todayEarly := time.Date(2026, 11, 1, 0, 10, 0, 0, ny).UTC()
	yesterdayNoon := time.Date(2026, 10, 31, 12, 0, 0, 0, ny).UTC()

	for i, tc := range []struct {
		id     string
		paidAt time.Time
		amt    string
	}{
		{"ord_dst_today", todayEarly, "50.00"},
		{"ord_dst_yest", yesterdayNoon, "20.00"},
	} {
		paidAt := tc.paidAt
		if err := st.CreateOrder(ctx, &domain.Order{
			ID: tc.id, TenantID: "default", ProjectID: "proj_1", MerchantOrderID: tc.id,
			CheckoutToken: fmt.Sprintf("tok_dst_%d", i), FiatCurrency: "USD",
			FiatAmount: decimal.RequireFromString(tc.amt), LockedRate: decimal.RequireFromString("1"),
			Chain: "base", Asset: "USDC", ReceiveAddress: "0x1111111111111111111111111111111111111111",
			ExpectedAmount: decimal.RequireFromString(tc.amt), PaidAmount: decimal.RequireFromString(tc.amt),
			Status: domain.OrderStatusPaid, Version: 1,
			ExpiresAt: paidAt.Add(time.Hour), GraceUntil: paidAt.Add(2 * time.Hour),
			PaidAt: &paidAt, CreatedAt: paidAt.Add(-time.Minute), UpdatedAt: paidAt,
		}); err != nil {
			t.Fatalf("create order %s: %v", tc.id, err)
		}
	}

	from, to, loc, _, err := domain.ResolveFinanceRange("today", "", "", "America/New_York", nowLocal.UTC())
	if err != nil {
		t.Fatalf("ResolveFinanceRange: %v", err)
	}
	rep, err := st.GetFinanceReport(ctx, domain.FinanceFilter{
		TenantID: "default", From: from, To: to, Now: nowLocal.UTC(), Location: loc, Granularity: "auto",
	})
	if err != nil {
		t.Fatalf("GetFinanceReport: %v", err)
	}
	if rep.Today.VolumeUSD != "50" {
		t.Fatalf("expected Today.VolumeUSD=50, got %s", rep.Today.VolumeUSD)
	}
	if rep.Today.PrevSameTimeUSD != "20" {
		t.Fatalf("expected PrevSameTimeUSD=20 without today overlap on 25h DST day, got %s", rep.Today.PrevSameTimeUSD)
	}
}

func TestFinanceReport_CrossDayConvertedCreatedOrders(t *testing.T) {
	ctx := context.Background()
	st := openFinanceTestStore(t)
	seedTenantAndProject(t, st, "default", "proj_1", "CrossDay Shop")

	// Reference now: 2026-07-10 12:00:00 UTC. Today window: [2026-07-10 00:00, 2026-07-11 00:00) UTC.
	now := time.Date(2026, 7, 10, 12, 0, 0, 0, time.UTC)
	yesterdayCreated := time.Date(2026, 7, 9, 23, 50, 0, 0, time.UTC)
	todayPaid := time.Date(2026, 7, 10, 0, 5, 0, 0, time.UTC)
	todayCreated := time.Date(2026, 7, 10, 8, 0, 0, 0, time.UTC)
	todayPaid2 := time.Date(2026, 7, 10, 8, 10, 0, 0, time.UTC)

	orders := []*domain.Order{
		// Created yesterday, paid today -> counts in today's OrderCount (paid_at), NOT in TotalCreatedOrders / ConvertedCreatedOrders.
		{
			ID: "ord_crossday", TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "CD-1",
			CheckoutToken: "tok_cd_1", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("30"),
			LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
			ReceiveAddress: "0x1111111111111111111111111111111111111111",
			ExpectedAmount: decimal.RequireFromString("30"), PaidAmount: decimal.RequireFromString("30"),
			Status: domain.OrderStatusPaid, Version: 1,
			ExpiresAt: yesterdayCreated.Add(time.Hour), GraceUntil: yesterdayCreated.Add(2 * time.Hour),
			PaidAt: &todayPaid, CreatedAt: yesterdayCreated, UpdatedAt: todayPaid,
		},
		// Created today and paid today -> counts in both OrderCount and ConvertedCreatedOrders.
		{
			ID: "ord_today_paid", TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "CD-2",
			CheckoutToken: "tok_cd_2", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("40"),
			LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
			ReceiveAddress: "0x1111111111111111111111111111111111111111",
			ExpectedAmount: decimal.RequireFromString("40"), PaidAmount: decimal.RequireFromString("40"),
			Status: domain.OrderStatusPaid, Version: 1,
			ExpiresAt: todayCreated.Add(time.Hour), GraceUntil: todayCreated.Add(2 * time.Hour),
			PaidAt: &todayPaid2, CreatedAt: todayCreated, UpdatedAt: todayPaid2,
		},
		// Created today and expired -> counts in TotalCreatedOrders only.
		{
			ID: "ord_today_exp", TenantID: "default", ProjectID: "proj_1", MerchantOrderID: "CD-3",
			CheckoutToken: "tok_cd_3", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("25"),
			LockedRate: decimal.RequireFromString("1"), Chain: "base", Asset: "USDC",
			ReceiveAddress: "0x1111111111111111111111111111111111111111",
			ExpectedAmount: decimal.RequireFromString("25"), PaidAmount: decimal.Zero,
			Status: domain.OrderStatusExpired, Version: 1,
			ExpiresAt: todayCreated.Add(time.Hour), GraceUntil: todayCreated.Add(2 * time.Hour),
			CreatedAt: todayCreated.Add(time.Minute), UpdatedAt: todayCreated.Add(time.Hour),
		},
	}
	for _, o := range orders {
		if err := st.CreateOrder(ctx, o); err != nil {
			t.Fatalf("create order %s: %v", o.ID, err)
		}
	}

	from, to, loc, _, err := domain.ResolveFinanceRange("today", "", "", "UTC", now)
	if err != nil {
		t.Fatalf("ResolveFinanceRange: %v", err)
	}
	rep, err := st.GetFinanceReport(ctx, domain.FinanceFilter{
		TenantID: "default", From: from, To: to, Now: now, Location: loc, Granularity: "auto",
	})
	if err != nil {
		t.Fatalf("GetFinanceReport: %v", err)
	}
	// OrderCount (by paid_at) = 2 (ord_crossday + ord_today_paid).
	if rep.Period.OrderCount != 2 {
		t.Fatalf("expected Period.OrderCount=2 (by paid_at), got %d", rep.Period.OrderCount)
	}
	// TotalCreatedOrders (by created_at) = 2 (ord_today_paid + ord_today_exp).
	if rep.Period.TotalCreatedOrders != 2 {
		t.Fatalf("expected Period.TotalCreatedOrders=2, got %d", rep.Period.TotalCreatedOrders)
	}
	// ConvertedCreatedOrders (created today & settled) = 1 (ord_today_paid only), independent of OrderCount!
	if rep.Period.ConvertedCreatedOrders != 1 {
		t.Fatalf("expected Period.ConvertedCreatedOrders=1, got %d", rep.Period.ConvertedCreatedOrders)
	}
	if rep.Period.SuccessRatePct != "50.00" {
		t.Fatalf("expected SuccessRatePct=50.00, got %s", rep.Period.SuccessRatePct)
	}
}
