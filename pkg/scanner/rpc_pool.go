package scanner

import (
	"bytes"
	"container/list"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/usdhook/usdhook-workspace/pkg/metrics"
	"github.com/usdhook/usdhook-workspace/pkg/security"
)

const maxRPCResponseBytes = 4 << 20 // 4 MiB safety cap against OOM

// SharedTransport returns a tuned HTTP transport with generous Keep-Alive pooling for chain RPCs.
func SharedTransport() *http.Transport {
	return &http.Transport{
		MaxIdleConns:          128,
		MaxIdleConnsPerHost:   32,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   5 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
		ForceAttemptHTTP2:     true,
	}
}

type endpointState struct {
	url       string
	failures  int
	openUntil time.Time
}

// RPCPool manages multiple RPC endpoints per chain with exponential-backoff circuit breaking.
type RPCPool struct {
	mu        sync.Mutex
	chainID   string
	endpoints []*endpointState
	cursor    int
}

func NewRPCPool(urls []string) *RPCPool {
	eps := make([]*endpointState, 0, len(urls))
	for _, u := range urls {
		if u = strings.TrimSpace(u); u != "" {
			eps = append(eps, &endpointState{url: u})
		}
	}
	return &RPCPool{endpoints: eps}
}

// SetChainID attaches a chain label for Prometheus RPC health and failover metrics.
func (p *RPCPool) SetChainID(chainID string) {
	p.mu.Lock()
	p.chainID = strings.TrimSpace(chainID)
	cid := p.chainID
	healthy := p.healthyCountLocked(time.Now())
	p.mu.Unlock()
	if cid != "" {
		metrics.Default.SetGauge("usdhook_rpc_healthy_endpoints", map[string]string{"chain": cid}, float64(healthy))
	}
}

func (p *RPCPool) ChainID() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.chainID
}

func (p *RPCPool) healthyCountLocked(now time.Time) int {
	n := 0
	for _, ep := range p.endpoints {
		if now.After(ep.openUntil) {
			n++
		}
	}
	return n
}

func (p *RPCPool) Len() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return len(p.endpoints)
}

// Pick prefers the current healthy primary endpoint (sticky pinning) so GetLatestBlock,
// ScanBlockRange, and GetTxStatus hit the same synced node and avoid false-positive reorgs.
// Only fails over to the next healthy endpoint when the pinned endpoint's circuit breaker opens.
func (p *RPCPool) Pick() (string, error) {
	p.mu.Lock()
	if len(p.endpoints) == 0 {
		p.mu.Unlock()
		return "", errors.New("no RPC endpoints configured")
	}
	now := time.Now()
	prevCursor := p.cursor
	cid := p.chainID
	var picked string
	var failover bool
	found := false
	for i := 0; i < len(p.endpoints); i++ {
		idx := (p.cursor + i) % len(p.endpoints)
		ep := p.endpoints[idx]
		if now.After(ep.openUntil) {
			p.cursor = idx // stay pinned on this healthy node until it fails
			failover = idx != prevCursor
			picked = ep.url
			found = true
			break
		}
	}
	if !found {
		// All circuits open: probe the endpoint with the earliest openUntil.
		bestIdx := 0
		for i := 1; i < len(p.endpoints); i++ {
			if p.endpoints[i].openUntil.Before(p.endpoints[bestIdx].openUntil) {
				bestIdx = i
			}
		}
		p.cursor = bestIdx
		failover = bestIdx != prevCursor
		picked = p.endpoints[bestIdx].url
	}
	healthy := p.healthyCountLocked(now)
	p.mu.Unlock()

	if cid != "" {
		metrics.Default.SetGauge("usdhook_rpc_healthy_endpoints", map[string]string{"chain": cid}, float64(healthy))
		if failover {
			metrics.Default.IncCounter("usdhook_rpc_failover_total", map[string]string{"chain": cid})
		}
	}
	return picked, nil
}

func (p *RPCPool) ReportSuccess(url string) {
	p.mu.Lock()
	cid := p.chainID
	for _, ep := range p.endpoints {
		if ep.url == url {
			ep.failures = 0
			ep.openUntil = time.Time{}
			break
		}
	}
	healthy := p.healthyCountLocked(time.Now())
	p.mu.Unlock()
	if cid != "" {
		metrics.Default.SetGauge("usdhook_rpc_healthy_endpoints", map[string]string{"chain": cid}, float64(healthy))
	}
}

