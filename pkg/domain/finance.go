package domain

import (
	"context"
	"fmt"
	"io"
	"net/url"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata"
)

const (
	FinanceGranularityAuto  = "auto"
	FinanceGranularityHour  = "hour"
	FinanceGranularityDay   = "day"
	FinanceGranularityMonth = "month"

	FinancePresetToday     = "today"
	FinancePresetYesterday = "yesterday"
	FinancePreset7D        = "7d"
	FinancePreset30D       = "30d"
	FinancePresetMTD       = "mtd"
	FinancePresetLastMonth = "last_month"
	FinancePresetCustom    = "custom"

	MaxFinanceSpanDays   = 366
	DefaultLedgerLimit   = 20
	MaxLedgerLimit       = 200
)

// FinanceStore defines read-only financial reporting, ledger, and CSV export operations.
// Implementations MUST execute on a read-only pool (never blocking single-writer SQLite WAL).
type FinanceStore interface {
	GetFinanceReport(ctx context.Context, filter FinanceFilter) (*FinanceReport, error)
	ListFinanceLedger(ctx context.Context, filter FinanceFilter) (*FinanceLedgerPage, error)
	WriteFinanceCSV(ctx context.Context, filter FinanceFilter, w io.Writer) error
}

// FinanceFilter scopes all financial queries strictly by TenantID and time window [From, To).
type FinanceFilter struct {
	TenantID    string
	ProjectID   string
	Chain       string
	Asset       string
	From        time.Time
	To          time.Time
	Now         time.Time      // optional reference instant for Today / Same-Time Yesterday; defaults to time.Now().UTC()
	Location    *time.Location // IANA timezone for bucketing & Today boundary; defaults to time.UTC
	Granularity string         // "auto" | "hour" | "day" | "month"
	Page        int            // 1-indexed ledger page (default 1)
	Limit       int            // ledger page size (default 20, max 200)
	Offset      int            // optional explicit offset; derived from Page/Limit when <= 0
}

type FinanceTodaySummary struct {
	VolumeUSD       string            `json:"volume_usd"`
	OrderCount      int               `json:"order_count"`
	PrevSameTimeUSD string            `json:"prev_same_time_usd"`
	DeltaPct        *string           `json:"delta_pct"`
	ByAsset         map[string]string `json:"by_asset"`
}

type FinancePeriodSummary struct {
	From               string            `json:"from"`
	To                 string            `json:"to"`
	Timezone           string            `json:"timezone"`
	VolumeUSD          string            `json:"volume_usd"`
	OrderCount         int               `json:"order_count"`
	PrevPeriodUSD      string            `json:"prev_period_usd"`
	DeltaPct               *string           `json:"delta_pct"`
	TotalCreatedOrders     int               `json:"total_created_orders"`
	ConvertedCreatedOrders int               `json:"converted_created_orders"`
	SuccessRatePct         string            `json:"success_rate_pct"`
	AOVUSD             string            `json:"aov_usd"`
	ByAsset            map[string]string `json:"by_asset"`
}

type FinanceExceptionsSummary struct {
	UnderpaidCount        int    `json:"underpaid_count"`
	UnderpaidPaidUSD      string `json:"underpaid_paid_usd"`
	UnderpaidShortfallUSD string `json:"underpaid_shortfall_usd"`
	OverpaidCount         int    `json:"overpaid_count"`
	OverpaidExcessUSD     string `json:"overpaid_excess_usd"`
	OrphanCount           int    `json:"orphan_count"`
	OrphanVolumeUSD       string `json:"orphan_volume_usd"`
}

type FinanceSeriesPoint struct {
	BucketKey  string            `json:"bucket_key"`
	Label      string            `json:"label"`
	VolumeUSD  string            `json:"volume_usd"`
	OrderCount int               `json:"order_count"`
	ByAsset    map[string]string `json:"by_asset"`
	ByChain    map[string]string `json:"by_chain"`
}

type FinanceBreakdownItem struct {
	Key        string `json:"key"`
	Label      string `json:"label"`
	VolumeUSD  string `json:"volume_usd"`
	OrderCount int    `json:"order_count"`
	SharePct   string `json:"share_pct"`
}

type FinanceBreakdown struct {
	ByChain   []FinanceBreakdownItem `json:"by_chain"`
	ByAsset   []FinanceBreakdownItem `json:"by_asset"`
	ByProject []FinanceBreakdownItem `json:"by_project"`
}

