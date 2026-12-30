package admin

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/shopspring/decimal"
	"golang.org/x/crypto/bcrypt"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
	"github.com/usdhook/usdhook-workspace/pkg/order"
	"github.com/usdhook/usdhook-workspace/pkg/rate"
	"github.com/usdhook/usdhook-workspace/pkg/security"
	"github.com/usdhook/usdhook-workspace/pkg/settlement"
	"github.com/usdhook/usdhook-workspace/pkg/store/sqlite"
)

type noopAdminQuota struct{}

func (noopAdminQuota) AllowCreateOrder(_ context.Context, _ string) error { return nil }

func setupAdminHardeningTest(t *testing.T) (*Handler, *sqlite.Store, []byte, *http.Cookie, string) {
	t.Helper()
	ctx := context.Background()
	st, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "admin_hardening.db"))
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.Migrate(ctx); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	masterKey := bytes.Repeat([]byte{0x33}, 32)
	hash, _ := bcrypt.GenerateFromPassword([]byte("StrongPass123!"), bcrypt.MinCost)
	now := time.Now().UTC()
	if err := st.CreateAdminUser(ctx, &domain.AdminUser{
		ID: "adm_1", Username: "admin", PasswordHash: string(hash), CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		t.Fatalf("create admin: %v", err)
	}
	sess := &domain.AdminSession{
		ID: "sess_1", UserID: "adm_1", CSRFToken: "csrf_tok_1",
		ExpiresAt: now.Add(time.Hour), CreatedAt: now,
	}
	if err := st.CreateAdminSession(ctx, sess); err != nil {
		t.Fatalf("create session: %v", err)
	}
	ordSvc := order.NewService(st, rate.NewProvider(), order.NewMemoryLocker(), noopAdminQuota{}, true)
	settleSvc := settlement.NewService(st, nil)
	h := NewHandler(st, ordSvc, settleSvc, masterKey, "https://pay.test", false, true)
	cookie := &http.Cookie{Name: SessionCookieName, Value: sess.ID}
	return h, st, masterKey, cookie, sess.CSRFToken
}

