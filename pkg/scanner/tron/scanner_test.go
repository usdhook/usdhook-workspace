package tron

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func TestTronScanner_CachesTxStatusAndSendsMinTimestamp(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_RPC", "true")
	var txInfoCalls atomic.Int32
	var seenMinTS atomic.Bool

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/accounts/TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7/transactions/trc20":
			if r.URL.Query().Get("min_timestamp") != "" {
				seenMinTS.Store(true)
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"data": []map[string]any{
					{
						"transaction_id":  "tx_tron_001",
						"block_timestamp": time.Now().UTC().UnixMilli(),
						"from":            "TFromAddress1111111111111111111111",
						"to":              "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7",
						"value":           "10050000",
					},
				},
			})
		case "/wallet/gettransactioninfobyid":
			txInfoCalls.Add(1)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"id":          "tx_tron_001",
				"blockNumber": 1005,
				"receipt":     map[string]string{"result": "SUCCESS"},
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	sc, err := NewScanner([]string{srv.URL}, "")
	if err != nil {
		t.Fatalf("new scanner: %v", err)
	}

	watch := []string{"TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7"}
	ev1, err := sc.ScanBlockRange(context.Background(), 1000, 1010, watch)
	if err != nil {
		t.Fatalf("first scan failed: %v", err)
	}
	if len(ev1) != 1 || ev1[0].TxHash != "tx_tron_001" {
		t.Fatalf("expected 1 event, got %+v", ev1)
	}
	if !seenMinTS.Load() {
		t.Fatalf("expected min_timestamp query param on TronGrid request")
	}

	// Second scan on newer block range: cached tx must NOT trigger another GetTxStatus call
	ev2, err := sc.ScanBlockRange(context.Background(), 1011, 1020, watch)
	if err != nil {
		t.Fatalf("second scan failed: %v", err)
	}
	if len(ev2) != 0 {
		t.Fatalf("expected 0 events in newer block range, got %d", len(ev2))
	}
	if got := txInfoCalls.Load(); got != 1 {
		t.Fatalf("expected exactly 1 gettransactioninfobyid call (cached on 2nd scan), got %d", got)
	}
}

func TestTronScanner_PaginationAndBlockHash(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_RPC", "true")
	nowMS := time.Now().UTC().UnixMilli()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/accounts/TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7/transactions/trc20":
			fp := r.URL.Query().Get("fingerprint")
			if fp == "" {
				_ = json.NewEncoder(w).Encode(map[string]any{
					"data": []map[string]any{
						{
							"transaction_id":  "tx_page_1",
							"block_timestamp": nowMS,
							"from":            "TFrom1",
							"to":              "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7",
							"value":           "1000000",
						},
					},
					"meta": map[string]string{"fingerprint": "cursor_page_2"},
				})
			} else if fp == "cursor_page_2" {
				_ = json.NewEncoder(w).Encode(map[string]any{
					"data": []map[string]any{
						{
							"transaction_id":  "tx_page_2",
							"block_timestamp": nowMS,
							"from":            "TFrom2",
							"to":              "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7",
							"value":           "2000000",
						},
					},
					"meta": map[string]string{},
				})
			}
		case "/wallet/gettransactioninfobyid":
			var req map[string]string
			_ = json.NewDecoder(r.Body).Decode(&req)
			blk := uint64(2001)
			if req["value"] == "tx_page_2" {
				blk = 2002
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"id":          req["value"],
				"blockNumber": blk,
				"receipt":     map[string]string{"result": "SUCCESS"},
			})
		case "/wallet/getblockbynum":
			var req map[string]uint64
			_ = json.NewDecoder(r.Body).Decode(&req)
			blockID := "00000000000007d1aaaa"
			if req["num"] == 2002 {
				blockID = "00000000000007d2bbbb"
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"blockID": blockID})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	sc, err := NewScanner([]string{srv.URL}, "")
	if err != nil {
		t.Fatalf("new scanner: %v", err)
	}
	evs, err := sc.ScanBlockRange(context.Background(), 2000, 2010, []string{"TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7"})
	if err != nil {
		t.Fatalf("scan failed: %v", err)
	}
	if len(evs) != 2 {
		t.Fatalf("expected 2 paginated events, got %d", len(evs))
	}
	if evs[0].BlockHash != "00000000000007d1aaaa" || evs[1].BlockHash != "00000000000007d2bbbb" {
		t.Fatalf("expected block hashes populated for reorg detection, got %q and %q", evs[0].BlockHash, evs[1].BlockHash)
	}
}

