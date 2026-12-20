package webhook

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/shopspring/decimal"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
	"github.com/usdhook/usdhook-workspace/pkg/store/sqlite"
)

func TestDispatcher_PerTenantConcurrencyAndDeliveryPolicy(t *testing.T) {
	ctx := context.Background()
	st, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "wh_contracts.db"))
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.Migrate(ctx); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	var inFlightT1 atomic.Int32
	var maxInFlightT1 atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cur := inFlightT1.Add(1)
		for {
			prev := maxInFlightT1.Load()
			if cur <= prev || maxInFlightT1.CompareAndSwap(prev, cur) {
				break
			}
		}
		time.Sleep(25 * time.Millisecond)
		inFlightT1.Add(-1)
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	now := time.Now().UTC()
	for _, tid := range []string{"t1", "t2"} {
		if _, err := st.WriteDB().ExecContext(ctx, `INSERT OR IGNORE INTO tenants (id, name) VALUES (?, ?)`, tid, tid); err != nil {
			t.Fatalf("seed tenant %s: %v", tid, err)
		}
		if err := st.CreateProject(ctx, &domain.Project{
			ID: "p_" + tid, TenantID: tid, Name: tid, APIKey: "uh_live_" + tid, APISecretEnc: "enc",
			WebhookURL: srv.URL, OrderTTLSeconds: 1800, GracePeriodSeconds: 1800, CreatedAt: now,
		}); err != nil {
			t.Fatalf("create project: %v", err)
		}
		if err := st.CreateOrder(ctx, &domain.Order{
			ID: "ord_" + tid, TenantID: tid, ProjectID: "p_" + tid, MerchantOrderID: "m_" + tid, CheckoutToken: "chk_" + tid,
			FiatCurrency: "USD", FiatAmount: decimal.NewFromInt(10), LockedRate: decimal.NewFromInt(1),
			PaidAmount: decimal.NewFromInt(10), Status: domain.OrderStatusPaid, Version: 1,
			ExpiresAt: now.Add(30 * time.Minute), GraceUntil: now.Add(60 * time.Minute), CreatedAt: now, UpdatedAt: now,
		}); err != nil {
			t.Fatalf("create order: %v", err)
		}
	}

	// Enqueue 3 webhooks for t1 (capped to concurrency 1) and 1 for t2 (deferred by policy).
	for i := 0; i < 3; i++ {
		if err := st.EnqueueWebhook(ctx, &domain.WebhookDelivery{
			ID: "wh_t1_" + string(rune('a'+i)), TenantID: "t1", OrderID: "ord_t1", EventType: "order.paid",
			TargetURL: srv.URL, Payload: `{"event":"order.paid"}`, Status: domain.WebhookStatusPending,
			NextRetryAt: now.Add(-time.Second), CreatedAt: now,
		}); err != nil {
			t.Fatalf("enqueue t1: %v", err)
		}
	}
	if err := st.EnqueueWebhook(ctx, &domain.WebhookDelivery{
		ID: "wh_t2_defer", TenantID: "t2", OrderID: "ord_t2", EventType: "order.paid",
		TargetURL: srv.URL, Payload: `{"event":"order.paid"}`, Status: domain.WebhookStatusPending,
		NextRetryAt: now.Add(-time.Second), CreatedAt: now,
	}); err != nil {
		t.Fatalf("enqueue t2: %v", err)
	}

	d := NewDispatcher(st, bytes.Repeat([]byte{0x11}, 32), true,
		WithPerTenantConcurrency(1),
		WithDeliveryPolicy(func(_ context.Context, item *domain.WebhookDelivery) (bool, time.Duration, string) {
			if item.TenantID == "t2" {
				return false, 30 * time.Second, "tenant paused"
			}
			return true, 0, ""
		}),
	)
	d.client = srv.Client()
	d.skipURLValidation = true

	if n := d.processBatch(ctx); n != 4 {
		t.Fatalf("expected 4 claimed webhooks, got %d", n)
	}
	if maxInFlightT1.Load() > 1 {
		t.Fatalf("expected per-tenant concurrency <= 1 for t1, got %d", maxInFlightT1.Load())
	}
	t2Item, err := st.GetWebhookDeliveryByID(ctx, "wh_t2_defer")
	if err != nil {
		t.Fatalf("get wh_t2_defer: %v", err)
	}
	if t2Item.Status != domain.WebhookStatusPending || t2Item.AttemptCount != 0 || t2Item.LastError != "tenant paused" {
		t.Fatalf("expected t2 webhook deferred without consuming attempt, got %+v", t2Item)
	}
}

