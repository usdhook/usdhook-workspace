package security

import (
	"net/url"
	"strings"
	"testing"
)

func FuzzValidateWebhookURL(f *testing.F) {
	seeds := []string{
		"https://merchant.example.com/webhook",
		"http://merchant.example.com/webhook",
		"http://127.0.0.1/hook",
		"https://127.0.0.1:8080/hook",
		"https://[::1]/hook",
		"https://[::ffff:127.0.0.1]/hook",
		"https://169.254.169.254/latest/meta-data/",
		"https://10.0.0.1/internal",
		"https://user:pass@127.0.0.1/hook",
		"https://localhost/hook",
		"ftp://example.com/file",
		"javascript:alert(1)",
		"http://[]",
		"https://:443",
		"",
		"://broken",
	}
	for _, s := range seeds {
		f.Add(s, false)
		f.Add(s, true)
	}
	f.Fuzz(func(t *testing.T, raw string, allowHTTP bool) {
		err := ValidateWebhookURL(raw, allowHTTP)
		if err != nil {
			return
		}
		// Any accepted URL must parse cleanly and have an allowed scheme + non-empty host.
		u, parseErr := url.Parse(strings.TrimSpace(raw))
		if parseErr != nil || u.Hostname() == "" {
			t.Fatalf("ValidateWebhookURL accepted invalid URL %q", raw)
		}
		scheme := strings.ToLower(u.Scheme)
		if !allowHTTP && scheme != "https" {
			t.Fatalf("ValidateWebhookURL accepted non-https scheme %q with allowHTTP=false", raw)
		}
		if scheme != "http" && scheme != "https" {
			t.Fatalf("ValidateWebhookURL accepted disallowed scheme %q", raw)
		}
	})
}

func FuzzComputeEasyPayMD5(f *testing.F) {
	f.Add("pid=1001&money=10.00&out_trade_no=ORD1&type=usdt", "secret123")
	f.Add("pid=1&sign=abc&sign_type=MD5&empty=&money=0.01", "")
	f.Add("a=1&b=2&c=hello%20world", "s!@#")
	f.Fuzz(func(t *testing.T, rawQuery, secret string) {
		vals, err := url.ParseQuery(rawQuery)
		if err != nil {
			return
		}
		sig1 := ComputeEasyPayMD5(vals, secret)
		sig2 := ComputeEasyPayMD5(vals, secret)
		if sig1 != sig2 {
			t.Fatalf("non-deterministic EasyPay MD5: %q vs %q", sig1, sig2)
		}
		if len(sig1) != 32 {
			t.Fatalf("expected 32-char MD5 hex, got %d (%q)", len(sig1), sig1)
		}
		if sig1 != strings.ToLower(sig1) {
			t.Fatalf("expected lowercase hex MD5, got %q", sig1)
		}
	})
}