func TestTronScanner_RejectsApprovalEvent(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_RPC", "true")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/accounts/TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7/transactions/trc20":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"success": true,
				"data": []map[string]any{
					{
						"transaction_id":  "tx_spoof_approval",
						"type":            "Approval",
						"block_timestamp": time.Now().UTC().UnixMilli(),
						"from":            "TAttacker111111111111111111111111",
						"to":              "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7",
						"value":           "10050000",
					},
					{
						"transaction_id":  "tx_real_transfer",
						"type":            "Transfer",
						"block_timestamp": time.Now().UTC().UnixMilli(),
						"from":            "TCustomer111111111111111111111111",
						"to":              "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7",
						"value":           "10050000",
					},
				},
			})
		case "/wallet/gettransactioninfobyid":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"id":          "tx_real_transfer",
				"blockNumber": 1005,
				"receipt":     map[string]string{"result": "SUCCESS"},
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	sc, err := NewScanner([]string{srv.URL}, "")
	if err != nil {
		t.Fatalf("new scanner: %v", err)
	}
	evs, err := sc.ScanBlockRange(context.Background(), 1000, 1010, []string{"TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7"})
	if err != nil {
		t.Fatalf("scan failed: %v", err)
	}
	if len(evs) != 1 || evs[0].TxHash != "tx_real_transfer" {
		t.Fatalf("expected Approval event to be rejected and only Transfer kept, got %+v", evs)
	}
}

func TestTronScanner_LightweightGetBlock_HappyPath(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_RPC", "true")
	var getBlockCalls atomic.Int32
	var legacyCalls atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/wallet/getblock":
			getBlockCalls.Add(1)
			var req map[string]any
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				t.Errorf("decode getblock body: %v", err)
			}
			detail, ok := req["detail"].(bool)
			if !ok || detail {
				t.Errorf("expected detail=false, got %#v", req["detail"])
			}
			if idOrNum, hasID := req["id_or_num"]; hasID {
				if idOrNum != "65001234" {
					t.Errorf("expected id_or_num=\"65001234\", got %#v", idOrNum)
				}
				_ = json.NewEncoder(w).Encode(map[string]any{
					"blockID": "0000000003dfe2b2abcdef",
				})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"blockID": "0000000003dfe2b2head",
				"block_header": map[string]any{
					"raw_data": map[string]any{
						"number": 65001234,
					},
				},
			})
		case "/wallet/getnowblock", "/wallet/getblockbynum":
			legacyCalls.Add(1)
			w.WriteHeader(http.StatusInternalServerError)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	sc, err := NewScanner([]string{srv.URL}, "")
	if err != nil {
		t.Fatalf("new scanner: %v", err)
	}

	latest, err := sc.GetLatestBlock(context.Background())
	if err != nil {
		t.Fatalf("GetLatestBlock failed: %v", err)
	}
	if latest != 65001234 {
		t.Fatalf("expected latest block 65001234, got %d", latest)
	}

	hash := sc.lookupBlockHash(context.Background(), 65001234)
	if hash != "0000000003dfe2b2abcdef" {
		t.Fatalf("expected blockID 0000000003dfe2b2abcdef, got %q", hash)
	}
	if got := getBlockCalls.Load(); got != 2 {
		t.Fatalf("expected 2 /wallet/getblock calls, got %d", got)
	}
	if got := legacyCalls.Load(); got != 0 {
		t.Fatalf("expected 0 legacy calls on happy path, got %d", got)
	}
}

