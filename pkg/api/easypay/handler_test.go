package easypay

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
	"github.com/usdhook/usdhook-workspace/pkg/order"
	"github.com/usdhook/usdhook-workspace/pkg/rate"
	"github.com/usdhook/usdhook-workspace/pkg/security"
	"github.com/usdhook/usdhook-workspace/pkg/store/sqlite"
)

type stubQuotaGuard struct {
	err error
}

func (g *stubQuotaGuard) AllowCreateOrder(_ context.Context, _ string) error { return g.err }

func setupEasyPayTestEnv(t *testing.T, allowHTTP bool) (*Handler, *domain.Project, string, *stubQuotaGuard) {
	t.Helper()
	ctx := context.Background()
	st, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "easypay.db"))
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

	masterKey := bytes.Repeat([]byte{0x33}, 32)
	apiSecEnc, _ := security.EncryptAESGCM(masterKey, []byte("api-secret"))
	epSecret := "ep-secret-999"
	epSecEnc, _ := security.EncryptAESGCM(masterKey, []byte(epSecret))

	now := time.Now().UTC()
	proj := &domain.Project{
		ID:                 "p_ep",
		TenantID:           "t1",
		Name:               "EasyPay Shop",
		APIKey:             "uh_ep_pid_1",
		APISecretEnc:       apiSecEnc,
		EasyPayEnabled:     true,
		EasyPaySecretEnc:   epSecEnc,
		OrderTTLSeconds:    1800,
		GracePeriodSeconds: 1800,
		CreatedAt:          now,
	}
	if err := st.CreateProject(ctx, proj); err != nil {
		t.Fatalf("create project: %v", err)
	}

	qg := &stubQuotaGuard{}
	ordSvc := order.NewService(st, rate.NewProvider(), order.NewMemoryLocker(), qg, allowHTTP)
	h := NewHandler(st, ordSvc, masterKey, "https://pay.default.example")
	return h, proj, epSecret, qg
}

func signEasyPayParams(params url.Values, secret string) url.Values {
	out := url.Values{}
	for k, vals := range params {
		for _, v := range vals {
			out.Add(k, v)
		}
	}
	out.Set("sign_type", "MD5")
	out.Set("sign", security.ComputeEasyPayMD5(out, secret))
	return out
}

func TestEasyPayHandler_SecurityAndValidation(t *testing.T) {
	h, proj, epSecret, qg := setupEasyPayTestEnv(t, false)
	router := h.Routes()

	t.Run("rejects unsupported sign_type", func(t *testing.T) {
		form := url.Values{
			"pid":          {proj.APIKey},
			"out_trade_no": {"ORD-1"},
			"money":        {"10.00"},
			"sign_type":    {"RSA"},
			"sign":         {"deadbeef"},
		}
		req := httptest.NewRequest(http.MethodPost, "/mapi.php", strings.NewReader(form.Encode()))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		rr := httptest.NewRecorder()
		router.ServeHTTP(rr, req)
		if rr.Code != http.StatusBadRequest {
			t.Fatalf("expected 400, got %d %s", rr.Code, rr.Body.String())
		}
	})

	t.Run("rejects invalid md5 signature and tampered amount", func(t *testing.T) {
		form := signEasyPayParams(url.Values{
			"pid":          {proj.APIKey},
			"out_trade_no": {"ORD-TAMPER"},
			"money":        {"10.00"},
			"currency":     {"USD"},
		}, epSecret)
		// Tamper money after signing
		form.Set("money", "0.01")
		req := httptest.NewRequest(http.MethodPost, "/mapi.php", strings.NewReader(form.Encode()))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		rr := httptest.NewRecorder()
		router.ServeHTTP(rr, req)
		if rr.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401 on tampered amount, got %d %s", rr.Code, rr.Body.String())
		}
	})

	t.Run("rejects zero, negative, and non-numeric money", func(t *testing.T) {
		for _, badMoney := range []string{"0", "-5.00", "abc", "0.00"} {
			form := signEasyPayParams(url.Values{
				"pid":          {proj.APIKey},
				"out_trade_no": {"ORD-BAD-" + badMoney},
				"money":        {badMoney},
				"currency":     {"USD"},
			}, epSecret)
			req := httptest.NewRequest(http.MethodPost, "/mapi.php", strings.NewReader(form.Encode()))
			req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			rr := httptest.NewRecorder()
			router.ServeHTTP(rr, req)
			if rr.Code != http.StatusBadRequest {
				t.Fatalf("money=%q: expected 400, got %d %s", badMoney, rr.Code, rr.Body.String())
			}
		}
	})

	t.Run("blocks SSRF and plain HTTP notify_url when allowHTTP=false", func(t *testing.T) {
		badURLs := []string{
			"http://127.0.0.1/hook",
			"https://169.254.169.254/latest/meta-data/",
			"http://merchant.example.com/notify",
			"https://[::1]/hook",
		}
		for i, u := range badURLs {
			form := signEasyPayParams(url.Values{
				"pid":          {proj.APIKey},
				"out_trade_no": {"ORD-SSRF-" + string(rune('A'+i))},
				"money":        {"12.00"},
				"currency":     {"USD"},
				"notify_url":   {u},
			}, epSecret)
			req := httptest.NewRequest(http.MethodPost, "/mapi.php", strings.NewReader(form.Encode()))
			req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			rr := httptest.NewRecorder()
			router.ServeHTTP(rr, req)
			if rr.Code != http.StatusBadRequest {
				t.Fatalf("notify_url=%q: expected 400 SSRF block, got %d %s", u, rr.Code, rr.Body.String())
			}
		}
	})

	t.Run("maps tenant suspended to 403 and quota exceeded to 429", func(t *testing.T) {
		h.SetTenantStatusChecker(func(_ context.Context, _ string) error {
			return domain.ErrTenantSuspended
		})
		form := signEasyPayParams(url.Values{
			"pid":          {proj.APIKey},
			"out_trade_no": {"ORD-SUSP"},
			"money":        {"15.00"},
			"currency":     {"USD"},
		}, epSecret)
		req := httptest.NewRequest(http.MethodPost, "/mapi.php", strings.NewReader(form.Encode()))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		rr := httptest.NewRecorder()
		router.ServeHTTP(rr, req)
		if rr.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for suspended tenant, got %d %s", rr.Code, rr.Body.String())
		}

		// Re-enable tenant, trigger quota exceeded
		h.SetTenantStatusChecker(nil)
		qg.err = domain.ErrQuotaExceeded
		defer func() { qg.err = nil }()
		req2 := httptest.NewRequest(http.MethodPost, "/mapi.php", strings.NewReader(form.Encode()))
		req2.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		rr2 := httptest.NewRecorder()
		router.ServeHTTP(rr2, req2)
		if rr2.Code != http.StatusTooManyRequests {
			t.Fatalf("expected 429 for quota exceeded, got %d %s", rr2.Code, rr2.Body.String())
		}
	})
}