func (p *RPCPool) ReportFailure(url string) {
	p.mu.Lock()
	cid := p.chainID
	now := time.Now()
	for _, ep := range p.endpoints {
		if ep.url == url {
			ep.failures++
			backoff := min(time.Duration(1<<min(ep.failures, 6))*time.Second, 2*time.Minute)
			ep.openUntil = now.Add(backoff)
			break
		}
	}
	healthy := p.healthyCountLocked(now)
	p.mu.Unlock()
	if cid != "" {
		metrics.Default.SetGauge("usdhook_rpc_healthy_endpoints", map[string]string{"chain": cid}, float64(healthy))
	}
}

// RPCClient unifies JSON-RPC 2.0 and REST JSON calls with per-call failover, Keep-Alive body draining, and OOM caps.
type RPCClient struct {
	Pool    *RPCPool
	Client  *http.Client
	Headers map[string]string
}

func NewRPCClient(urls []string, timeout time.Duration, headers map[string]string) *RPCClient {
	if timeout <= 0 {
		timeout = 12 * time.Second
	}
	allowPrivate := strings.EqualFold(os.Getenv("ALLOW_PRIVATE_RPC"), "true")
	var httpClient *http.Client
	if allowPrivate {
		httpClient = &http.Client{
			Timeout:   timeout,
			Transport: SharedTransport(),
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
				return http.ErrUseLastResponse
			},
		}
	} else {
		httpClient = security.NewSafeWebhookClient(timeout)
	}
	return &RPCClient{
		Pool:    NewRPCPool(urls),
		Client:  httpClient,
		Headers: headers,
	}
}

// WithChainID attaches a chain label to the underlying RPCPool for Prometheus metrics.
func (c *RPCClient) WithChainID(chainID string) *RPCClient {
	if c != nil && c.Pool != nil {
		c.Pool.SetChainID(chainID)
	}
	return c
}

func (c *RPCClient) recordRequestMetric(outcome string) {
	if c == nil || c.Pool == nil {
		return
	}
	if cid := c.Pool.ChainID(); cid != "" {
		metrics.Default.IncCounter("usdhook_rpc_requests_total", map[string]string{"chain": cid, "outcome": outcome})
	}
}

func isRateLimitRPCError(code int, msg string) bool {
	if code == 429 {
		return true
	}
	lower := strings.ToLower(msg)
	return strings.Contains(lower, "rate limit") || strings.Contains(lower, "too many requests") || strings.Contains(lower, "429")
}

func DrainAndClose(body io.ReadCloser) {
	if body == nil {
		return
	}
	_, _ = io.Copy(io.Discard, io.LimitReader(body, 64<<10))
	_ = body.Close()
}

// CallJSONRPC executes a JSON-RPC 2.0 request with automatic failover across configured endpoints.
func (c *RPCClient) CallJSONRPC(ctx context.Context, method string, params any, result any) error {
	_, err := c.CallJSONRPCWithEndpoint(ctx, method, params, result)
	return err
}

// CallJSONRPCWithEndpoint executes a JSON-RPC 2.0 request and also returns the endpoint URL that served the response.
func (c *RPCClient) CallJSONRPCWithEndpoint(ctx context.Context, method string, params any, result any) (string, error) {
	reqBody, err := json.Marshal(map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  method,
		"params":  params,
	})
	if err != nil {
		return "", err
	}

	attempts := max(min(c.Pool.Len(), 3), 1)
	var lastErr error
	var lastEndpoint string
	for i := 0; i < attempts; i++ {
		endpoint, err := c.Pool.Pick()
		if err != nil {
			return "", err
		}
		lastEndpoint = endpoint
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(reqBody))
		if err != nil {
			return endpoint, err
		}
		req.Header.Set("Content-Type", "application/json")
		for k, v := range c.Headers {
			req.Header.Set(k, v)
		}
		resp, err := c.Client.Do(req)
		if err != nil {
			c.Pool.ReportFailure(endpoint)
			c.recordRequestMetric("error")
			lastErr = err
			continue
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			DrainAndClose(resp.Body)
			c.Pool.ReportFailure(endpoint)
			if resp.StatusCode == http.StatusTooManyRequests {
				c.recordRequestMetric("rate_limited")
			} else {
				c.recordRequestMetric("error")
			}
			lastErr = fmt.Errorf("rpc %s status %d", method, resp.StatusCode)
			continue
		}
		var env struct {
			Result json.RawMessage `json:"result"`
			Error  *struct {
				Code    int    `json:"code"`
				Message string `json:"message"`
			} `json:"error"`
		}
		decErr := json.NewDecoder(io.LimitReader(resp.Body, maxRPCResponseBytes)).Decode(&env)
		DrainAndClose(resp.Body)
		if decErr != nil {
			c.Pool.ReportFailure(endpoint)
			c.recordRequestMetric("error")
			lastErr = decErr
			continue
		}
		if env.Error != nil {
			rpcErr := fmt.Errorf("rpc %s error %d: %s", method, env.Error.Code, env.Error.Message)
			if isRateLimitRPCError(env.Error.Code, env.Error.Message) {
				c.recordRequestMetric("rate_limited")
			} else {
				c.recordRequestMetric("error")
			}
			// Do not trip circuit breaker or fail over on client/range errors (-32005 / -32602 / dRPC 35).
			if env.Error.Code == -32005 || env.Error.Code == -32602 || env.Error.Code == 35 {
				return endpoint, rpcErr
			}
			c.Pool.ReportFailure(endpoint)
			lastErr = rpcErr
			continue
		}
		c.Pool.ReportSuccess(endpoint)
		c.recordRequestMetric("ok")
		if result == nil || len(env.Result) == 0 || string(env.Result) == "null" {
			return endpoint, nil
		}
		return endpoint, json.Unmarshal(env.Result, result)
	}
	return lastEndpoint, lastErr
}