func TestAdminHardening_TOTPLockout_DisableCode_WebhookGuards_And_OrderDetail(t *testing.T) {
	h, st, masterKey, cookie, csrf := setupAdminHardeningTest(t)
	router := h.Routes()
	ctx := context.Background()

	doReq := func(method, path string, body any) *httptest.ResponseRecorder {
		var rdr *bytes.Reader
		if body != nil {
			b, _ := json.Marshal(body)
			rdr = bytes.NewReader(b)
		} else {
			rdr = bytes.NewReader(nil)
		}
		req := httptest.NewRequest(method, path, rdr)
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(cookie)
		if csrf != "" {
			req.Header.Set(CSRFHeaderName, csrf)
		}
		rr := httptest.NewRecorder()
		router.ServeHTTP(rr, req)
		return rr
	}

	// 1. Setup & enable TOTP, verify disable requires valid code and triggers lockout after 5 bad codes.
	setupRR := doReq(http.MethodPost, "/security/totp/setup", nil)
	if setupRR.Code != http.StatusOK {
		t.Fatalf("setup totp: %d %s", setupRR.Code, setupRR.Body.String())
	}
	var setupRes struct {
		Secret string `json:"secret"`
	}
	_ = json.Unmarshal(setupRR.Body.Bytes(), &setupRes)
	code, err := security.GenerateTOTPCode(setupRes.Secret, time.Now().UTC())
	if err != nil {
		t.Fatalf("gen totp: %v", err)
	}
	if rr := doReq(http.MethodPost, "/security/totp/enable", map[string]string{"code": code}); rr.Code != http.StatusOK {
		t.Fatalf("enable totp: %d %s", rr.Code, rr.Body.String())
	}

	// Missing code must fail with 400.
	if rr := doReq(http.MethodPost, "/security/totp/disable", map[string]string{"password": "StrongPass123!"}); rr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when disabling totp without code, got %d %s", rr.Code, rr.Body.String())
	}
	// 5 invalid attempts lock out the user (6th returns 429).
	for i := 0; i < maxAdminTOTPFailures; i++ {
		rr := doReq(http.MethodPost, "/security/totp/disable", map[string]string{"password": "StrongPass123!", "code": "000000"})
		if rr.Code != http.StatusBadRequest {
			t.Fatalf("attempt %d: expected 400, got %d", i+1, rr.Code)
		}
	}
	if rr := doReq(http.MethodPost, "/security/totp/disable", map[string]string{"password": "StrongPass123!", "code": "000000"}); rr.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 after lockout, got %d %s", rr.Code, rr.Body.String())
	}
	h.resetTOTPFailures("adm_1")

	// 2. Project webhook_events create & update validation.
	if rr := doReq(http.MethodPost, "/projects", map[string]any{
		"name":           "BadProj",
		"webhook_events": []string{"order.invalid"},
	}); rr.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid webhook_events, got %d", rr.Code)
	}
	projRR := doReq(http.MethodPost, "/projects", map[string]any{
		"name":           "GoodProj",
		"webhook_url":    "https://merchant.example/hook",
		"webhook_events": []string{"order.paid", "order.overpaid"},
	})
	if projRR.Code != http.StatusCreated {
		t.Fatalf("create project: %d %s", projRR.Code, projRR.Body.String())
	}
	var projRes struct {
		ProjectID string `json:"project_id"`
	}
	_ = json.Unmarshal(projRR.Body.Bytes(), &projRes)
	updRR := doReq(http.MethodPatch, "/projects/"+projRes.ProjectID, map[string]any{
		"webhook_events":     []string{"order.paid"},
		"webhook_events_set": true,
	})
	if updRR.Code != http.StatusOK {
		t.Fatalf("update project webhook_events: %d %s", updRR.Code, updRR.Body.String())
	}
	pDB, err := st.GetProjectByID(ctx, "default", projRes.ProjectID)
	if err != nil || len(pDB.WebhookEvents) != 1 || pDB.WebhookEvents[0] != "order.paid" {
		t.Fatalf("unexpected persisted webhook_events: %+v err=%v", pDB, err)
	}

	// 3. GET /orders/{id} includes latest non-reorged tx_hash.
	now := time.Now().UTC()
	ord := &domain.Order{
		ID: "ord_det_1", TenantID: "default", ProjectID: projRes.ProjectID, MerchantOrderID: "M-DET-1",
		IdempotencyKey: "idem_det_1", CheckoutToken: "chk_det_1", FiatCurrency: "USD",
		FiatAmount: decimal.NewFromInt(10), LockedRate: decimal.NewFromInt(1),
		Chain: "base", Asset: "USDC", ReceiveAddress: "0x1111111111111111111111111111111111111111",
		ExpectedAmount: decimal.NewFromInt(10), PaidAmount: decimal.NewFromInt(10),
		RequiredConfirmations: 20, Status: domain.OrderStatusPaid, Version: 1,
		ExpiresAt: now.Add(time.Hour), GraceUntil: now.Add(2 * time.Hour), CreatedAt: now, UpdatedAt: now,
	}
	if err := st.CreateOrder(ctx, ord); err != nil {
		t.Fatalf("create order: %v", err)
	}
	oid := ord.ID
	if err := st.UpsertChainTransaction(ctx, &domain.ChainTransaction{
		ID: "tx_det_1", TenantID: "default", ProjectID: projRes.ProjectID, OrderID: &oid,
		MatchStatus: domain.MatchStatusMatched, Chain: "base", Asset: "USDC",
		TxHash: "0xabc123def456", LogIndex: 0, BlockNumber: 100, BlockHash: "0xblk",
		FromAddress: "0x2222222222222222222222222222222222222222", ToAddress: ord.ReceiveAddress,
		Amount: decimal.NewFromInt(10), Confirmations: 25, DetectedAt: now,
	}); err != nil {
		t.Fatalf("upsert tx: %v", err)
	}
	detRR := doReq(http.MethodGet, "/orders/"+ord.ID, nil)
	if detRR.Code != http.StatusOK {
		t.Fatalf("get order: %d %s", detRR.Code, detRR.Body.String())
	}
	var detBody map[string]any
	_ = json.Unmarshal(detRR.Body.Bytes(), &detBody)
	if detBody["TxHash"] != "0xabc123def456" {
		t.Fatalf("expected TxHash in order detail, got %+v", detBody)
	}

	// 4. resendWebhook rejects delivering (409) and enforces cooldown (429).
	_ = masterKey
	wh1 := &domain.WebhookDelivery{
		ID: "wh_inflight", TenantID: "default", OrderID: ord.ID, EventType: "order.paid",
		TargetURL: "https://merchant.example/hook", Payload: "{}", Status: domain.WebhookStatusDelivering,
		NextRetryAt: now, CreatedAt: now,
	}
	if err := st.EnqueueWebhook(ctx, wh1); err != nil {
		t.Fatalf("enqueue wh1: %v", err)
	}
	if rr := doReq(http.MethodPost, "/webhooks/wh_inflight/resend", nil); rr.Code != http.StatusConflict {
		t.Fatalf("expected 409 for delivering webhook, got %d %s", rr.Code, rr.Body.String())
	}
	wh2 := &domain.WebhookDelivery{
		ID: "wh_failed", TenantID: "default", OrderID: ord.ID, EventType: "order.paid",
		TargetURL: "https://merchant.example/hook", Payload: "{}", Status: domain.WebhookStatusFailed,
		AttemptCount: 9, LastError: "timeout", NextRetryAt: now, CreatedAt: now,
	}
	if err := st.EnqueueWebhook(ctx, wh2); err != nil {
		t.Fatalf("enqueue wh2: %v", err)
	}
	if rr := doReq(http.MethodPost, "/webhooks/wh_failed/resend", nil); rr.Code != http.StatusOK {
		t.Fatalf("first resend failed: %d %s", rr.Code, rr.Body.String())
	}
	if rr := doReq(http.MethodPost, "/webhooks/wh_failed/resend", nil); rr.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 on immediate second resend, got %d %s", rr.Code, rr.Body.String())
	}
}
