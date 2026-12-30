package tron

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/usdhook/usdhook-workspace/pkg/chain"
	"github.com/usdhook/usdhook-workspace/pkg/domain"
	"github.com/usdhook/usdhook-workspace/pkg/scanner"
)

func init() {
	scanner.RegisterBuilder(string(chain.FamilyTron), func(cc *domain.ChainConfig, apiKey string) (domain.ChainScanner, error) {
		return NewScanner(cc.RPCURLs, apiKey)
	})
}

const (
	tronInitialLookback          = 30 * time.Minute
	tronOverlapWindow            = 60 * time.Second
	tronMaxPagesPerScan          = 20
	tronMaxGetBlockResponseBytes = 4 << 20
	tronGetBlockRetryBackoff     = 10 * time.Minute
)

type txBlockInfo struct {
	blockNumber uint64
	blockHash   string
}

type tronBlockResp struct {
	BlockID     string `json:"blockID"`
	Error       string `json:"Error"`
	BlockHeader struct {
		RawData struct {
			Number uint64 `json:"number"`
		} `json:"raw_data"`
	} `json:"block_header"`
}

type Scanner struct {
	rpc        *scanner.RPCClient
	tokens     []chain.TokenMeta
	txCache    *scanner.LRUCache[string, txBlockInfo]
	lastSeenTS *scanner.LRUCache[string, int64]

	useJSONRPC        bool
	contractsHex      map[string]chain.TokenMeta // lowercase 0x-prefixed 20-byte contract -> TokenMeta
	verifiedEndpoints sync.Map                   // endpoint URL -> struct{}

	getBlockMu               sync.Mutex
	getBlockUnsupportedUntil map[string]time.Time
	getBlockBackoff          time.Duration
}

func NewScanner(rpcURLs []string, apiKey string) (*Scanner, error) {
	if HasMixedProtocolEndpoints(rpcURLs) {
		return nil, fmt.Errorf("tron rpc_urls cannot mix JSON-RPC endpoints (e.g. /jsonrpc) with legacy REST endpoints")
	}
	meta, ok := chain.GetChain("tron")
	if !ok {
		return nil, fmt.Errorf("tron chain metadata missing")
	}
	var tokens []chain.TokenMeta
	contractsHex := make(map[string]chain.TokenMeta, len(meta.Tokens))
	for _, tm := range meta.Tokens {
		if tm.IsEnabled && tm.ContractAddress != "" {
			tokens = append(tokens, tm)
			if hexAddr, err := tronBase58ToHex20(tm.ContractAddress); err == nil {
				contractsHex[hexAddr] = tm
			}
		}
	}
	var headers map[string]string
	if k := strings.TrimSpace(apiKey); k != "" {
		headers = map[string]string{"TRON-PRO-API-KEY": k}
	}
	return &Scanner{
		rpc:                      scanner.NewRPCClient(rpcURLs, 12*time.Second, headers).WithChainID("tron"),
		tokens:                   tokens,
		txCache:                  scanner.NewLRUCache[string, txBlockInfo](5000),
		lastSeenTS:               scanner.NewLRUCache[string, int64](4096),
		useJSONRPC:               allJSONRPCEndpoints(rpcURLs),
		contractsHex:             contractsHex,
		getBlockUnsupportedUntil: make(map[string]time.Time),
		getBlockBackoff:          tronGetBlockRetryBackoff,
	}, nil
}

// IsJSONRPCMode reports whether this scanner uses batch eth_getLogs over Tron /jsonrpc.
func (s *Scanner) IsJSONRPCMode() bool { return s.useJSONRPC }

func (s *Scanner) ChainID() string { return "tron" }

func (s *Scanner) isGetBlockSupported(endpoint string) bool {
	s.getBlockMu.Lock()
	defer s.getBlockMu.Unlock()
	until, ok := s.getBlockUnsupportedUntil[endpoint]
	if !ok {
		return true
	}
	if time.Now().After(until) {
		delete(s.getBlockUnsupportedUntil, endpoint)
		return true
	}
	return false
}

func (s *Scanner) markGetBlockUnsupported(endpoint string) {
	if endpoint == "" {
		return
	}
	backoff := s.getBlockBackoff
	if backoff <= 0 {
		backoff = tronGetBlockRetryBackoff
	}
	s.getBlockMu.Lock()
	s.getBlockUnsupportedUntil[endpoint] = time.Now().Add(backoff)
	s.getBlockMu.Unlock()
}

type getBlockProbeStatus uint8

const (
	probeOK getBlockProbeStatus = iota
	probeSkipped
	probeUnsupported
	probeSoftFail
	probeTransportErr
)

