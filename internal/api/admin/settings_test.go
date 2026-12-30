package admin

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/usdhook/usdhook-workspace/pkg/order"
	"github.com/usdhook/usdhook-workspace/pkg/rate"
	"github.com/usdhook/usdhook-workspace/pkg/settlement"
	"github.com/usdhook/usdhook-workspace/pkg/store/sqlite"
)

func TestTelegramLangSettingsReadWriteAndValidation(t *testing.T) {
	ctx := context.Background()
	st, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "settings_test.db"))
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	defer st.Close()
	if err := st.Migrate(ctx); err != nil {
		t.Fatalf("migrate sqlite: %v", err)
	}

	masterKey := bytes.Repeat([]byte{0x42}, 32)
	ordSvc := order.NewService(st, rate.NewProvider(), order.NewMemoryLocker(), noopQuotaGuard{}, true)
	setSvc := settlement.NewService(st, nil)
	h := NewHandler(st, ordSvc, setSvc, masterKey, "https://pay.example.com", false, true)

	reloaded := 0
	h.SetSettingsReloadHandler(func() { reloaded++ })

	// 1. Default GET returns telegram_lang="en"
	getRec := httptest.NewRecorder()
	h.getSystemSettings(getRec, httptest.NewRequest(http.MethodGet, "/admin/api/settings", nil))
	if getRec.Code != http.StatusOK {
		t.Fatalf("GET settings status = %d: %s", getRec.Code, getRec.Body.String())
	}
	var got map[string]any
	if err := json.Unmarshal(getRec.Body.Bytes(), &got); err != nil {
		t.Fatalf("unmarshal GET: %v", err)
	}
	if got["telegram_lang"] != "en" {
		t.Fatalf("expected default telegram_lang='en', got %#v", got["telegram_lang"])
	}

	// 2. PATCH valid "zh" persists and triggers reload
	patchReq := httptest.NewRequest(http.MethodPatch, "/admin/api/settings", bytes.NewBufferString(`{"telegram_lang":"zh"}`))
	patchRec := httptest.NewRecorder()
	h.updateSystemSettings(patchRec, patchReq)
	if patchRec.Code != http.StatusOK {
		t.Fatalf("PATCH zh status = %d: %s", patchRec.Code, patchRec.Body.String())
	}
	if err := json.Unmarshal(patchRec.Body.Bytes(), &got); err != nil {
		t.Fatalf("unmarshal PATCH: %v", err)
	}
	if got["telegram_lang"] != "zh" {
		t.Fatalf("expected telegram_lang='zh', got %#v", got["telegram_lang"])
	}
	if reloaded != 1 {
		t.Fatalf("expected reload callback once, got %d", reloaded)
	}
	rs, err := LoadRuntimeSettings(ctx, st, masterKey)
	if err != nil || rs.TelegramLang != "zh" {
		t.Fatalf("expected persisted TelegramLang='zh', got %+v err=%v", rs, err)
	}

	// 3. PATCH invalid telegram_lang returns 400
	for _, body := range []string{`{"telegram_lang":"fr"}`, `{"telegram_lang":""}`} {
		badReq := httptest.NewRequest(http.MethodPatch, "/admin/api/settings", bytes.NewBufferString(body))
		badRec := httptest.NewRecorder()
		h.updateSystemSettings(badRec, badReq)
		if badRec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for %s, got %d: %s", body, badRec.Code, badRec.Body.String())
		}
	}

	// 4. testTelegramAlert rejects invalid telegram_lang with 400
	badTestReq := httptest.NewRequest(http.MethodPost, "/admin/api/settings/test-telegram", bytes.NewBufferString(`{"telegram_lang":"jp"}`))
	badTestRec := httptest.NewRecorder()
	h.testTelegramAlert(badTestRec, badTestReq)
	if badTestRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid test telegram_lang, got %d: %s", badTestRec.Code, badTestRec.Body.String())
	}
}