func TestEasyPayHandler_CreateIdempotencySubmitAndFallback(t *testing.T) {
	h, proj, epSecret, _ := setupEasyPayTestEnv(t, false)
	h.SetCheckoutBaseURLResolver(func(_ context.Context, p *domain.Project) string {
		return "https://checkout." + p.TenantID + ".example/"
	})
	router := h.Routes()

	// 1. MAPI create with generic type=usdt (no tron wallet configured -> gracefully falls back to checkout selection)
	form := signEasyPayParams(url.Values{
		"pid":          {proj.APIKey},
		"out_trade_no": {"ORD-OK-1"},
		"money":        {"25.00"},
		"currency":     {"USD"},
		"type":         {"usdt"},
		"name":         {"Pro Plan"},
		"notify_url":   {"https://merchant.example.com/easypay/notify"},
		"return_url":   {"https://merchant.example.com/done"},
	}, epSecret)

	req1 := httptest.NewRequest(http.MethodPost, "/mapi.php", strings.NewReader(form.Encode()))
	req1.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	rr1 := httptest.NewRecorder()
	router.ServeHTTP(rr1, req1)
	if rr1.Code != http.StatusOK {
		t.Fatalf("expected 200 from /mapi.php, got %d %s", rr1.Code, rr1.Body.String())
	}
	var res1 map[string]any
	if err := json.Unmarshal(rr1.Body.Bytes(), &res1); err != nil {
		t.Fatalf("decode mapi response: %v", err)
	}
	if res1["code"] != float64(1) {
		t.Fatalf("expected code=1, got %v", res1)
	}
	payURL, _ := res1["payurl"].(string)
	if !strings.HasPrefix(payURL, "https://checkout.t1.example/checkout/") {
		t.Fatalf("unexpected payurl: %q", payURL)
	}

	// 2. Idempotent replay with same out_trade_no returns same trade_no
	req2 := httptest.NewRequest(http.MethodPost, "/mapi.php", strings.NewReader(form.Encode()))
	req2.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	rr2 := httptest.NewRecorder()
	router.ServeHTTP(rr2, req2)
	if rr2.Code != http.StatusOK {
		t.Fatalf("expected 200 on idempotent replay, got %d %s", rr2.Code, rr2.Body.String())
	}
	var res2 map[string]any
	_ = json.Unmarshal(rr2.Body.Bytes(), &res2)
	if res2["trade_no"] != res1["trade_no"] {
		t.Fatalf("idempotency mismatch: first=%v second=%v", res1["trade_no"], res2["trade_no"])
	}

	// 3. /submit.php via GET redirects to checkout URL
	req3 := httptest.NewRequest(http.MethodGet, "/submit.php?"+form.Encode(), nil)
	rr3 := httptest.NewRecorder()
	router.ServeHTTP(rr3, req3)
	if rr3.Code != http.StatusFound {
		t.Fatalf("expected 302 from /submit.php, got %d %s", rr3.Code, rr3.Body.String())
	}
	if loc := rr3.Header().Get("Location"); loc != payURL {
		t.Fatalf("expected redirect to %q, got %q", payURL, loc)
	}
}
