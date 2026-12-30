package tron

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/usdhook/usdhook-workspace/pkg/chain"
	"github.com/usdhook/usdhook-workspace/pkg/domain"
)

func TestIsJSONRPCEndpoint(t *testing.T) {
	jsonRPCURLs := []string{
		"https://api.trongrid.io/jsonrpc",
		"https://api.trongrid.io/jsonrpc/",
		"https://tron-evm-rpc.publicnode.com",
		"https://tron.rpc.sentio.xyz",
		"https://tron.api.pocket.network",
		"https://tron.drpc.org",
		"https://rpc.ankr.com/tron_jsonrpc",
		"http://127.0.0.1:8545/jsonrpc",
	}
	for _, u := range jsonRPCURLs {
		if !IsJSONRPCEndpoint(u) {
			t.Errorf("expected IsJSONRPCEndpoint(%q) == true", u)
		}
	}

	legacyURLs := []string{
		"https://api.trongrid.io",
		"https://api.shasta.trongrid.io",
		"http://127.0.0.1:8090",
		"https://tron-node.example.com",
	}
	for _, u := range legacyURLs {
		if IsJSONRPCEndpoint(u) {
			t.Errorf("expected IsJSONRPCEndpoint(%q) == false", u)
		}
	}

	if allJSONRPCEndpoints([]string{"https://tron-evm-rpc.publicnode.com", "https://api.trongrid.io"}) {
		t.Errorf("expected mixed JSON-RPC and legacy URLs to return false")
	}
	if !HasMixedProtocolEndpoints([]string{"https://tron-evm-rpc.publicnode.com", "https://api.trongrid.io"}) {
		t.Errorf("expected mixed JSON-RPC and legacy URLs to be detected")
	}
	if _, err := NewScanner([]string{"https://tron-evm-rpc.publicnode.com", "https://api.trongrid.io"}, ""); err == nil {
		t.Errorf("expected NewScanner to reject mixed JSON-RPC and legacy REST URLs")
	}
	if !allJSONRPCEndpoints([]string{"https://tron-evm-rpc.publicnode.com", "https://tron.rpc.sentio.xyz", "https://api.trongrid.io/jsonrpc"}) {
		t.Errorf("expected all-JSON-RPC list to return true")
	}
}

func TestTronAddressTopicRoundTrip(t *testing.T) {
	usdtHex, err := tronBase58ToHex20("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t")
	if err != nil {
		t.Fatalf("tronBase58ToHex20 USDT: %v", err)
	}
	if usdtHex != "0xa614f803b6fd780986a42c78ec9c7f77e6ded13c" {
		t.Fatalf("unexpected USDT hex: %s", usdtHex)
	}

	addr := "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7"
	padded, err := padTronAddressTopic(addr)
	if err != nil {
		t.Fatalf("padTronAddressTopic: %v", err)
	}
	if !strings.HasPrefix(padded, "0x000000000000000000000000") || len(padded) != 66 {
		t.Fatalf("unexpected padded topic: %s", padded)
	}
	unpadded, err := unpadTronAddressTopic(padded)
	if err != nil {
		t.Fatalf("unpadTronAddressTopic: %v", err)
	}
	if unpadded != addr {
		t.Fatalf("round-trip mismatch: got %s, want %s", unpadded, addr)
	}

	// Invalid Tron address must be strictly rejected (never collapse to 0x000...000).
	if _, err := padTronAddressTopic("0x1234567890123456789012345678901234567890"); err == nil {
		t.Fatalf("expected invalid Tron address to be rejected")
	}
	if _, err := padTronAddressTopic("TInvalidChecksumAddress11111111111"); err == nil {
		t.Fatalf("expected bad-checksum Tron address to be rejected")
	}
}