func TestTronScanner_LightweightGetBlock_FallbackOnEmptyAndErrorWithoutCircuitTrip(t *testing.T) {
	t.Setenv("ALLOW_PRIVATE_RPC", "true")

	cases := []struct {
		name           string
		getBlockHandle func(w http.ResponseWriter)
	}{
		{
			name: "http_404",
			getBlockHandle: func(w http.ResponseWriter) {
				w.WriteHeader(http.StatusNotFound)
			},
		},
		{
			name: "http_405",
			getBlockHandle: func(w http.ResponseWriter) {
				w.WriteHeader(http.StatusMethodNotAllowed)
			},
		},
		{
			name: "empty_json_object",
			getBlockHandle: func(w http.ResponseWriter) {
				_, _ = w.Write([]byte(`{}`))
			},
		},
		{
			name: "zero_block_number_and_empty_blockid",
			getBlockHandle: func(w http.ResponseWriter) {
				_ = json.NewEncoder(w).Encode(map[string]any{
					"blockID":      "",
					"block_header": map[string]any{"raw_data": map[string]any{"number": 0}},
				})
			},
		},
		{
			name: "rpc_error_payload",
			getBlockHandle: func(w http.ResponseWriter) {
				_ = json.NewEncoder(w).Encode(map[string]any{
					"Error": "this api is not supported",
				})
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var primaryGetBlockCalls atomic.Int32
			var primaryLegacyNowCalls atomic.Int32
			var primaryLegacyNumCalls atomic.Int32
			var backupCalls atomic.Int32

			primary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				switch r.URL.Path {
				case "/wallet/getblock":
					primaryGetBlockCalls.Add(1)
					tc.getBlockHandle(w)
				case "/wallet/getnowblock":
					primaryLegacyNowCalls.Add(1)
					_ = json.NewEncoder(w).Encode(map[string]any{
						"block_header": map[string]any{
							"raw_data": map[string]any{"number": 70001000},
						},
					})
				case "/wallet/getblockbynum":
					primaryLegacyNumCalls.Add(1)
					_ = json.NewEncoder(w).Encode(map[string]any{
						"blockID": "00000000042c20f8legacy",
					})
				default:
					w.WriteHeader(http.StatusNotFound)
				}
			}))
			defer primary.Close()

			backup := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				backupCalls.Add(1)
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(map[string]any{
					"blockID": "backup_should_not_be_used",
					"block_header": map[string]any{
						"raw_data": map[string]any{"number": 99999999},
					},
				})
			}))
			defer backup.Close()

			sc, err := NewScanner([]string{primary.URL, backup.URL}, "")
			if err != nil {
				t.Fatalf("new scanner: %v", err)
			}

			// First call probes /wallet/getblock once, degrades cleanly, and falls back to primary /wallet/getnowblock.
			blk1, err := sc.GetLatestBlock(context.Background())
			if err != nil {
				t.Fatalf("first GetLatestBlock failed: %v", err)
			}
			if blk1 != 70001000 {
				t.Fatalf("expected block 70001000 from primary, got %d", blk1)
			}

			// Second GetLatestBlock & lookupBlockHash should stay pinned on primary AND skip /wallet/getblock during backoff.
			blk2, err := sc.GetLatestBlock(context.Background())
			if err != nil || blk2 != 70001000 {
				t.Fatalf("second GetLatestBlock failed: blk=%d err=%v", blk2, err)
			}
			hash := sc.lookupBlockHash(context.Background(), 70001000)
			if hash != "00000000042c20f8legacy" {
				t.Fatalf("expected legacy block hash, got %q", hash)
			}

			if got := backupCalls.Load(); got != 0 {
				t.Fatalf("healthy primary was falsely circuit-broken and failed over to backup (%d backup calls)", got)
			}
			if got := primaryGetBlockCalls.Load(); got != 1 {
				t.Fatalf("expected exactly 1 /wallet/getblock probe before backoff, got %d", got)
			}
			if got := primaryLegacyNowCalls.Load(); got != 2 {
				t.Fatalf("expected 2 /wallet/getnowblock calls on primary, got %d", got)
			}
			if got := primaryLegacyNumCalls.Load(); got != 1 {
				t.Fatalf("expected 1 /wallet/getblockbynum call on primary, got %d", got)
			}
			// Verify RPCPool still pins primary.
			picked, err := sc.rpc.Pool.Pick()
			if err != nil || picked != primary.URL {
				t.Fatalf("expected RPCPool to remain pinned on primary %s, got %s (err=%v)", primary.URL, picked, err)
			}
		})
	}
}