// DoJSON executes a REST GET/POST JSON call against baseEndpoint+path with automatic failover.
func (c *RPCClient) DoJSON(ctx context.Context, httpMethod, path string, body any, out any) error {
	var rawBody []byte
	if body != nil {
		var err error
		rawBody, err = json.Marshal(body)
		if err != nil {
			return err
		}
	}
	attempts := max(min(c.Pool.Len(), 3), 1)
	var lastErr error
	for i := 0; i < attempts; i++ {
		base, err := c.Pool.Pick()
		if err != nil {
			return err
		}
		var rdr io.Reader
		if rawBody != nil {
			rdr = bytes.NewReader(rawBody)
		}
		req, err := http.NewRequestWithContext(ctx, httpMethod, strings.TrimRight(base, "/")+path, rdr)
		if err != nil {
			return err
		}
		if rawBody != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		for k, v := range c.Headers {
			req.Header.Set(k, v)
		}
		resp, err := c.Client.Do(req)
		if err != nil {
			c.Pool.ReportFailure(base)
			c.recordRequestMetric("error")
			lastErr = err
			continue
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			DrainAndClose(resp.Body)
			c.Pool.ReportFailure(base)
			if resp.StatusCode == http.StatusTooManyRequests {
				c.recordRequestMetric("rate_limited")
			} else {
				c.recordRequestMetric("error")
			}
			lastErr = fmt.Errorf("http %s %s status %d", httpMethod, path, resp.StatusCode)
			continue
		}
		decErr := json.NewDecoder(io.LimitReader(resp.Body, maxRPCResponseBytes)).Decode(out)
		DrainAndClose(resp.Body)
		if decErr != nil {
			c.Pool.ReportFailure(base)
			c.recordRequestMetric("error")
			lastErr = decErr
			continue
		}
		c.Pool.ReportSuccess(base)
		c.recordRequestMetric("ok")
		return nil
	}
	return lastErr
}

// LRUCache is a bounded thread-safe generic LRU cache replacing full-wipe maps.
type LRUCache[K comparable, V any] struct {
	mu    sync.Mutex
	cap   int
	ll    *list.List
	items map[K]*list.Element
}

type lruEntry[K comparable, V any] struct {
	key K
	val V
}

func NewLRUCache[K comparable, V any](capacity int) *LRUCache[K, V] {
	if capacity <= 0 {
		capacity = 1024
	}
	return &LRUCache[K, V]{cap: capacity, ll: list.New(), items: make(map[K]*list.Element, min(capacity, 256))}
}

func (c *LRUCache[K, V]) Get(key K) (V, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.items[key]; ok {
		c.ll.MoveToFront(el)
		return el.Value.(*lruEntry[K, V]).val, true
	}
	var zero V
	return zero, false
}

func (c *LRUCache[K, V]) Put(key K, val V) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.items[key]; ok {
		c.ll.MoveToFront(el)
		el.Value.(*lruEntry[K, V]).val = val
		return
	}
	el := c.ll.PushFront(&lruEntry[K, V]{key: key, val: val})
	c.items[key] = el
	if c.ll.Len() > c.cap {
		back := c.ll.Back()
		if back != nil {
			c.ll.Remove(back)
			delete(c.items, back.Value.(*lruEntry[K, V]).key)
		}
	}
}