func TestTronJSONRPC_BatchScanAndTxStatus(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_RPC", "true")

	fromAddr := "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7"
	fromTopic, err := padTronAddressTopic(fromAddr)
	if err != nil {
		t.Fatalf("pad from: %v", err)
	}

	// Build 150 distinct valid Tron Base58Check watch addresses -> must split into 2 batches (100 + 50).
	watch := make([]string, 150)
	for i := 0; i < 150; i++ {
		var payload [20]byte
		payload[0] = 0x11
		payload[18] = byte(i >> 8)
		payload[19] = byte(i & 0xff)
		watch[i] = chain.Base58CheckEncode(payload[:], 0x41)
	}
	targetAddr := watch[120] // lives in batch #2
	targetTopic, err := padTronAddressTopic(targetAddr)
	if err != nil {
		t.Fatalf("pad target: %v", err)
	}

	var getLogsCalls atomic.Int32
	var seenAPIKey atomic.Bool
	txHashHex := "0x635b3f315f97c0bf2dcc58a5fcc47c0d54c1c295d48182f436537794a69db4f8"
	txHashNoPrefix := "635b3f315f97c0bf2dcc58a5fcc47c0d54c1c295d48182f436537794a69db4f8"
	revertedHash := "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	missingHash := "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	blkHashHex := "0x000000000551d7dd1234567890abcdef1234567890abcdef1234567890abcdef"
	blkHashNoPrefix := "000000000551d7dd1234567890abcdef1234567890abcdef1234567890abcdef"

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("TRON-PRO-API-KEY") == "test-tron-key" {
			seenAPIKey.Store(true)
		}
		var req struct {
			Method string            `json:"method"`
			Params []json.RawMessage `json:"params"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch req.Method {
		case "eth_chainId":
			_ = json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": 1, "result": "0x2b6653dc"})
		case "eth_blockNumber":
			_ = json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": 1, "result": "0x551d7dd"}) // 89249757
		case "eth_getLogs":
			callNum := getLogsCalls.Add(1)
			var filter struct {
				FromBlock string   `json:"fromBlock"`
				ToBlock   string   `json:"toBlock"`
				Address   []string `json:"address"`
				Topics    []any    `json:"topics"`
			}
			_ = json.Unmarshal(req.Params[0], &filter)
			if len(filter.Address) != 1 || filter.Address[0] != "0xa614f803b6fd780986a42c78ec9c7f77e6ded13c" {
				t.Errorf("unexpected USDT contract address filter: %v", filter.Address)
			}
			if callNum == 1 {
				// First batch of 100: return empty logs
				_ = json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": 1, "result": []any{}})
				return
			}
			// Second batch of 50: return 1 valid Transfer + 1 removed log + 1 4-topic ERC-721 spoof
			_ = json.NewEncoder(w).Encode(map[string]any{
				"jsonrpc": "2.0",
				"id":      1,
				"result": []map[string]any{
					{
						"address":         "0xa614f803b6fd780986a42c78ec9c7f77e6ded13c",
						"topics":          []string{trc20TransferTopic0, fromTopic, targetTopic},
						"data":            fmt.Sprintf("0x%064x", 10050000), // 10.05 USDT (6 decimals)
						"blockNumber":     "0x551d7dd",
						"blockHash":       blkHashHex,
						"transactionHash": txHashHex,
						"logIndex":        "0x2",
						"removed":         false,
					},
					{
						"address":         "0xa614f803b6fd780986a42c78ec9c7f77e6ded13c",
						"topics":          []string{trc20TransferTopic0, fromTopic, targetTopic},
						"data":            fmt.Sprintf("0x%064x", 99999999),
						"blockNumber":     "0x551d7dd",
						"blockHash":       blkHashHex,
						"transactionHash": txHashHex,
						"logIndex":        "0x3",
						"removed":         true,
					},
					{
						"address":         "0xa614f803b6fd780986a42c78ec9c7f77e6ded13c",
						"topics":          []string{trc20TransferTopic0, fromTopic, targetTopic, "0x0000000000000000000000000000000000000000000000000000000000000001"},
						"data":            fmt.Sprintf("0x%064x", 10050000),
						"blockNumber":     "0x551d7dd",
						"blockHash":       blkHashHex,
						"transactionHash": txHashHex,
						"logIndex":        "0x4",
						"removed":         false,
					},
				},
			})
		case "eth_getTransactionReceipt":
			var hash string
			_ = json.Unmarshal(req.Params[0], &hash)
			switch strings.ToLower(hash) {
			case txHashHex:
				_ = json.NewEncoder(w).Encode(map[string]any{
					"jsonrpc": "2.0", "id": 1,
					"result": map[string]any{"blockNumber": "0x551d7dd", "blockHash": blkHashHex, "status": "0x1"},
				})
			case revertedHash:
				_ = json.NewEncoder(w).Encode(map[string]any{
					"jsonrpc": "2.0", "id": 1,
					"result": map[string]any{"blockNumber": "0x551d7dd", "blockHash": blkHashHex, "status": "0x0"},
				})
			case missingHash:
				_ = json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": 1, "result": nil})
			}
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	sc, err := NewScanner([]string{srv.URL + "/jsonrpc"}, "test-tron-key")
	if err != nil {
		t.Fatalf("NewScanner: %v", err)
	}
	if !sc.IsJSONRPCMode() {
		t.Fatalf("expected scanner to auto-detect JSON-RPC mode for /jsonrpc URL")
	}

	latest, err := sc.GetLatestBlock(context.Background())
	if err != nil {
		t.Fatalf("GetLatestBlock: %v", err)
	}
	if latest != 89249757 {
		t.Fatalf("expected latest 89249757, got %d", latest)
	}

	evs, err := sc.ScanBlockRange(context.Background(), 89249710, 89249757, watch)
	if err != nil {
		t.Fatalf("ScanBlockRange: %v", err)
	}
	if got := getLogsCalls.Load(); got != 2 {
		t.Fatalf("expected 2 batched eth_getLogs calls for 150 addresses (100+50), got %d", got)
	}
	if len(evs) != 1 {
		t.Fatalf("expected 1 valid TRC-20 Transfer event, got %d: %+v", len(evs), evs)
	}
	ev := evs[0]
	if ev.Chain != "tron" || ev.Asset != "USDT" || ev.Decimals != 6 {
		t.Fatalf("unexpected chain/asset metadata: %+v", ev)
	}
	if ev.TxHash != txHashNoPrefix || ev.BlockHash != blkHashNoPrefix {
		t.Fatalf("expected 0x-stripped canonical Tron hashes, got tx=%q blk=%q", ev.TxHash, ev.BlockHash)
	}
	if ev.FromAddress != fromAddr || ev.ToAddress != targetAddr {
		t.Fatalf("expected Base58Check addresses from=%s to=%s, got from=%s to=%s", fromAddr, targetAddr, ev.FromAddress, ev.ToAddress)
	}
	if ev.AmountRaw != "10050000" || ev.LogIndex != 2 || ev.BlockNumber != 89249757 {
		t.Fatalf("unexpected transfer values: %+v", ev)
	}
	if !seenAPIKey.Load() {
		t.Fatalf("expected TRON-PRO-API-KEY header to be forwarded in JSON-RPC mode")
	}

	// GetTxStatus: success (accepts unprefixed hash and adds 0x for JSON-RPC)
	blk, bhash, reverted, err := sc.GetTxStatus(context.Background(), txHashNoPrefix)
	if err != nil || blk != 89249757 || bhash != blkHashNoPrefix || reverted {
		t.Fatalf("expected successful tx status, got blk=%d hash=%q reverted=%v err=%v", blk, bhash, reverted, err)
	}
	// GetTxStatus: reverted (OUT_OF_ENERGY / status=0x0)
	_, _, reverted, err = sc.GetTxStatus(context.Background(), revertedHash)
	if err != nil || !reverted {
		t.Fatalf("expected reverted=true for status=0x0, got reverted=%v err=%v", reverted, err)
	}
	// GetTxStatus: missing receipt -> domain.ErrNotFound
	_, _, _, err = sc.GetTxStatus(context.Background(), missingHash)
	if !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("expected domain.ErrNotFound for null receipt, got %v", err)
	}
}

func TestTronJSONRPC_ChainIDMismatchRejected(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_RPC", "true")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		// Accidentally return Ethereum Mainnet chainId (0x1) instead of Tron (0x2b6653dc)
		_ = json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": 1, "result": "0x1"})
	}))
	defer srv.Close()

	sc, err := NewScanner([]string{srv.URL + "/jsonrpc"}, "")
	if err != nil {
		t.Fatalf("NewScanner: %v", err)
	}
	if _, err := sc.GetLatestBlock(context.Background()); err == nil || !strings.Contains(err.Error(), "chainId mismatch") {
		t.Fatalf("expected chainId mismatch error, got %v", err)
	}
}
