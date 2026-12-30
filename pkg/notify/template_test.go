package notify

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
)

func TestNormalizeLang(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"", LangEN},
		{"en", LangEN},
		{"EN", LangEN},
		{"zh", LangZH},
		{" ZH ", LangZH},
		{"fr", LangEN},
		{"zh-CN", LangEN},
	}
	for _, tc := range cases {
		if got := NormalizeLang(tc.in); got != tc.want {
			t.Errorf("NormalizeLang(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestRenderTelegramAlert_AllSixTypesBilingual(t *testing.T) {
	baseURL := "https://pay.example.com"
	addr := "0x54503c111122223333444455556666777788d504"
	fromAddr := "0x999988887777666655554444333322221111abcd"
	txHash := "0x54503caabbccddeeff0011223344556677889900aabbccddeeff00112233d504"
	expURL := "https://basescan.org/tx/" + txHash

	t.Run("order.paid", func(t *testing.T) {
		ev := domain.AlertEvent{
			OrderID: "ord_paid_01", EventType: "order.paid", Title: "Payment Confirmed",
			Meta: &domain.AlertMeta{
				ProjectName: "Demo Shop", MerchantOrderID: "M_2026_01",
				ChainID: "base", ChainName: "Base", Asset: "USDC",
				PaidAmount: "0.0201", ExpectedAmount: "0.0201",
				FiatCurrency: "USD", FiatAmount: "0.02",
				ToAddress: addr, TxHash: txHash, ExplorerTxURL: expURL, DurationSec: 75,
			},
		}
		zhHTML, zhBtns := RenderTelegramAlert(ev, LangZH, baseURL)
		for _, want := range []string{"✅ <b>收款已确认</b> · Demo Shop", "0.0201 USDC", "≈ $0.02 USD", "Base", "1分15秒", "<code>ord_paid_01</code>", "<code>M_2026_01</code>", "<code>0x54503c...d504</code>"} {
			if !strings.Contains(zhHTML, want) {
				t.Errorf("zh order.paid missing %q in:\n%s", want, zhHTML)
			}
		}
		if len(zhBtns) != 1 || len(zhBtns[0]) != 2 {
			t.Fatalf("expected 2 buttons, got %#v", zhBtns)
		}
		if zhBtns[0][0].Text != "🔍 查看链上交易" || zhBtns[0][0].URL != expURL {
			t.Errorf("unexpected explorer button: %#v", zhBtns[0][0])
		}
		if zhBtns[0][1].Text != "📋 后台查看订单" || zhBtns[0][1].URL != "https://pay.example.com/admin?tab=orders&q=ord_paid_01" {
			t.Errorf("unexpected admin button: %#v", zhBtns[0][1])
		}

		enHTML, enBtns := RenderTelegramAlert(ev, LangEN, baseURL)
		for _, want := range []string{"✅ <b>Payment Confirmed</b> · Demo Shop", "0.0201 USDC", "≈ $0.02 USD", "Base", "1m 15s", "<code>ord_paid_01</code>", "<code>M_2026_01</code>"} {
			if !strings.Contains(enHTML, want) {
				t.Errorf("en order.paid missing %q in:\n%s", want, enHTML)
			}
		}
		if len(enBtns) != 1 || len(enBtns[0]) != 2 || enBtns[0][0].Text != "🔍 View on Explorer" || enBtns[0][1].Text != "📋 Open in Admin" {
			t.Fatalf("unexpected en buttons: %#v", enBtns)
		}
	})

	t.Run("order.overpaid", func(t *testing.T) {
		ev := domain.AlertEvent{
			OrderID: "ord_over_01", EventType: "order.overpaid", Title: "Payment Confirmed",
			Meta: &domain.AlertMeta{
				ProjectName: "Shop", MerchantOrderID: "M_OVER",
				ChainID: "base", ChainName: "Base", Asset: "USDC",
				PaidAmount: "0.0200", ExpectedAmount: "0.0175", OverpaidAmount: "0.0025",
				FiatCurrency: "USD", FiatAmount: "0.02",
				ToAddress: addr, TxHash: txHash, ExplorerTxURL: expURL, DurationSec: 12,
			},
		}
		zhHTML, _ := RenderTelegramAlert(ev, LangZH, baseURL)
		if !strings.Contains(zhHTML, "💰 <b>超额收款</b>") || !strings.Contains(zhHTML, "应收 0.0175 · 多付 +0.0025") {
			t.Errorf("unexpected zh overpaid:\n%s", zhHTML)
		}
		enHTML, _ := RenderTelegramAlert(ev, LangEN, baseURL)
		if !strings.Contains(enHTML, "💰 <b>Overpayment Confirmed</b>") || !strings.Contains(enHTML, "expected 0.0175 · +0.0025 over") {
			t.Errorf("unexpected en overpaid:\n%s", enHTML)
		}
	})

	t.Run("order.late_paid", func(t *testing.T) {
		ev := domain.AlertEvent{
			OrderID: "ord_late_01", EventType: "order.late_paid", Title: "Late Payment (Grace Period)",
			Meta: &domain.AlertMeta{
				MerchantOrderID: "M_LATE", ChainID: "tron", ChainName: "Tron", Asset: "USDT",
				PaidAmount: "50.0012", TxHash: txHash, ExplorerTxURL: expURL,
			},
		}
		zhHTML, _ := RenderTelegramAlert(ev, LangZH, baseURL)
		if !strings.Contains(zhHTML, "⏰ <b>宽限期迟付</b>") || !strings.Contains(zhHTML, "人工核查") {
			t.Errorf("unexpected zh late_paid:\n%s", zhHTML)
		}
		enHTML, _ := RenderTelegramAlert(ev, LangEN, baseURL)
		if !strings.Contains(enHTML, "⏰ <b>Late Payment (Grace Period)</b>") || !strings.Contains(enHTML, "Manual review") {
			t.Errorf("unexpected en late_paid:\n%s", enHTML)
		}
	})

	t.Run("transfer.unmatched", func(t *testing.T) {
		ev := domain.AlertEvent{
			EventType: "transfer.unmatched", Title: "Unmatched / Orphan Transfer",
			Meta: &domain.AlertMeta{
				ChainID: "polygon", ChainName: "Polygon PoS", Asset: "USDT0",
				PaidAmount: "12.5", FromAddress: fromAddr, ToAddress: addr,
				TxHash: txHash, ExplorerTxURL: expURL,
			},
		}
		zhHTML, zhBtns := RenderTelegramAlert(ev, LangZH, baseURL)
		if !strings.Contains(zhHTML, "⚠️ <b>未匹配转账</b>") || !strings.Contains(zhHTML, "<code>0x999988...abcd</code>") {
			t.Errorf("unexpected zh unmatched:\n%s", zhHTML)
		}
		if len(zhBtns) != 1 || len(zhBtns[0]) != 2 || zhBtns[0][1].URL != "https://pay.example.com/admin?tab=orphans" {
			t.Fatalf("expected orphan admin link, got %#v", zhBtns)
		}
		enHTML, _ := RenderTelegramAlert(ev, LangEN, baseURL)
		if !strings.Contains(enHTML, "⚠️ <b>Unmatched Transfer</b>") || !strings.Contains(enHTML, "Polygon PoS") {
			t.Errorf("unexpected en unmatched:\n%s", enHTML)
		}
	})

	t.Run("chain.reorg", func(t *testing.T) {
		ev := domain.AlertEvent{
			OrderID: "ord_reorg_01", EventType: "chain.reorg", Title: "Chain Reorg Detected",
			Meta: &domain.AlertMeta{
				ChainID: "polygon", ChainName: "Polygon PoS", Asset: "USDC",
				PaidAmount: "99.99", TxHash: txHash, ExplorerTxURL: expURL,
			},
		}
		zhHTML, _ := RenderTelegramAlert(ev, LangZH, baseURL)
		if !strings.Contains(zhHTML, "🚨 <b>链重组回滚告警</b>") || !strings.Contains(zhHTML, "<code>ord_reorg_01</code>") {
			t.Errorf("unexpected zh reorg:\n%s", zhHTML)
		}
		enHTML, _ := RenderTelegramAlert(ev, LangEN, baseURL)
		if !strings.Contains(enHTML, "🚨 <b>Chain Reorg Detected</b>") || !strings.Contains(enHTML, "99.99 USDC") {
			t.Errorf("unexpected en reorg:\n%s", enHTML)
		}
	})

	t.Run("settlement.anomaly_truncates_240_runes", func(t *testing.T) {
		longErr := strings.Repeat("异常error<tag>&_", 40)
		ev := domain.AlertEvent{
			OrderID: "ord_err_01", EventType: "settlement.anomaly", Title: "Settlement Event Isolated",
			Meta: &domain.AlertMeta{
				ChainID: "base", ChainName: "Base", TxHash: txHash, ExplorerTxURL: expURL,
				ErrorSummary: longErr,
			},
		}
		zhHTML, _ := RenderTelegramAlert(ev, LangZH, baseURL)
		if !strings.Contains(zhHTML, "🚨 <b>结算异常隔离</b>") {
			t.Errorf("unexpected zh anomaly:\n%s", zhHTML)
		}
		if !strings.Contains(zhHTML, "&lt;tag&gt;&amp;_") {
			t.Errorf("expected HTML-escaped error summary in:\n%s", zhHTML)
		}
		truncated := truncateRunes(longErr, maxErrorSummaryRunes)
		if utf8.RuneCountInString(truncated) != maxErrorSummaryRunes || !strings.HasSuffix(truncated, "...") {
			t.Errorf("expected 240 runes with ellipsis, got %d: %q", utf8.RuneCountInString(truncated), truncated)
		}

		enHTML, _ := RenderTelegramAlert(ev, LangEN, baseURL)
		if !strings.Contains(enHTML, "🚨 <b>Settlement Anomaly Isolated</b>") {
			t.Errorf("unexpected en anomaly:\n%s", enHTML)
		}
	})
}

func TestRenderTelegramAlert_HTMLEscapingAndLocalhostDegradationAndNilMeta(t *testing.T) {
	ev := domain.AlertEvent{
		OrderID: "ord_<1>&_x", EventType: "order.paid", Title: "Payment <Confirmed>",
		Meta: &domain.AlertMeta{
			ProjectName: `<script>alert("x")</script> & Co_1`, MerchantOrderID: "M_<A&B>_9",
			ChainID: "base", ChainName: "Base", Asset: "USDC",
			PaidAmount: "10.00", TxHash: "0x54503c111122223333444455556666777788d504",
			ExplorerTxURL: "https://basescan.org/tx/0x54503c111122223333444455556666777788d504",
		},
	}

	for _, badBase := range []string{"", "http://pay.example.com", "https://localhost:8080", "https://127.0.0.1:8443", "https://[::1]:8443"} {
		htmlText, btns := RenderTelegramAlert(ev, LangEN, badBase)
		if strings.Contains(htmlText, "<script>") {
			t.Fatalf("unescaped <script> in output: %s", htmlText)
		}
		if !strings.Contains(htmlText, "&lt;script&gt;") || !strings.Contains(htmlText, "&amp; Co_1") {
			t.Fatalf("expected escaped project name in: %s", htmlText)
		}
		if len(btns) != 1 || len(btns[0]) != 1 || btns[0][0].Text != "🔍 View on Explorer" {
			t.Fatalf("for base=%q expected only Explorer button (no localhost admin button), got %#v", badBase, btns)
		}
	}

	// Nil Meta fallback
	fallbackEv := domain.AlertEvent{
		Title: "Alert <A&B>",
		Body:  "Line 1 <tag> & _underscore_",
	}
	fbHTML, fbBtns := RenderTelegramAlert(fallbackEv, LangZH, "https://pay.example.com")
	want := "<b>[Alert &lt;A&amp;B&gt;]</b>\nLine 1 &lt;tag&gt; &amp; _underscore_"
	if fbHTML != want || fbBtns != nil {
		t.Fatalf("nil meta fallback mismatch:\ngot:  %q (btns=%#v)\nwant: %q", fbHTML, fbBtns, want)
	}
}

func TestRenderTelegramTestAlert(t *testing.T) {
	zh := RenderTelegramTestAlert(LangZH)
	if !strings.Contains(zh, "USDHook 测试通知") || !strings.Contains(zh, "<code>ord_test_demo001</code>") {
		t.Errorf("unexpected zh test alert:\n%s", zh)
	}
	en := RenderTelegramTestAlert("invalid")
	if !strings.Contains(en, "USDHook Test Alert") || !strings.Contains(en, "<code>ord_test_demo001</code>") {
		t.Errorf("unexpected en test alert:\n%s", en)
	}
}

func TestTelegramNotifier_SendEventPayloadAndTokenSanitization(t *testing.T) {
	var captured map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer r.Body.Close()
		if err := json.NewDecoder(r.Body).Decode(&captured); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	defer srv.Close()

	botToken := "123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ_1234"
	tg := NewDynamicTelegramNotifier(true, botToken, "-1001234567890")
	defer tg.Close()
	tg.apiBaseURL = srv.URL
	tg.SetLang(LangZH)
	tg.SetAppBaseURL("https://pay.example.com")

	err := tg.SendEvent(context.Background(), domain.AlertEvent{
		OrderID: "ord_send_1", EventType: "order.paid", Title: "Payment Confirmed",
		Meta: &domain.AlertMeta{
			ChainID: "base", ChainName: "Base", Asset: "USDC", PaidAmount: "5.0001",
			TxHash: "0x54503c111122223333444455556666777788d504",
			ExplorerTxURL: "https://basescan.org/tx/0x54503c111122223333444455556666777788d504",
		},
	})
	if err != nil {
		t.Fatalf("SendEvent failed: %v", err)
	}
	if captured["parse_mode"] != "HTML" {
		t.Fatalf("expected parse_mode=HTML, got %#v", captured["parse_mode"])
	}
	lpo, ok := captured["link_preview_options"].(map[string]any)
	if !ok || lpo["is_disabled"] != true {
		t.Fatalf("expected link_preview_options.is_disabled=true, got %#v", captured["link_preview_options"])
	}
	rm, ok := captured["reply_markup"].(map[string]any)
	if !ok || rm["inline_keyboard"] == nil {
		t.Fatalf("expected reply_markup.inline_keyboard, got %#v", captured["reply_markup"])
	}

	// Verify bot token is never leaked in transport errors.
	tg.apiBaseURL = "http://127.0.0.1:1"
	err = tg.SendHTML(context.Background(), "<b>test</b>", nil)
	if err == nil {
		t.Fatalf("expected transport error")
	}
	if strings.Contains(err.Error(), botToken) {
		t.Fatalf("bot token leaked in error: %v", err)
	}
}

func TestIsPublicHTTPSURL_RejectsPrivateAndLoopbackIPs(t *testing.T) {
	bad := []string{
		"",
		"http://pay.example.com",
		"https://localhost/admin",
		"https://sub.localhost/admin",
		"https://127.0.0.1/admin",
		"https://127.0.0.2/admin",
		"https://[::1]/admin",
		"https://0.0.0.0/admin",
		"https://10.0.0.5/admin",
		"https://192.168.1.10/admin",
		"https://169.254.169.254/admin",
	}
	for _, u := range bad {
		if isPublicHTTPSURL(u) {
			t.Errorf("expected isPublicHTTPSURL(%q) == false", u)
		}
	}
	if !isPublicHTTPSURL("https://pay.example.com/admin") {
		t.Errorf("expected public https URL allowed")
	}
}
