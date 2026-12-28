package scanner

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/usdhook/usdhook-workspace/pkg/metrics"
)

func TestRPCClient_EmitsRateLimitFailoverAndHealthyMetrics(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_RPC", "true")

	primary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer primary.Close()

	backup := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":1,"result":"0x10"}`))
	}))
	defer backup.Close()

	const testChain = "metrics_test_chain"
	client := NewRPCClient([]string{primary.URL, backup.URL}, 2*time.Second, nil).WithChainID(testChain)

	var blockHex string
	ep, err := client.CallJSONRPCWithEndpoint(context.Background(), "eth_blockNumber", []any{}, &blockHex)
	if err != nil {
		t.Fatalf("expected failover to backup, got err: %v", err)
	}
	if ep != backup.URL || blockHex != "0x10" {
		t.Fatalf("unexpected endpoint/result: ep=%s block=%s", ep, blockHex)
	}

	rr := httptest.NewRecorder()
	metrics.Default.Handler()(rr, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	body := rr.Body.String()

	for _, want := range []string{
		`usdhook_rpc_requests_total{chain="metrics_test_chain",outcome="rate_limited"}`,
		`usdhook_rpc_requests_total{chain="metrics_test_chain",outcome="ok"}`,
		`usdhook_rpc_failover_total{chain="metrics_test_chain"}`,
		`usdhook_rpc_healthy_endpoints{chain="metrics_test_chain"} 1`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("expected metric %q in /metrics output:\n%s", want, body)
		}
	}
}