type FinanceWalletSummary struct {
	Chain          string     `json:"chain"`
	Asset          string     `json:"asset"`
	ReceiveAddress string     `json:"receive_address"`
	VolumeUSD      string     `json:"volume_usd"`
	OrderCount     int        `json:"order_count"`
	LastPaidAt     *time.Time `json:"last_paid_at"`
}

type FinanceReport struct {
	Today       FinanceTodaySummary      `json:"today"`
	Period      FinancePeriodSummary     `json:"period"`
	Exceptions  FinanceExceptionsSummary `json:"exceptions"`
	Granularity string                   `json:"granularity"`
	Series      []FinanceSeriesPoint     `json:"series"`
	Breakdown   FinanceBreakdown         `json:"breakdown"`
	Wallets     []FinanceWalletSummary   `json:"wallets"`
}

type FinanceLedgerItem struct {
	OrderID         string    `json:"order_id"`
	MerchantOrderID string    `json:"merchant_order_id"`
	ProjectID       string    `json:"project_id"`
	ProjectName     string    `json:"project_name"`
	Chain           string    `json:"chain"`
	Asset           string    `json:"asset"`
	ReceiveAddress  string    `json:"receive_address"`
	ExpectedAmount  string    `json:"expected_amount"`
	PaidAmount      string    `json:"paid_amount"`
	DiffAmount      string    `json:"diff_amount"`
	Status          string    `json:"status"`
	PaidAt          time.Time `json:"paid_at"`
	TxHash          string    `json:"tx_hash"`
}

type FinanceLedgerPage struct {
	Items []FinanceLedgerItem `json:"items"`
	Total int                 `json:"total"`
	Page  int                 `json:"page"`
	Limit int                 `json:"limit"`
}

// ResolveFinanceLocation parses an IANA timezone name and falls back to time.UTC if empty or invalid.
func ResolveFinanceLocation(tz string) *time.Location {
	tz = strings.TrimSpace(tz)
	if tz == "" {
		return time.UTC
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return time.UTC
	}
	return loc
}

// ResolveFinanceRange resolves preset/from/to/tz query parameters into an exact [from, to) window.
// Invalid or empty tz falls back to UTC. Custom date-only values (YYYY-MM-DD) are interpreted in loc
// with an inclusive end date (to + 1 day at 00:00:00). Spans longer than 366 days are rejected.
func ResolveFinanceRange(preset, fromStr, toStr, tz string, now time.Time) (from, to time.Time, loc *time.Location, resolvedPreset string, err error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	loc = ResolveFinanceLocation(tz)
	localNow := now.In(loc)
	todayStart := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), 0, 0, 0, 0, loc)
	tomorrowStart := todayStart.AddDate(0, 0, 1)

	p := strings.ToLower(strings.TrimSpace(preset))
	fromStr = strings.TrimSpace(fromStr)
	toStr = strings.TrimSpace(toStr)

	if p == "" {
		if fromStr != "" || toStr != "" {
			p = FinancePresetCustom
		} else {
			p = FinancePreset30D
		}
	}

	switch p {
	case FinancePresetToday:
		from, to = todayStart, tomorrowStart
	case FinancePresetYesterday:
		from, to = todayStart.AddDate(0, 0, -1), todayStart
	case FinancePreset7D:
		from, to = todayStart.AddDate(0, 0, -6), tomorrowStart
	case FinancePreset30D:
		from, to = todayStart.AddDate(0, 0, -29), tomorrowStart
	case FinancePresetMTD:
		monthStart := time.Date(localNow.Year(), localNow.Month(), 1, 0, 0, 0, 0, loc)
		from, to = monthStart, tomorrowStart
	case FinancePresetLastMonth:
		monthStart := time.Date(localNow.Year(), localNow.Month(), 1, 0, 0, 0, 0, loc)
		from, to = monthStart.AddDate(0, -1, 0), monthStart
	case FinancePresetCustom:
		if fromStr == "" || toStr == "" {
			return time.Time{}, time.Time{}, nil, "", fmt.Errorf("%w: custom preset requires both from and to", ErrInvalidInput)
		}
		var fromIsDate, toIsDate bool
		from, fromIsDate, err = parseFinanceTimestamp(fromStr, loc)
		if err != nil {
			return time.Time{}, time.Time{}, nil, "", fmt.Errorf("%w: invalid from timestamp", ErrInvalidInput)
		}
		to, toIsDate, err = parseFinanceTimestamp(toStr, loc)
		if err != nil {
			return time.Time{}, time.Time{}, nil, "", fmt.Errorf("%w: invalid to timestamp", ErrInvalidInput)
		}
		if toIsDate {
			to = to.AddDate(0, 0, 1)
		}
		_ = fromIsDate
	default:
		return time.Time{}, time.Time{}, nil, "", fmt.Errorf("%w: unsupported preset %q", ErrInvalidInput, p)
	}

	if !to.After(from) {
		return time.Time{}, time.Time{}, nil, "", fmt.Errorf("%w: to must be after from", ErrInvalidInput)
	}
	if to.Sub(from) > MaxFinanceSpanDays*24*time.Hour {
		return time.Time{}, time.Time{}, nil, "", fmt.Errorf("%w: date range exceeds maximum of %d days", ErrInvalidInput, MaxFinanceSpanDays)
	}
	return from, to, loc, p, nil
}

