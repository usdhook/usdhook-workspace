package admin

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/shopspring/decimal"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
	"github.com/usdhook/usdhook-workspace/pkg/order"
	"github.com/usdhook/usdhook-workspace/pkg/rate"
	"github.com/usdhook/usdhook-workspace/pkg/settlement"
	"github.com/usdhook/usdhook-workspace/pkg/store/sqlite"
)

func setupAdminFinanceTest(t *testing.T) (*Handler, *sqlite.Store) {
	t.Helper()
	ctx := context.Background()
	st, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "admin_finance.db"))
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.Migrate(ctx); err != nil {
		t.Fatalf("migrate sqlite: %v", err)
	}
	masterKey := bytes.Repeat([]byte{0x42}, 32)
	rp := rate.NewProvider()
	ordSvc := order.NewService(st, rp, order.NewMemoryLocker(), noopQuotaGuard{}, true)
	setSvc := settlement.NewService(st, nil)
	h := NewHandler(st, ordSvc, setSvc, masterKey, "http://localhost:8080", false, true)
	return h, st
}

func TestAdminFinanceEndpoints_ReportLedgerAndCSV(t *testing.T) {
	ctx := context.Background()
	h, st := setupAdminFinanceTest(t)

	now := time.Now().UTC().Truncate(time.Second)
	if err := st.CreateProject(ctx, &domain.Project{
		ID: "proj_fin", TenantID: "default", Name: "Store One",
		APIKey: "uh_live_fin", APISecretEnc: "x", WebhookSecretEnc: "y", CreatedAt: now,
	}); err != nil {
		t.Fatalf("create project: %v", err)
	}

	paidAt := now.Add(-15 * time.Minute)
	ordID := "ord_fin_1"
	if err := st.CreateOrder(ctx, &domain.Order{
		ID: ordID, TenantID: "default", ProjectID: "proj_fin", MerchantOrderID: "=SUM(A1:A2)",
		CheckoutToken: "tok_fin_1", FiatCurrency: "USD", FiatAmount: decimal.RequireFromString("42.50"),
		LockedRate: decimal.RequireFromString("1.00"), Chain: "base", Asset: "USDC",
		ReceiveAddress: "0x1111111111111111111111111111111111111111",
		ExpectedAmount: decimal.RequireFromString("42.5012"), PaidAmount: decimal.RequireFromString("42.5012"),
		Status: domain.OrderStatusPaid, Version: 1,
		ExpiresAt: now.Add(time.Hour), GraceUntil: now.Add(2 * time.Hour),
		PaidAt: &paidAt, CreatedAt: paidAt.Add(-time.Minute), UpdatedAt: paidAt,
	}); err != nil {
		t.Fatalf("create order: %v", err)
	}
	if err := st.UpsertChainTransaction(ctx, &domain.ChainTransaction{
		ID: "tx_fin_1", TenantID: "default", ProjectID: "proj_fin", OrderID: &ordID,
		MatchStatus: domain.MatchStatusMatched, Chain: "base", Asset: "USDC",
		TxHash: "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
		LogIndex: 0, BlockNumber: 123, BlockHash: "0xblk",
		FromAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
		ToAddress:   "0x1111111111111111111111111111111111111111",
		Amount: decimal.RequireFromString("42.5012"), Confirmations: 12, DetectedAt: paidAt,
	}); err != nil {
		t.Fatalf("upsert tx: %v", err)
	}

	// 1. GET /finance/report
	req := httptest.NewRequest(http.MethodGet, "/finance/report?preset=7d&tz=UTC&project_id=proj_fin", nil)
	rec := httptest.NewRecorder()
	h.getFinanceReport(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("report status %d: %s", rec.Code, rec.Body.String())
	}
	var rep domain.FinanceReport
	if err := json.Unmarshal(rec.Body.Bytes(), &rep); err != nil {
		t.Fatalf("decode report: %v", err)
	}
	if rep.Period.VolumeUSD != "42.5012" || rep.Period.OrderCount != 1 {
		t.Fatalf("unexpected period summary: %+v", rep.Period)
	}
	if rep.Today.VolumeUSD != "42.5012" {
		t.Fatalf("unexpected today summary: %+v", rep.Today)
	}
	if len(rep.Wallets) != 1 || rep.Wallets[0].ReceiveAddress != "0x1111111111111111111111111111111111111111" {
		t.Fatalf("unexpected wallets: %+v", rep.Wallets)
	}

	// 2. GET /finance/ledger
	req = httptest.NewRequest(http.MethodGet, "/finance/ledger?preset=7d&page=1&limit=10", nil)
	rec = httptest.NewRecorder()
	h.listFinanceLedger(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("ledger status %d: %s", rec.Code, rec.Body.String())
	}
	var page domain.FinanceLedgerPage
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil {
		t.Fatalf("decode ledger: %v", err)
	}
	if page.Total != 1 || len(page.Items) != 1 || page.Items[0].ProjectName != "Store One" || page.Items[0].TxHash == "" {
		t.Fatalf("unexpected ledger page: %+v", page)
	}

	// 3. GET /finance/export.csv
	req = httptest.NewRequest(http.MethodGet, "/finance/export.csv?preset=7d&tz=UTC", nil)
	rec = httptest.NewRecorder()
	h.exportFinanceCSV(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("csv status %d: %s", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/csv") {
		t.Fatalf("unexpected content-type: %q", ct)
	}
	if cd := rec.Header().Get("Content-Disposition"); !strings.Contains(cd, "usdhook-finance-") || !strings.Contains(cd, ".csv") {
		t.Fatalf("unexpected content-disposition: %q", cd)
	}
	raw := rec.Body.Bytes()
	if !bytes.HasPrefix(raw, []byte{0xEF, 0xBB, 0xBF}) {
		t.Fatalf("missing UTF-8 BOM")
	}
	rows, err := csv.NewReader(bytes.NewReader(raw[3:])).ReadAll()
	if err != nil || len(rows) != 2 {
		t.Fatalf("parse csv rows=%d err=%v", len(rows), err)
	}
	if !strings.HasPrefix(rows[1][3], "'=") {
		t.Fatalf("expected formula neutralization, got %q", rows[1][3])
	}

	// 4. Error handling: 404 on unknown project_id, 400 on invalid preset.
	req = httptest.NewRequest(http.MethodGet, "/finance/report?preset=7d&project_id=proj_nonexistent", nil)
	rec = httptest.NewRecorder()
	h.getFinanceReport(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown project_id, got %d", rec.Code)
	}

	req = httptest.NewRequest(http.MethodGet, "/finance/export.csv?preset=7d&project_id=proj_nonexistent", nil)
	rec = httptest.NewRecorder()
	h.exportFinanceCSV(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 on csv export for unknown project_id, got %d", rec.Code)
	}

	req = httptest.NewRequest(http.MethodGet, "/finance/report?preset=invalid_preset", nil)
	rec = httptest.NewRecorder()
	h.getFinanceReport(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid preset, got %d", rec.Code)
	}
}