func TestDispatcher_Run_PipelineNoHeadOfLineBlocking(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	st, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "wh_pipeline.db"))
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.Migrate(ctx); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	var slowDone atomic.Int32
	var fastDone atomic.Int32
	fastFinishedBeforeSlow := atomic.Bool{}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/slow" {
			time.Sleep(350 * time.Millisecond)
			slowDone.Add(1)
			w.WriteHeader(http.StatusOK)
			return
		}
		if fastDone.Add(1) == 10 && slowDone.Load() == 0 {
			fastFinishedBeforeSlow.Store(true)
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	now := time.Now().UTC()
	for _, tid := range []string{"slow_t", "fast_t"} {
		if _, err := st.WriteDB().ExecContext(ctx, `INSERT OR IGNORE INTO tenants (id, name) VALUES (?, ?)`, tid, tid); err != nil {
			t.Fatalf("seed tenant %s: %v", tid, err)
		}
		if err := st.CreateProject(ctx, &domain.Project{
			ID: "p_" + tid, TenantID: tid, Name: tid, APIKey: "uh_live_" + tid, APISecretEnc: "enc",
			WebhookURL: srv.URL, OrderTTLSeconds: 1800, GracePeriodSeconds: 1800, CreatedAt: now,
		}); err != nil {
			t.Fatalf("create project: %v", err)
		}
		if err := st.CreateOrder(ctx, &domain.Order{
			ID: "ord_" + tid, TenantID: tid, ProjectID: "p_" + tid, MerchantOrderID: "m_" + tid, CheckoutToken: "chk_" + tid,
			FiatCurrency: "USD", FiatAmount: decimal.NewFromInt(10), LockedRate: decimal.NewFromInt(1),
			PaidAmount: decimal.NewFromInt(10), Status: domain.OrderStatusPaid, Version: 1,
			ExpiresAt: now.Add(30 * time.Minute), GraceUntil: now.Add(60 * time.Minute), CreatedAt: now, UpdatedAt: now,
		}); err != nil {
			t.Fatalf("create order: %v", err)
		}
	}

	// Enqueue 2 slow webhooks for slow_t (350ms each) and 10 fast webhooks for fast_t.
	for i := 0; i < 2; i++ {
		if err := st.EnqueueWebhook(ctx, &domain.WebhookDelivery{
			ID: "wh_slow_" + string(rune('a'+i)), TenantID: "slow_t", OrderID: "ord_slow_t", EventType: "order.paid",
			TargetURL: srv.URL + "/slow", Payload: `{"event":"order.paid"}`, Status: domain.WebhookStatusPending,
			NextRetryAt: now.Add(-2 * time.Second), CreatedAt: now,
		}); err != nil {
			t.Fatalf("enqueue slow: %v", err)
		}
	}
	for i := 0; i < 10; i++ {
		if err := st.EnqueueWebhook(ctx, &domain.WebhookDelivery{
			ID: "wh_fast_" + string(rune('a'+i)), TenantID: "fast_t", OrderID: "ord_fast_t", EventType: "order.paid",
			TargetURL: srv.URL + "/fast", Payload: `{"event":"order.paid"}`, Status: domain.WebhookStatusPending,
			NextRetryAt: now.Add(-time.Second), CreatedAt: now,
		}); err != nil {
			t.Fatalf("enqueue fast: %v", err)
		}
	}

	d := NewDispatcher(st, bytes.Repeat([]byte{0x11}, 32), true, WithPerTenantConcurrency(2))
	d.client = srv.Client()
	d.skipURLValidation = true
	d.pollInterval = 2 * time.Second // intentionally long so pipeline must refill on completion without waiting for poll

	done := make(chan struct{})
	go func() {
		defer close(done)
		d.Run(ctx)
	}()

	// Wait up to 1.5s for all 12 deliveries to finish.
	deadline := time.Now().Add(1500 * time.Millisecond)
	for time.Now().Before(deadline) {
		if fastDone.Load() == 10 && slowDone.Load() == 2 {
			break
		}
		time.Sleep(15 * time.Millisecond)
	}
	cancel()
	<-done

	if fastDone.Load() != 10 {
		t.Fatalf("expected all 10 fast webhooks delivered, got %d", fastDone.Load())
	}
	if !fastFinishedBeforeSlow.Load() {
		t.Fatalf("expected all 10 fast webhooks to complete before slow tenant finished (no batch-tail HoL blocking)")
	}
}