func parseFinanceTimestamp(raw string, loc *time.Location) (time.Time, bool, error) {
	if len(raw) == 10 {
		if t, err := time.ParseInLocation("2006-01-02", raw, loc); err == nil {
			return t, true, nil
		}
	}
	if t, err := time.Parse(time.RFC3339, raw); err == nil {
		return t.In(loc), false, nil
	}
	if t, err := time.Parse(time.RFC3339Nano, raw); err == nil {
		return t.In(loc), false, nil
	}
	return time.Time{}, false, ErrInvalidInput
}

// ResolveFinanceGranularity maps "auto" (or empty) to hour/day/month based on the [from, to) span.
// <= 48h -> hour; <= 90d -> day; > 90d -> month.
func ResolveFinanceGranularity(requested string, from, to time.Time) (string, error) {
	g := strings.ToLower(strings.TrimSpace(requested))
	switch g {
	case "", FinanceGranularityAuto:
		span := to.Sub(from)
		switch {
		case span <= 48*time.Hour:
			return FinanceGranularityHour, nil
		case span <= 90*24*time.Hour:
			return FinanceGranularityDay, nil
		default:
			return FinanceGranularityMonth, nil
		}
	case FinanceGranularityHour, FinanceGranularityDay, FinanceGranularityMonth:
		return g, nil
	default:
		return "", fmt.Errorf("%w: unsupported granularity %q", ErrInvalidInput, requested)
	}
}

// ParseFinanceQuery parses standard finance query parameters into a validated FinanceFilter.
// Shared across CE Admin API and downstream console APIs.
func ParseFinanceQuery(q url.Values, tenantID string, now time.Time) (FinanceFilter, error) {
	if strings.TrimSpace(tenantID) == "" {
		return FinanceFilter{}, fmt.Errorf("%w: tenant_id is required", ErrInvalidInput)
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}
	from, to, loc, _, err := ResolveFinanceRange(
		q.Get("preset"), q.Get("from"), q.Get("to"), q.Get("tz"), now,
	)
	if err != nil {
		return FinanceFilter{}, err
	}
	gran, err := ResolveFinanceGranularity(q.Get("granularity"), from, to)
	if err != nil {
		return FinanceFilter{}, err
	}

	page := 1
	if pStr := strings.TrimSpace(q.Get("page")); pStr != "" {
		if p, err := strconv.Atoi(pStr); err == nil && p > 0 {
			page = p
		}
	}
	limit := DefaultLedgerLimit
	if lStr := strings.TrimSpace(q.Get("limit")); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 {
			limit = l
		}
	}
	if limit > MaxLedgerLimit {
		limit = MaxLedgerLimit
	}

	return FinanceFilter{
		TenantID:    strings.TrimSpace(tenantID),
		ProjectID:   strings.TrimSpace(q.Get("project_id")),
		Chain:       strings.ToLower(strings.TrimSpace(q.Get("chain"))),
		Asset:       strings.ToUpper(strings.TrimSpace(q.Get("asset"))),
		From:        from,
		To:          to,
		Now:         now.UTC(),
		Location:    loc,
		Granularity: gran,
		Page:        page,
		Limit:       limit,
		Offset:      (page - 1) * limit,
	}, nil
}
