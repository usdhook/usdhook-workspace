package main

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/shopspring/decimal"

	"github.com/usdhook/usdhook-workspace/pkg/security"
	"github.com/usdhook/usdhook-workspace/pkg/store/sqlite"
)

const (
	gateBaseUSDCContract = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"
	gateWalletAddress    = "0x2222222222222222222222222222222222222222"
	gatePayerAddress     = "0x3333333333333333333333333333333333333333"
	gateTransferTopic    = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"
)

type mockEVMLog struct {
	Address     string   `json:"address"`
	Topics      []string `json:"topics"`
	Data        string   `json:"data"`
	BlockNumber string   `json:"blockNumber"`
	BlockHash   string   `json:"blockHash"`
	TxHash      string   `json:"transactionHash"`
	LogIndex    string   `json:"logIndex"`
	Removed     bool     `json:"removed"`
}

type mockEVMRPC struct {
	mu          sync.Mutex
	latestBlock uint64
	logs        []mockEVMLog
	receipts    map[string]map[string]any // txHash -> receipt (nil = reorged/missing)
	srv         *httptest.Server
}

func newMockEVMRPC() *mockEVMRPC {
	m := &mockEVMRPC{
		latestBlock: 1000,
		receipts:    make(map[string]map[string]any),
	}
	m.srv = httptest.NewServer(http.HandlerFunc(m.handle))
	return m
}

func (m *mockEVMRPC) Close() { m.srv.Close() }

func (m *mockEVMRPC) SetLatestBlock(b uint64) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.latestBlock = b
}

func (m *mockEVMRPC) AddUSDCTransfer(txHash string, blockNum uint64, amountUSDC string) {
	m.mu.Lock()
	defer m.mu.Unlock()

	amtDec := decimal.RequireFromString(amountUSDC)
	rawInt := amtDec.Shift(6).BigInt()
	dataHex := fmt.Sprintf("0x%064x", rawInt)
	blkHex := fmt.Sprintf("0x%x", blockNum)
	blkHash := fmt.Sprintf("0x%064x", blockNum+0xabc000)

	padAddr := func(addr string) string {
		clean := strings.TrimPrefix(strings.ToLower(addr), "0x")
		return "0x" + strings.Repeat("0", 64-len(clean)) + clean
	}

	m.logs = append(m.logs, mockEVMLog{
		Address:     strings.ToLower(gateBaseUSDCContract),
		Topics:      []string{gateTransferTopic, padAddr(gatePayerAddress), padAddr(gateWalletAddress)},
		Data:        dataHex,
		BlockNumber: blkHex,
		BlockHash:   blkHash,
		TxHash:      txHash,
		LogIndex:    "0x0",
	})
	m.receipts[strings.ToLower(txHash)] = map[string]any{
		"transactionHash": txHash,
		"blockNumber":     blkHex,
		"blockHash":       blkHash,
		"status":          "0x1",
	}
}

func (m *mockEVMRPC) ReorgTx(txHash string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.receipts, strings.ToLower(txHash))
}

