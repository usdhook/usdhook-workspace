package v1

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
	"github.com/usdhook/usdhook-workspace/pkg/order"
	"github.com/usdhook/usdhook-workspace/pkg/rate"
	"github.com/usdhook/usdhook-workspace/pkg/security"
	"github.com/usdhook/usdhook-workspace/pkg/store/sqlite"
)

type noopQuotaGuard struct{}

func (noopQuotaGuard) AllowCreateOrder(_ context.Context, _ string) error { return nil }

func TestV1Handler_CacheInvalidation_TenantStatus_CheckoutURL_ErrorMapping(t *testing.T) {
	ctx := context.Background()
	st, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "v1_contracts.db"))
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.Migrate(ctx); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	if _, err := st.WriteDB().ExecContext(ctx, `INSERT OR IGNORE INTO tenants (id, name) VALUES ('t1', 'Tenant 1')`); err != nil {
		t.Fatalf("seed tenant: %v", err)
	}
	masterKey := bytes.Repeat([]byte{0x42}, 32)
	sec1 := "secret-v1"
	sec1Enc, _ := security.EncryptAESGCM(masterKey, []byte(sec1))
	now := time.Now().UTC()
	proj := &domain.Project{
		ID: "p1", TenantID: "t1", Name: "Shop", APIKey: "uh_live_1", APISecretEnc: sec1Enc,
		OrderTTLSeconds: 1800, GracePeriodSeconds: 1800, CreatedAt: now,
	}
	if err := st.CreateProject(ctx, proj); err != nil {
		t.Fatalf("create project: %v", err)
	}

	ordSvc := order.NewService(st, rate.NewProvider(), order.NewMemoryLocker(), noopQuotaGuard{}, true)
	h := NewHandler(st, ordSvc, masterKey, "https://default.example")
	h.SetCheckoutBaseURLResolver(func(_ context.Context, p *domain.Project) string {
		return "https://pay." + p.TenantID + ".example/"
	})
	router := h.Routes()

	signedCreate := func(secret, merchantOrderID string) *httptest.ResponseRecorder {
		body, _ := json.Marshal(map[string]any{
			"merchant_order_id": merchantOrderID,
			"fiat_currency":     "USD",
			"fiat_amount":       "10.00",
		})
		ts := strconv.FormatInt(time.Now().Unix(), 10)
		req := httptest.NewRequest(http.MethodPost, "/orders", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-API-Key", proj.APIKey)
		req.Header.Set("X-Timestamp", ts)
		req.Header.Set("X-Signature", security.SignHMACSHA256([]byte(secret), []byte(ts+".POST./orders."+string(body))))
		rr := httptest.NewRecorder()
		router.ServeHTTP(rr, req)
		return rr
	}

	// 1. Create order with sec1 -> verifies dynamic CheckoutBaseURLResolver and fiat/merchant metadata.
	rr := signedCreate(sec1, "M-1")
	if rr.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d %s", rr.Code, rr.Body.String())
	}
	var resp map[string]any
	_ = json.Unmarshal(rr.Body.Bytes(), &resp)
	if got, _ := resp["checkout_url"].(string); !bytes.HasPrefix([]byte(got), []byte("https://pay.t1.example/checkout/")) {
		t.Fatalf("expected custom checkout_url prefix, got %q", got)
	}
	if resp["merchant_order_id"] != "M-1" || resp["fiat_currency"] != "USD" || resp["fiat_amount"] != "10" {
		t.Fatalf("expected merchant_order_id/fiat_currency/fiat_amount in order response, got %+v", resp)
	}

	// 1b. GET /project -> verifies HMAC self-check and available channels.
	if err := st.CreateWalletAddress(ctx, &domain.WalletAddress{
		ID: "w1", TenantID: "t1", ProjectID: proj.ID,
		Chain: "base", Asset: "USDC", Address: "0x1111111111111111111111111111111111111111",
		IsEnabled: true, CreatedAt: now,
	}); err != nil {
		t.Fatalf("create wallet: %v", err)
	}
	tsProj := strconv.FormatInt(time.Now().Unix(), 10)
	projReq := httptest.NewRequest(http.MethodGet, "/project", nil)
	projReq.Header.Set("X-API-Key", proj.APIKey)
	projReq.Header.Set("X-Timestamp", tsProj)
	projReq.Header.Set("X-Signature", security.SignHMACSHA256([]byte(sec1), []byte(tsProj+".GET./project.")))
	projRR := httptest.NewRecorder()
	router.ServeHTTP(projRR, projReq)
	if projRR.Code != http.StatusOK {
		t.Fatalf("expected 200 on GET /project, got %d %s", projRR.Code, projRR.Body.String())
	}
	var projInfo struct {
		ProjectID         string            `json:"project_id"`
		ProjectName       string            `json:"project_name"`
		CheckoutBaseURL   string            `json:"checkout_base_url"`
		AvailableChannels []checkoutChannel `json:"available_channels"`
	}
	if err := json.Unmarshal(projRR.Body.Bytes(), &projInfo); err != nil {
		t.Fatalf("decode /project: %v", err)
	}
	if projInfo.ProjectID != proj.ID || projInfo.ProjectName != proj.Name || projInfo.CheckoutBaseURL != "https://pay.t1.example" {
		t.Fatalf("unexpected /project metadata: %+v", projInfo)
	}
	if len(projInfo.AvailableChannels) != 1 || projInfo.AvailableChannels[0].Chain != "base" || projInfo.AvailableChannels[0].Asset != "USDC" {
		t.Fatalf("unexpected available_channels: %+v", projInfo.AvailableChannels)
	}

	// 2. Rotate secret in DB and invalidate cache -> old secret fails immediately, new secret succeeds.
	sec2 := "secret-v2"
	proj.APISecretEnc, _ = security.EncryptAESGCM(masterKey, []byte(sec2))
	if err := st.UpdateProject(ctx, proj); err != nil {
		t.Fatalf("update project: %v", err)
	}
	h.InvalidateProjectCache(proj.APIKey)
	if rr := signedCreate(sec1, "M-2"); rr.Code != http.StatusUnauthorized {
		t.Fatalf("expected old secret rejected immediately after InvalidateProjectCache, got %d", rr.Code)
	}
	if rr := signedCreate(sec2, "M-2"); rr.Code != http.StatusCreated {
		t.Fatalf("expected new secret accepted after InvalidateProjectCache, got %d %s", rr.Code, rr.Body.String())
	}

	// 3. TenantStatusChecker returning ErrTenantSuspended -> 403 Forbidden on both API and unpaid checkout state.
	h.SetTenantStatusChecker(func(_ context.Context, _ string) error {
		return domain.ErrTenantSuspended
	})
	if rr := signedCreate(sec2, "M-3"); rr.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for suspended tenant, got %d", rr.Code)
	}
	if chkToken, _ := resp["checkout_token"].(string); chkToken != "" {
		chkReq := httptest.NewRequest(http.MethodGet, "/checkout/"+chkToken+"/state", nil)
		chkRR := httptest.NewRecorder()
		router.ServeHTTP(chkRR, chkReq)
		if chkRR.Code != http.StatusForbidden {
			t.Fatalf("expected 403 on unpaid checkout state for suspended tenant, got %d %s", chkRR.Code, chkRR.Body.String())
		}
	}

	// 4. Reject reserved metadata._protocol key to prevent EasyPay webhook hijacking.
	h.SetTenantStatusChecker(nil)
	for _, keyName := range []string{"_protocol", "_PROTOCOL", " _Protocol "} {
		badBody, _ := json.Marshal(map[string]any{
			"merchant_order_id": "M-BAD-PROTO",
			"fiat_currency":     "USD",
			"fiat_amount":       "10.00",
			"metadata":          map[string]any{keyName: "easypay"},
		})
		tsBad := strconv.FormatInt(time.Now().Unix(), 10)
		badReq := httptest.NewRequest(http.MethodPost, "/orders", bytes.NewReader(badBody))
		badReq.Header.Set("Content-Type", "application/json")
		badReq.Header.Set("X-API-Key", proj.APIKey)
		badReq.Header.Set("X-Timestamp", tsBad)
		badReq.Header.Set("X-Signature", security.SignHMACSHA256([]byte(sec2), []byte(tsBad+".POST./orders."+string(badBody))))
		badRR := httptest.NewRecorder()
		router.ServeHTTP(badRR, badReq)
		if badRR.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for reserved metadata key %q, got %d %s", keyName, badRR.Code, badRR.Body.String())
		}
	}

	// 5. Domain error mapping checks (409 OptimisticLock, 429 QuotaExceeded, 403 TenantSuspended).
	for _, tc := range []struct {
		err  error
		want int
	}{
		{domain.ErrOptimisticLock, http.StatusConflict},
		{domain.ErrQuotaExceeded, http.StatusTooManyRequests},
		{domain.ErrTenantSuspended, http.StatusForbidden},
	} {
		rec := httptest.NewRecorder()
		handleDomainError(rec, tc.err)
		if rec.Code != tc.want {
			t.Fatalf("handleDomainError(%v): got %d, want %d", tc.err, rec.Code, tc.want)
		}
	}

	// 6. GET /orders/{order_id} includes tx_hash and confirmations fields.
	if ordID, _ := resp["order_id"].(string); ordID != "" {
		tsGet := strconv.FormatInt(time.Now().Unix(), 10)
		getPath := "/orders/" + ordID
		getReq := httptest.NewRequest(http.MethodGet, getPath, nil)
		getReq.Header.Set("X-API-Key", proj.APIKey)
		getReq.Header.Set("X-Timestamp", tsGet)
		getReq.Header.Set("X-Signature", security.SignHMACSHA256([]byte(sec2), []byte(tsGet+".GET."+getPath+".")))
		getRR := httptest.NewRecorder()
		router.ServeHTTP(getRR, getReq)
		if getRR.Code != http.StatusOK {
			t.Fatalf("expected 200 on GET /orders/{id}, got %d %s", getRR.Code, getRR.Body.String())
		}
		var ordResp map[string]any
		_ = json.Unmarshal(getRR.Body.Bytes(), &ordResp)
		if _, hasTx := ordResp["tx_hash"]; !hasTx {
			t.Fatalf("expected tx_hash field in GET /orders/{id} response, got %+v", ordResp)
		}
		if _, hasConfs := ordResp["confirmations"]; !hasConfs {
			t.Fatalf("expected confirmations field in GET /orders/{id} response, got %+v", ordResp)
		}
	}
}
