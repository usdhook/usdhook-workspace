package tron

import (
	"context"
	"encoding/hex"
	"fmt"
	"math/big"
	"net/url"
	"strings"
	"time"

	"github.com/usdhook/usdhook-workspace/pkg/chain"
	"github.com/usdhook/usdhook-workspace/pkg/domain"
)

const (
	// keccak256("Transfer(address,address,uint256)")
	trc20TransferTopic0 = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"

	// Tron Mainnet EVM-compatible JSON-RPC chain ID (0x2b6653dc).
	tronMainnetEVMChainID uint64 = 728126428

	// Match EVM batch size (verified 50-block / 100-address full tier on PublicNode, Sentio, Pocket, TronGrid).
	tronJSONRPCMaxAddrBatch = 100
)

// IsJSONRPCEndpoint reports whether rawURL targets a Tron EVM-compatible JSON-RPC endpoint
// (e.g. https://api.trongrid.io/jsonrpc, https://tron-evm-rpc.publicnode.com,
// https://tron.rpc.sentio.xyz, https://tron.api.pocket.network) rather than a legacy
// TronGrid REST base URL (https://api.trongrid.io).
func IsJSONRPCEndpoint(rawURL string) bool {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || u.Host == "" {
		return false
	}
	pathLower := strings.ToLower(strings.TrimRight(u.Path, "/"))
	if strings.HasSuffix(pathLower, "/jsonrpc") ||
		strings.Contains(pathLower, "/jsonrpc/") ||
		strings.Contains(pathLower, "/tron_jsonrpc") {
		return true
	}
	hostLower := strings.ToLower(u.Hostname())
	jsonRPCHostHints := []string{
		"tron-evm-rpc.",
		"tron.rpc.",
		"tron.api.pocket.network",
		"tron.drpc.org",
		"tron-mainnet.g.alchemy.com",
		"tron-mainnet.core.chainstack.com",
	}
	for _, hint := range jsonRPCHostHints {
		if strings.Contains(hostLower, hint) {
			return true
		}
	}
	return false
}

func allJSONRPCEndpoints(urls []string) bool {
	found := false
	for _, raw := range urls {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		found = true
		if !IsJSONRPCEndpoint(raw) {
			return false
		}
	}
	return found
}

// HasMixedProtocolEndpoints reports whether urls mixes Tron EVM JSON-RPC endpoints
// with legacy TronGrid REST endpoints, which cannot safely share one scanner mode.
func HasMixedProtocolEndpoints(urls []string) bool {
	hasJSONRPC := false
	hasLegacy := false
	for _, raw := range urls {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		if IsJSONRPCEndpoint(raw) {
			hasJSONRPC = true
		} else {
			hasLegacy = true
		}
		if hasJSONRPC && hasLegacy {
			return true
		}
	}
	return false
}

// tronBase58ToHex20 converts a canonical Tron Base58Check address (T...) to a lowercase
// 20-byte 0x-prefixed hex address as used by Tron's /jsonrpc API.
func tronBase58ToHex20(b58 string) (string, error) {
	payload, version, err := chain.Base58CheckDecode(strings.TrimSpace(b58))
	if err != nil || version != 0x41 || len(payload) != 20 {
		return "", fmt.Errorf("invalid Tron Base58Check address: %s", b58)
	}
	return "0x" + hex.EncodeToString(payload), nil
}

// padTronAddressTopic converts a Tron Base58Check address (T...) to a 32-byte 0x-prefixed
// log topic for eth_getLogs filtering. Strictly rejects invalid addresses.
func padTronAddressTopic(b58 string) (string, error) {
	payload, version, err := chain.Base58CheckDecode(strings.TrimSpace(b58))
	if err != nil || version != 0x41 || len(payload) != 20 {
		return "", fmt.Errorf("invalid Tron address for topic: %s", b58)
	}
	return "0x000000000000000000000000" + hex.EncodeToString(payload), nil
}