func (m *mockEVMRPC) handle(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID     any               `json:"id"`
		Method string            `json:"method"`
		Params []json.RawMessage `json:"params"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad json", http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")

	m.mu.Lock()
	defer m.mu.Unlock()

	writeRes := func(res any) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"jsonrpc": "2.0",
			"id":      req.ID,
			"result":  res,
		})
	}

	switch req.Method {
	case "eth_chainId":
		writeRes("0x2105") // Base mainnet 8453
	case "eth_blockNumber":
		writeRes(fmt.Sprintf("0x%x", m.latestBlock))
	case "eth_getLogs":
		var filter struct {
			FromBlock string `json:"fromBlock"`
			ToBlock   string `json:"toBlock"`
		}
		if len(req.Params) > 0 {
			_ = json.Unmarshal(req.Params[0], &filter)
		}
		fromBlk, _ := strconv.ParseUint(strings.TrimPrefix(filter.FromBlock, "0x"), 16, 64)
		toBlk, _ := strconv.ParseUint(strings.TrimPrefix(filter.ToBlock, "0x"), 16, 64)
		matched := make([]mockEVMLog, 0)
		for _, lg := range m.logs {
			bn, _ := strconv.ParseUint(strings.TrimPrefix(lg.BlockNumber, "0x"), 16, 64)
			if bn >= fromBlk && bn <= toBlk {
				matched = append(matched, lg)
			}
		}
		writeRes(matched)
	case "eth_getTransactionReceipt":
		var txHash string
		if len(req.Params) > 0 {
			_ = json.Unmarshal(req.Params[0], &txHash)
		}
		rcpt, ok := m.receipts[strings.ToLower(txHash)]
		if !ok {
			writeRes(nil)
			return
		}
		writeRes(rcpt)
	default:
		writeRes(nil)
	}
}

func getFreePort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen free port: %v", err)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	_ = ln.Close()
	return port
}

type syncBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *syncBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

func (b *syncBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

func waitHealthy(t *testing.T, baseURL string, timeout time.Duration, logs *syncBuffer) {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		resp, err := http.Get(baseURL + "/readyz")
		if err == nil {
			resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				return
			}
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatalf("server at %s did not become ready within %v\n--- server logs ---\n%s", baseURL, timeout, logs.String())
}

func waitForOrderStatus(t *testing.T, getOrder func() map[string]any, want string, timeout time.Duration) map[string]any {
	t.Helper()
	deadline := time.Now().Add(timeout)
	var last map[string]any
	for time.Now().Before(deadline) {
		last = getOrder()
		if s, _ := last["status"].(string); s == want {
			return last
		}
		time.Sleep(150 * time.Millisecond)
	}
	t.Fatalf("order did not reach status %q within %v; last=%v", want, timeout, last)
	return nil
}

// TestReleaseGateE2E compiles and launches the real usdhook server binary as a black box,
// exercising all critical money, security, scanner, settlement, EasyPay, metrics, and restart flows.
func TestReleaseGateE2E(t *testing.T) {
	if testing.Short() {
		t.Skip("skipping black-box release gate in -short mode")
	}

	tmpDir := t.TempDir()
	binName := "usdhook-gate"
	if runtime.GOOS == "windows" {
		binName += ".exe"
	}
	binPath := filepath.Join(tmpDir, binName)

	// 1. Compile the real server binary
	buildCmd := exec.Command("go", "build", "-o", binPath, ".")
	if out, err := buildCmd.CombinedOutput(); err != nil {
		t.Fatalf("build server binary failed: %v\n%s", err, string(out))
	}

	mockRPC := newMockEVMRPC()
	defer mockRPC.Close()

	dbPath := filepath.Join(tmpDir, "release_gate.db")
	masterKeyHex := hex.EncodeToString(bytes.Repeat([]byte{0x7a}, 32))
	metricsToken := "release-gate-metrics-secret"

	startServer := func() (*exec.Cmd, string, *syncBuffer) {
		port := getFreePort(t)
		addr := fmt.Sprintf("127.0.0.1:%d", port)
		baseURL := "http://" + addr

		logs := &syncBuffer{}
		cmd := exec.Command(binPath, "serve")
		cmd.Env = append(os.Environ(),
			"HTTP_ADDR="+addr,
			"APP_BASE_URL="+baseURL,
			"APP_MASTER_KEY="+masterKeyHex,
			"DB_DRIVER=sqlite",
			"DB_DSN="+dbPath,
			"DEMO_MODE=false",
			"SESSION_COOKIE_SECURE=false",
			"WEBHOOK_ALLOW_HTTP=false",
			"ALLOW_PRIVATE_RPC=true",
			"METRICS_TOKEN="+metricsToken,
			"RATE_FIXED_OVERRIDES=USD=1,CNY=7.20",
			"SCANNER_INTERVAL_SECONDS=1",
			"SCANNER_IDLE_INTERVAL_SECONDS=1",
			"BASE_RPC_URLS="+mockRPC.srv.URL,
		)
		cmd.Stdout = logs
		cmd.Stderr = logs
		if err := cmd.Start(); err != nil {
			t.Fatalf("start binary: %v", err)
		}
		waitHealthy(t, baseURL, 15*time.Second, logs)
		return cmd, baseURL, logs
	}

	stopServer := func(cmd *exec.Cmd) {
		if cmd == nil || cmd.Process == nil {
			return
		}
		_ = cmd.Process.Kill()
		_, _ = cmd.Process.Wait()
	}

	cmd1, baseURL, logs1 := startServer()
	defer func() {
		stopServer(cmd1)
		if t.Failed() {
			t.Logf("--- server instance 1 logs ---\n%s", logs1.String())
		}
	}()

	httpClient := &http.Client{
		Timeout: 10 * time.Second,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}

	// 2. Security & Observability baseline checks
	resp, err := httpClient.Get(baseURL + "/metrics")
	if err != nil {
		t.Fatalf("GET /metrics: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusUnauthorized && resp.StatusCode != http.StatusForbidden {
		t.Fatalf("expected /metrics without token to be rejected, got %d", resp.StatusCode)
	}

	reqMetrics, _ := http.NewRequest(http.MethodGet, baseURL+"/metrics", nil)
	reqMetrics.Header.Set("Authorization", "Bearer "+metricsToken)
	resp, err = httpClient.Do(reqMetrics)
	if err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 /metrics with token, got %v %v", resp, err)
	}
	resp.Body.Close()

	resp, err = httpClient.Get(baseURL + "/admin/api/projects")
	if err != nil || resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 unauthenticated /admin/api/projects, got %v %v", resp, err)
	}
	resp.Body.Close()

	// 3. Admin bootstrap, login, CSRF enforcement, project & Base USDC wallet setup
	doJSON := func(method, urlStr string, body any, headers map[string]string, cookies []*http.Cookie, wantStatus int) ([]byte, []*http.Cookie) {
		t.Helper()
		var rdr io.Reader
		if body != nil {
			raw, _ := json.Marshal(body)
			rdr = bytes.NewReader(raw)
		}
		req, err := http.NewRequest(method, urlStr, rdr)
		if err != nil {
			t.Fatalf("new request: %v", err)
		}
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		for k, v := range headers {
			req.Header.Set(k, v)
		}
		for _, c := range cookies {
			req.AddCookie(c)
		}
		r, err := httpClient.Do(req)
		if err != nil {
			t.Fatalf("%s %s failed: %v", method, urlStr, err)
		}
		defer r.Body.Close()
		b, _ := io.ReadAll(r.Body)
		if r.StatusCode != wantStatus {
			t.Fatalf("%s %s: expected %d, got %d body=%s", method, urlStr, wantStatus, r.StatusCode, string(b))
		}
		return b, r.Cookies()
	}

	doJSON(http.MethodPost, baseURL+"/admin/api/setup", map[string]any{
		"username": "gateadmin",
		"password": "GateStrongPassword!2026",
	}, nil, nil, http.StatusCreated)

	loginBody, adminCookies := doJSON(http.MethodPost, baseURL+"/admin/api/login", map[string]any{
		"username": "gateadmin",
		"password": "GateStrongPassword!2026",
	}, nil, nil, http.StatusOK)
	var loginRes struct {
		CSRFToken string `json:"csrf_token"`
	}
	_ = json.Unmarshal(loginBody, &loginRes)
	csrfHeader := map[string]string{"X-CSRF-Token": loginRes.CSRFToken}

	// CSRF must block missing token
	doJSON(http.MethodPost, baseURL+"/admin/api/projects", map[string]any{"name": "NoCSRF"}, nil, adminCookies, http.StatusForbidden)

	projBody, _ := doJSON(http.MethodPost, baseURL+"/admin/api/projects", map[string]any{
		"name":            "Release Gate Shop",
		"webhook_url":     "https://merchant.example.com/webhook",
		"easypay_enabled": true,
	}, csrfHeader, adminCookies, http.StatusCreated)
	var proj struct {
		ProjectID     string `json:"project_id"`
		APIKey        string `json:"api_key"`
		APISecret     string `json:"api_secret"`
		EasyPaySecret string `json:"easypay_secret"`
	}
	_ = json.Unmarshal(projBody, &proj)

	doJSON(http.MethodPost, baseURL+"/admin/api/projects/"+proj.ProjectID+"/wallets", map[string]any{
		"chain":   "base",
		"asset":   "USDC",
		"address": gateWalletAddress,
	}, csrfHeader, adminCookies, http.StatusCreated)

	// Helper for signed V1 API calls
	signedV1 := func(method, path string, payload any, idemKey string, wantStatus int) map[string]any {
		t.Helper()
		var raw []byte
		if payload != nil {
			raw, _ = json.Marshal(payload)
		}
		ts := strconv.FormatInt(time.Now().Unix(), 10)
		reqPath := "/v1" + path
		sig := security.SignHMACSHA256([]byte(proj.APISecret), []byte(ts+"."+method+"."+reqPath+"."+string(raw)))
		req, _ := http.NewRequest(method, baseURL+reqPath, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-API-Key", proj.APIKey)
		req.Header.Set("X-Timestamp", ts)
		req.Header.Set("X-Signature", sig)
		if idemKey != "" {
			req.Header.Set("Idempotency-Key", idemKey)
		}
		r, err := httpClient.Do(req)
		if err != nil {
			t.Fatalf("v1 %s %s: %v", method, path, err)
		}
		defer r.Body.Close()
		b, _ := io.ReadAll(r.Body)
		if r.StatusCode != wantStatus {
			t.Fatalf("v1 %s %s: expected %d, got %d body=%s", method, path, wantStatus, r.StatusCode, string(b))
		}
		var out map[string]any
		_ = json.Unmarshal(b, &out)
		return out
	}

	// 4. V1 create order + idempotency + checkout endpoint
	ordPaid := signedV1(http.MethodPost, "/orders", map[string]any{
		"merchant_order_id": "GATE-PAID-1",
		"fiat_currency":     "USD",
		"fiat_amount":       "10.00",
		"chain":             "base",
		"asset":             "USDC",
	}, "idem-gate-paid-1", http.StatusCreated)
	ordPaidDup := signedV1(http.MethodPost, "/orders", map[string]any{
		"merchant_order_id": "GATE-PAID-1",
		"fiat_currency":     "USD",
		"fiat_amount":       "10.00",
		"chain":             "base",
		"asset":             "USDC",
	}, "idem-gate-paid-1", http.StatusCreated)
	if ordPaid["order_id"] != ordPaidDup["order_id"] {
		t.Fatalf("idempotency failed: %v vs %v", ordPaid["order_id"], ordPaidDup["order_id"])
	}
	ordPaidID := ordPaid["order_id"].(string)
	ordPaidAmt := ordPaid["expected_amount"].(string)
	checkoutTok := ordPaid["checkout_token"].(string)

	// Checkout API must expose exact fingerprint amount
	chkResp, err := httpClient.Get(baseURL + "/v1/checkout/" + checkoutTok + "/state")
	if err != nil || chkResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 checkout api, got %v %v", chkResp, err)
	}
	var chkData map[string]any
	_ = json.NewDecoder(chkResp.Body).Decode(&chkData)
	chkResp.Body.Close()
	if chkData["expected_amount"] != ordPaidAmt {
		t.Fatalf("checkout expected_amount mismatch: %v vs %v", chkData["expected_amount"], ordPaidAmt)
	}

	// 5. Underpaid order must NEVER emit order.paid webhook
	ordUnder := signedV1(http.MethodPost, "/orders", map[string]any{
		"merchant_order_id": "GATE-UNDER-1",
		"fiat_currency":     "USD",
		"fiat_amount":       "20.00",
		"chain":             "base",
		"asset":             "USDC",
	}, "idem-gate-under-1", http.StatusCreated)
	ordUnderID := ordUnder["order_id"].(string)
	ordUnderAmt := decimal.RequireFromString(ordUnder["expected_amount"].(string))
	underpaidAmt := ordUnderAmt.Sub(decimal.RequireFromString("0.01")).String()

	// 6. Reorg order must roll back and NEVER become paid
	ordReorg := signedV1(http.MethodPost, "/orders", map[string]any{
		"merchant_order_id": "GATE-REORG-1",
		"fiat_currency":     "USD",
		"fiat_amount":       "30.00",
		"chain":             "base",
		"asset":             "USDC",
	}, "idem-gate-reorg-1", http.StatusCreated)
	ordReorgID := ordReorg["order_id"].(string)
	ordReorgAmt := ordReorg["expected_amount"].(string)

	// Feed all 3 transfers at block 1002 (confirmations=1 < 20 required for Base)
	txPaid := "0x" + strings.Repeat("a", 64)
	txUnder := "0x" + strings.Repeat("b", 64)
	txReorg := "0x" + strings.Repeat("c", 64)
	mockRPC.AddUSDCTransfer(txPaid, 1002, ordPaidAmt)
	mockRPC.AddUSDCTransfer(txUnder, 1002, underpaidAmt)
	mockRPC.AddUSDCTransfer(txReorg, 1002, ordReorgAmt)
	mockRPC.SetLatestBlock(1002)

	// Wait until ordPaid and ordReorg enter confirming, and ordUnder is NOT paid
	waitForOrderStatus(t, func() map[string]any {
		return signedV1(http.MethodGet, "/orders/"+ordPaidID, nil, "", http.StatusOK)
	}, "confirming", 10*time.Second)
	waitForOrderStatus(t, func() map[string]any {
		return signedV1(http.MethodGet, "/orders/"+ordReorgID, nil, "", http.StatusOK)
	}, "confirming", 10*time.Second)

	// Simulate Reorg on ordReorg + advance confirmations past Base required (20) for ordPaid & ordUnder
	mockRPC.ReorgTx(txReorg)
	mockRPC.SetLatestBlock(1030)

	waitForOrderStatus(t, func() map[string]any {
		return signedV1(http.MethodGet, "/orders/"+ordPaidID, nil, "", http.StatusOK)
	}, "paid", 10*time.Second)

	// Verify ordReorg rolled back out of confirming (back to pending) and is NOT paid
	waitForOrderStatus(t, func() map[string]any {
		return signedV1(http.MethodGet, "/orders/"+ordReorgID, nil, "", http.StatusOK)
	}, "pending", 10*time.Second)

	// Verify ordUnder is NOT paid (stays pending or underpaid; never paid)
	underState := signedV1(http.MethodGet, "/orders/"+ordUnderID, nil, "", http.StatusOK)
	if underState["status"] == "paid" || underState["status"] == "overpaid" {
		t.Fatalf("CRITICAL: underpaid order became %v!", underState["status"])
	}

	// 7. EasyPay HTTP gate: reject bad sig, reject SSRF, accept valid /mapi.php & /submit.php
	badEP := url.Values{
		"pid": {proj.APIKey}, "out_trade_no": {"EP-BAD"}, "money": {"10.00"}, "sign_type": {"MD5"}, "sign": {"00000000000000000000000000000000"},
	}
	rBad, _ := httpClient.PostForm(baseURL+"/easypay/mapi.php", badEP)
	rBad.Body.Close()
	if rBad.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 for bad EasyPay sign, got %d", rBad.StatusCode)
	}

	ssrfEP := url.Values{
		"pid": {proj.APIKey}, "out_trade_no": {"EP-SSRF"}, "money": {"10.00"}, "currency": {"USD"},
		"notify_url": {"http://127.0.0.1/steal"}, "sign_type": {"MD5"},
	}
	ssrfEP.Set("sign", security.ComputeEasyPayMD5(ssrfEP, proj.EasyPaySecret))
	rSSRF, _ := httpClient.PostForm(baseURL+"/easypay/mapi.php", ssrfEP)
	rSSRF.Body.Close()
	if rSSRF.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for SSRF EasyPay notify_url, got %d", rSSRF.StatusCode)
	}

	goodEP := url.Values{
		"pid": {proj.APIKey}, "out_trade_no": {"EP-OK-1"}, "money": {"15.00"}, "currency": {"USD"},
		"type": {"usdc_base"}, "notify_url": {"https://merchant.example.com/ep-notify"}, "sign_type": {"MD5"},
	}
	goodEP.Set("sign", security.ComputeEasyPayMD5(goodEP, proj.EasyPaySecret))
	rGood, err := httpClient.PostForm(baseURL+"/easypay/mapi.php", goodEP)
	if err != nil || rGood.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 valid EasyPay /mapi.php, got %v %v", rGood, err)
	}
	rGood.Body.Close()

	// 8. Verify /metrics exposes RPC health & settlement metrics
	reqM2, _ := http.NewRequest(http.MethodGet, baseURL+"/metrics", nil)
	reqM2.Header.Set("Authorization", "Bearer "+metricsToken)
	rM2, err := httpClient.Do(reqM2)
	if err != nil {
		t.Fatalf("GET /metrics: %v", err)
	}
	mBytes, _ := io.ReadAll(rM2.Body)
	rM2.Body.Close()
	mText := string(mBytes)
	for _, want := range []string{
		`usdhook_rpc_healthy_endpoints{chain="base"} 1`,
		`usdhook_rpc_requests_total{chain="base",outcome="ok"}`,
		`usdhook_orders_settled_total{chain="base",status="paid"}`,
		`usdhook_settlement_events_total{chain="base",result="reorg"}`,
	} {
		if !strings.Contains(mText, want) {
			t.Fatalf("expected metric %q in /metrics output:\n%s", want, mText)
		}
	}

	// 9. Verify SQLite webhook outbox invariants directly:
	//    - ordPaid has EXACTLY ONE order.paid webhook
	//    - ordUnder and ordReorg have ZERO order.paid webhooks
	stopServer(cmd1)
	cmd1 = nil

	ctx := context.Background()
	st, err := sqlite.Open(ctx, dbPath)
	if err != nil {
		t.Fatalf("open sqlite for invariant check: %v", err)
	}
	countPaidWebhooks := func(orderID string) int {
		var n int
		if err := st.ReadDB().QueryRowContext(ctx,
			`SELECT COUNT(*) FROM webhook_deliveries WHERE order_id = ? AND event_type IN ('order.paid','order.overpaid')`,
			orderID,
		).Scan(&n); err != nil {
			t.Fatalf("query webhook count for %s: %v", orderID, err)
		}
		return n
	}
	if n := countPaidWebhooks(ordPaidID); n != 1 {
		t.Fatalf("expected exactly 1 order.paid webhook for %s, got %d", ordPaidID, n)
	}
	if n := countPaidWebhooks(ordUnderID); n != 0 {
		t.Fatalf("CRITICAL: expected 0 order.paid webhooks for underpaid order %s, got %d", ordUnderID, n)
	}
	if n := countPaidWebhooks(ordReorgID); n != 0 {
		t.Fatalf("CRITICAL: expected 0 order.paid webhooks for reorged order %s, got %d", ordReorgID, n)
	}
	_ = st.Close()

	// 10. Cold restart against the SAME SQLite DB -> state & encrypted keys persist intact
	cmd2, baseURL2, logs2 := startServer()
	defer func() {
		stopServer(cmd2)
		if t.Failed() {
			t.Logf("--- server instance 2 logs ---\n%s", logs2.String())
		}
	}()

	// Re-point signedV1 calls to restarted instance
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	reqPathAfter := "/v1/orders/" + ordPaidID
	sig := security.SignHMACSHA256([]byte(proj.APISecret), []byte(ts+".GET."+reqPathAfter+"."))
	reqAfter, _ := http.NewRequest(http.MethodGet, baseURL2+reqPathAfter, nil)
	reqAfter.Header.Set("X-API-Key", proj.APIKey)
	reqAfter.Header.Set("X-Timestamp", ts)
	reqAfter.Header.Set("X-Signature", sig)
	rAfter, err := httpClient.Do(reqAfter)
	if err != nil || rAfter.StatusCode != http.StatusOK {
		t.Fatalf("post-restart GET order failed: %v %v", rAfter, err)
	}
	var afterOrd map[string]any
	_ = json.NewDecoder(rAfter.Body).Decode(&afterOrd)
	rAfter.Body.Close()
	if afterOrd["status"] != "paid" {
		t.Fatalf("expected persisted order status=paid after restart, got %v", afterOrd["status"])
	}
}