// callLightweightGetBlock probes POST /wallet/getblock with detail=false directly on the
// currently pinned endpoint so legacy nodes that do not support /wallet/getblock (400/404/405/500/501
// or empty/error payloads) degrade cleanly without falsely tripping RPCPool circuit breakers.
func (s *Scanner) callLightweightGetBlock(ctx context.Context, body map[string]any) (resp tronBlockResp, endpoint string, status getBlockProbeStatus) {
	base, err := s.rpc.Pool.Pick()
	if err != nil {
		return resp, "", probeTransportErr
	}
	if !s.isGetBlockSupported(base) {
		return resp, base, probeSkipped
	}
	rawBody, err := json.Marshal(body)
	if err != nil {
		return resp, base, probeTransportErr
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(base, "/")+"/wallet/getblock", bytes.NewReader(rawBody))
	if err != nil {
		return resp, base, probeTransportErr
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range s.rpc.Headers {
		req.Header.Set(k, v)
	}
	httpResp, err := s.rpc.Client.Do(req)
	if err != nil {
		s.rpc.Pool.ReportFailure(base)
		return resp, base, probeTransportErr
	}
	switch httpResp.StatusCode {
	case http.StatusBadRequest, http.StatusNotFound, http.StatusMethodNotAllowed, http.StatusNotImplemented:
		scanner.DrainAndClose(httpResp.Body)
		s.markGetBlockUnsupported(base)
		return resp, base, probeUnsupported
	case http.StatusInternalServerError:
		// Some older FullNode builds return 500 on unknown /wallet/getblock; do not trip circuit breaker yet.
		scanner.DrainAndClose(httpResp.Body)
		return resp, base, probeSoftFail
	}
	if httpResp.StatusCode < 200 || httpResp.StatusCode >= 300 {
		scanner.DrainAndClose(httpResp.Body)
		s.rpc.Pool.ReportFailure(base)
		return resp, base, probeTransportErr
	}
	decErr := json.NewDecoder(io.LimitReader(httpResp.Body, tronMaxGetBlockResponseBytes)).Decode(&resp)
	scanner.DrainAndClose(httpResp.Body)
	if decErr != nil {
		s.rpc.Pool.ReportFailure(base)
		return resp, base, probeTransportErr
	}
	if strings.TrimSpace(resp.Error) != "" {
		return resp, base, probeSoftFail
	}
	return resp, base, probeOK
}

func (s *Scanner) GetLatestBlock(ctx context.Context) (uint64, error) {
	if s.useJSONRPC {
		return s.getLatestBlockJSONRPC(ctx)
	}
	resp, ep, status := s.callLightweightGetBlock(ctx, map[string]any{"detail": false})
	if status == probeOK && resp.BlockHeader.RawData.Number > 0 {
		s.rpc.Pool.ReportSuccess(ep)
		return resp.BlockHeader.RawData.Number, nil
	}

	var legacy tronBlockResp
	if err := s.rpc.DoJSON(ctx, "POST", "/wallet/getnowblock", map[string]any{}, &legacy); err != nil {
		return 0, err
	}
	if legacy.BlockHeader.RawData.Number == 0 {
		return 0, fmt.Errorf("tron getnowblock returned block 0")
	}
	// Only mark unsupported when the probe returned an empty/zero/RPC-error/500 payload, not on transient network failures.
	if status == probeOK || status == probeSoftFail {
		s.markGetBlockUnsupported(ep)
	}
	return legacy.BlockHeader.RawData.Number, nil
}

func (s *Scanner) ScanBlockRange(ctx context.Context, fromBlock, toBlock uint64, watchAddresses []string) ([]domain.TransferEvent, error) {
	if s.useJSONRPC {
		return s.scanBlockRangeJSONRPC(ctx, fromBlock, toBlock, watchAddresses)
	}
	if len(watchAddresses) == 0 || len(s.tokens) == 0 {
		return nil, nil
	}
	var out []domain.TransferEvent
	now := time.Now().UTC()

	for _, addr := range watchAddresses {
		for _, tm := range s.tokens {
			tsKey := addr + ":" + tm.ContractAddress
			minTS := s.getMinTimestamp(tsKey, now)

			var (
				maxTS       int64
				fingerprint string
				txLogSeq    = make(map[string]uint32)
			)
			for page := 0; page < tronMaxPagesPerScan; page++ {
				path := fmt.Sprintf(
					"/v1/accounts/%s/transactions/trc20?only_to=true&limit=50&contract_address=%s&min_timestamp=%d",
					addr, tm.ContractAddress, minTS,
				)
				if fingerprint != "" {
					path += "&fingerprint=" + url.QueryEscape(fingerprint)
				}
				var resp struct {
					Success *bool  `json:"success"`
					Error   string `json:"error"`
					Data    []struct {
						TransactionID  string `json:"transaction_id"`
						Type           string `json:"type"`
						BlockTimestamp int64  `json:"block_timestamp"`
						From           string `json:"from"`
						To             string `json:"to"`
						Value          string `json:"value"`
					} `json:"data"`
					Meta struct {
						Fingerprint string `json:"fingerprint"`
					} `json:"meta"`
				}
				if err := s.rpc.DoJSON(ctx, "GET", path, nil, &resp); err != nil {
					return nil, err
				}
				if (resp.Success != nil && !*resp.Success) || resp.Error != "" {
					return nil, fmt.Errorf("trongrid error: %s", resp.Error)
				}

				for _, item := range resp.Data {
					// P0-1: Reject non-Transfer TRC-20 events (especially Approval spoofing!).
					if item.Type != "" && !strings.EqualFold(item.Type, "Transfer") {
						continue
					}

					info, cached := s.txCache.Get(item.TransactionID)
					if !cached {
						blkNum, blkHash, reverted, err := s.GetTxStatus(ctx, item.TransactionID)
						if err != nil {
							// Abort without advancing lastSeenTS so transient RPC errors never drop payments.
							return nil, fmt.Errorf("tron GetTxStatus(%s): %w", item.TransactionID, err)
						}
						if reverted || blkNum == 0 {
							continue
						}
						info = txBlockInfo{blockNumber: blkNum, blockHash: blkHash}
						s.txCache.Put(item.TransactionID, info)
					}

					if info.blockNumber < fromBlock || info.blockNumber > toBlock {
						continue
					}
					if item.BlockTimestamp > maxTS {
						maxTS = item.BlockTimestamp
					}

					logIdx := txLogSeq[item.TransactionID]
					txLogSeq[item.TransactionID] = logIdx + 1

					out = append(out, domain.TransferEvent{
						Chain:       "tron",
						Asset:       tm.Symbol,
						TxHash:      item.TransactionID,
						LogIndex:    logIdx,
						BlockNumber: info.blockNumber,
						BlockHash:   info.blockHash,
						FromAddress: item.From,
						ToAddress:   item.To,
						AmountRaw:   item.Value,
						Decimals:    tm.Decimals,
						Timestamp:   item.BlockTimestamp / 1000,
					})
				}

				if resp.Meta.Fingerprint == "" || len(resp.Data) == 0 {
					break
				}
				fingerprint = resp.Meta.Fingerprint
			}

			if maxTS > 0 {
				s.advanceLastSeenTS(tsKey, maxTS)
			}
		}
	}
	return out, nil
}

func (s *Scanner) getMinTimestamp(key string, now time.Time) int64 {
	if ts, ok := s.lastSeenTS.Get(key); ok && ts > 0 {
		minTS := ts - tronOverlapWindow.Milliseconds()
		if minTS > 0 {
			return minTS
		}
	}
	return now.Add(-tronInitialLookback).UnixMilli()
}

func (s *Scanner) advanceLastSeenTS(key string, ts int64) {
	if prev, ok := s.lastSeenTS.Get(key); !ok || ts > prev {
		s.lastSeenTS.Put(key, ts)
	}
}

func (s *Scanner) GetTxStatus(ctx context.Context, txHash string) (uint64, string, bool, error) {
	if s.useJSONRPC {
		return s.getTxStatusJSONRPC(ctx, txHash)
	}
	var resp struct {
		ID          string `json:"id"`
		BlockNumber uint64 `json:"blockNumber"`
		Receipt     struct {
			Result string `json:"result"`
		} `json:"receipt"`
	}
	if err := s.rpc.DoJSON(ctx, "POST", "/wallet/gettransactioninfobyid", map[string]string{"value": txHash}, &resp); err != nil {
		return 0, "", false, err
	}
	if resp.ID == "" || resp.BlockNumber == 0 {
		return 0, "", false, domain.ErrNotFound
	}
	reverted := resp.Receipt.Result != "" && strings.ToUpper(resp.Receipt.Result) != "SUCCESS"
	var blockHash string
	if !reverted {
		blockHash = s.lookupBlockHash(ctx, resp.BlockNumber)
	}
	return resp.BlockNumber, blockHash, reverted, nil
}

func (s *Scanner) lookupBlockHash(ctx context.Context, blockNum uint64) string {
	// Always fetch canonical blockID without stale caching so reorg blockHash mismatches are detected.
	resp, ep, status := s.callLightweightGetBlock(ctx, map[string]any{
		"id_or_num": strconv.FormatUint(blockNum, 10),
		"detail":    false,
	})
	if status == probeOK && resp.BlockID != "" {
		s.rpc.Pool.ReportSuccess(ep)
		return resp.BlockID
	}

	var legacy struct {
		BlockID string `json:"blockID"`
	}
	if err := s.rpc.DoJSON(ctx, "POST", "/wallet/getblockbynum", map[string]uint64{"num": blockNum}, &legacy); err != nil {
		return ""
	}
	if legacy.BlockID != "" && (status == probeOK || status == probeSoftFail) {
		s.markGetBlockUnsupported(ep)
	}
	return legacy.BlockID
}