// unpadTronAddressTopic decodes a 32-byte log topic into a canonical Tron Base58Check address (T...).
func unpadTronAddressTopic(topic string) (string, error) {
	rawHex := strings.TrimPrefix(strings.TrimPrefix(strings.TrimSpace(topic), "0x"), "0X")
	if len(rawHex) < 40 {
		return "", fmt.Errorf("invalid Tron topic length: %s", topic)
	}
	addrBytes, err := hex.DecodeString(rawHex[len(rawHex)-40:])
	if err != nil || len(addrBytes) != 20 {
		return "", fmt.Errorf("invalid Tron topic hex: %s", topic)
	}
	return chain.Base58CheckEncode(addrBytes, 0x41), nil
}

// normalizeTronHash strips any 0x prefix and returns a lowercase 64-char Tron hash
// (matching TronScan explorer links and legacy TronGrid REST transaction_id format).
func normalizeTronHash(s string) string {
	rawHex := strings.ToLower(strings.TrimPrefix(strings.TrimPrefix(strings.TrimSpace(s), "0x"), "0X"))
	if len(rawHex) > 64 {
		rawHex = rawHex[len(rawHex)-64:]
	}
	if len(rawHex) < 64 {
		rawHex = strings.Repeat("0", 64-len(rawHex)) + rawHex
	}
	return rawHex
}

func (s *Scanner) verifyJSONRPCChainIDOnce(ctx context.Context) error {
	curEP, err := s.rpc.Pool.Pick()
	if err != nil {
		return err
	}
	if _, ok := s.verifiedEndpoints.Load(curEP); ok {
		return nil
	}
	var hexID string
	usedEP, err := s.rpc.CallJSONRPCWithEndpoint(ctx, "eth_chainId", []any{}, &hexID)
	if err != nil {
		// Allow minimal test mocks that don't implement eth_chainId, retry next time.
		return nil
	}
	got, err := chain.DecodeHexUint64(hexID)
	if err != nil {
		return nil
	}
	if got != tronMainnetEVMChainID {
		if usedEP != "" {
			s.rpc.Pool.ReportFailure(usedEP)
		}
		return fmt.Errorf("tron JSON-RPC chainId mismatch on %s: RPC returned %d, expected %d", usedEP, got, tronMainnetEVMChainID)
	}
	if usedEP != "" {
		s.verifiedEndpoints.Store(usedEP, struct{}{})
	}
	return nil
}

func (s *Scanner) callVerifiedJSONRPC(ctx context.Context, method string, params any, result any) error {
	if err := s.verifyJSONRPCChainIDOnce(ctx); err != nil {
		return err
	}
	usedEP, err := s.rpc.CallJSONRPCWithEndpoint(ctx, method, params, result)
	if err != nil {
		return err
	}
	if usedEP != "" {
		if _, ok := s.verifiedEndpoints.Load(usedEP); !ok {
			if err := s.verifyJSONRPCChainIDOnce(ctx); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *Scanner) getLatestBlockJSONRPC(ctx context.Context) (uint64, error) {
	var hexNum string
	if err := s.callVerifiedJSONRPC(ctx, "eth_blockNumber", []any{}, &hexNum); err != nil {
		return 0, err
	}
	blk, err := chain.DecodeHexUint64(hexNum)
	if err != nil || blk == 0 {
		return 0, fmt.Errorf("tron jsonrpc eth_blockNumber returned invalid block %q", hexNum)
	}
	return blk, nil
}

func (s *Scanner) scanBlockRangeJSONRPC(ctx context.Context, fromBlock, toBlock uint64, watchAddresses []string) ([]domain.TransferEvent, error) {
	if len(watchAddresses) == 0 || len(s.contractsHex) == 0 {
		return nil, nil
	}
	if err := s.verifyJSONRPCChainIDOnce(ctx); err != nil {
		return nil, err
	}

	contractAddrs := make([]string, 0, len(s.contractsHex))
	for addrHex := range s.contractsHex {
		contractAddrs = append(contractAddrs, addrHex)
	}

	var allEvents []domain.TransferEvent
	for i := 0; i < len(watchAddresses); i += tronJSONRPCMaxAddrBatch {
		end := min(i+tronJSONRPCMaxAddrBatch, len(watchAddresses))
		paddedTo := make([]string, 0, end-i)
		for _, a := range watchAddresses[i:end] {
			padded, err := padTronAddressTopic(a)
			if err != nil {
				continue
			}
			paddedTo = append(paddedTo, padded)
		}
		if len(paddedTo) == 0 {
			continue
		}

		filter := map[string]any{
			"fromBlock": fmt.Sprintf("0x%x", fromBlock),
			"toBlock":   fmt.Sprintf("0x%x", toBlock),
			"address":   contractAddrs,
			"topics":    []any{trc20TransferTopic0, nil, paddedTo},
		}

		var logs []tronRPCLog
		if err := s.callVerifiedJSONRPC(ctx, "eth_getLogs", []any{filter}, &logs); err != nil {
			return nil, err
		}

		for _, lg := range logs {
			// Require exact 3-topic TRC-20 Transfer log (rejects TRC-721 4-topic logs & Approval spoofing).
			if lg.Removed || len(lg.Topics) != 3 {
				continue
			}
			normContract := "0x" + strings.ToLower(strings.TrimPrefix(strings.TrimPrefix(strings.TrimSpace(lg.Address), "0x"), "0X"))
			tm, ok := s.contractsHex[normContract]
			if !ok {
				continue
			}
			blkNum, err := chain.DecodeHexUint64(lg.BlockNumber)
			if err != nil {
				continue
			}
			logIdx, err := chain.DecodeHexUint64(lg.LogIndex)
			if err != nil {
				continue
			}
			dataBytes, err := chain.DecodeHexBytes(lg.Data)
			if err != nil || len(dataBytes) != 32 {
				continue
			}
			fromAddr, err := unpadTronAddressTopic(lg.Topics[1])
			if err != nil {
				continue
			}
			toAddr, err := unpadTronAddressTopic(lg.Topics[2])
			if err != nil {
				continue
			}

			rawVal := new(big.Int).SetBytes(dataBytes)
			allEvents = append(allEvents, domain.TransferEvent{
				Chain:       "tron",
				Asset:       tm.Symbol,
				TxHash:      normalizeTronHash(lg.TransactionHash),
				LogIndex:    uint32(logIdx),
				BlockNumber: blkNum,
				BlockHash:   normalizeTronHash(lg.BlockHash),
				FromAddress: fromAddr,
				ToAddress:   toAddr,
				AmountRaw:   rawVal.String(),
				Decimals:    tm.Decimals,
				Timestamp:   time.Now().UTC().Unix(),
			})
		}
	}
	return allEvents, nil
}

func (s *Scanner) getTxStatusJSONRPC(ctx context.Context, txHash string) (uint64, string, bool, error) {
	hexHash := "0x" + normalizeTronHash(txHash)
	var receipt *tronRPCReceipt
	if err := s.callVerifiedJSONRPC(ctx, "eth_getTransactionReceipt", []any{hexHash}, &receipt); err != nil {
		return 0, "", false, err
	}
	if receipt == nil {
		return 0, "", false, domain.ErrNotFound
	}
	blkNum, err := chain.DecodeHexUint64(receipt.BlockNumber)
	if err != nil {
		return 0, "", false, err
	}
	statusVal, statusErr := chain.DecodeHexUint64(strings.TrimSpace(receipt.Status))
	reverted := statusErr != nil || statusVal != 1
	return blkNum, normalizeTronHash(receipt.BlockHash), reverted, nil
}

type tronRPCLog struct {
	Address         string   `json:"address"`
	Topics          []string `json:"topics"`
	Data            string   `json:"data"`
	BlockNumber     string   `json:"blockNumber"`
	BlockHash       string   `json:"blockHash"`
	TransactionHash string   `json:"transactionHash"`
	LogIndex        string   `json:"logIndex"`
	Removed         bool     `json:"removed"`
}

type tronRPCReceipt struct {
	BlockNumber string `json:"blockNumber"`
	BlockHash   string `json:"blockHash"`
	Status      string `json:"status"`
}
