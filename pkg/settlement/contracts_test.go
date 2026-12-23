package settlement

import (
	"context"
	"encoding/json"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"github.com/shopspring/decimal"

	"github.com/usdhook/usdhook-workspace/pkg/domain"
	"github.com/usdhook/usdhook-workspace/pkg/store/sqlite"
)

func TestSettlement_PerEventIsolation_StructuredAlerts_PostSettledHook_EventFilter(t *testing.T) {
	ctx := context.Background()
	st, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "settle_contracts.db"))
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.Migrate(ctx); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	if _, err := st.WriteDB().ExecContext(ctx, `INSERT OR IGNORE INTO tenants (id, name) VALUES ('t1', 'Tenant 1')`); err != nil {
		t.Fatalf("seed tenant: %v", err)
	}

	now := time.Now().UTC()
	proj := &domain.Project{
		ID: "p1", TenantID: "t1", Name: "Shop", APIKey: "uh_live_1", APISecretEnc: "enc",
		WebhookURL: "https://merchant.example/hook", WebhookEvents: []string{"order.paid"},
		OrderTTLSeconds: 1800, GracePeriodSeconds: 1800, CreatedAt: now,
	}
	if err := st.CreateProject(ctx, proj); err != nil {
		t.Fatalf("create project: %v", err)
	}

	addr := "0x1111111111111111111111111111111111111111"
	// Order 1: references a non-existent project (poison pill when enqueueing webhook).
	if err := st.CreateOrder(ctx, &domain.Order{
		ID: "ord_poison", TenantID: "t1", ProjectID: "p1", MerchantOrderID: "M-POISON", CheckoutToken: "chk_poison",
		FiatCurrency: "USD", FiatAmount: decimal.NewFromInt(10), LockedRate: decimal.NewFromInt(1),
		Chain: "base", Asset: "USDC", ReceiveAddress: addr, ExpectedAmount: decimal.RequireFromString("10.0001"),
		PaidAmount: decimal.Zero, RequiredConfirmations: 1, Status: domain.OrderStatusPending, Version: 1,
		ExpiresAt: now.Add(30 * time.Minute), GraceUntil: now.Add(60 * time.Minute), CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		t.Fatalf("create poison order: %v", err)
	}
	// Corrupt project_id via raw SQL (disable FK temporarily) to trigger ErrNotFound on GetProjectByID.
	if _, err := st.WriteDB().ExecContext(ctx, `PRAGMA foreign_keys=OFF; UPDATE orders SET project_id = 'missing_proj' WHERE id = 'ord_poison'; PRAGMA foreign_keys=ON;`); err != nil {
		t.Fatalf("corrupt poison order: %v", err)
	}

	// Order 2: healthy order on the same batch.
	if err := st.CreateOrder(ctx, &domain.Order{
		ID: "ord_good", TenantID: "t1", ProjectID: "p1", MerchantOrderID: "M-GOOD", CheckoutToken: "chk_good",
		FiatCurrency: "USD", FiatAmount: decimal.NewFromInt(20), LockedRate: decimal.NewFromInt(1),
		Chain: "base", Asset: "USDC", ReceiveAddress: addr, ExpectedAmount: decimal.RequireFromString("20.0002"),
		PaidAmount: decimal.Zero, RequiredConfirmations: 1, Status: domain.OrderStatusPending, Version: 1,
		ExpiresAt: now.Add(30 * time.Minute), GraceUntil: now.Add(60 * time.Minute), CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		t.Fatalf("create good order: %v", err)
	}

	var alerts []domain.AlertEvent
	var settled []struct {
		orderID string
		source  domain.SettlementSource
	}

	svc := NewService(st, nil)
	svc.SetAlertHandler(func(ev domain.AlertEvent) { alerts = append(alerts, ev) })
	svc.SetOnOrderSettledTx(func(_ context.Context, tx domain.TxStore, o *domain.Order, source domain.SettlementSource) error {
		if _, ok := tx.(sqlite.RawTxProvider); !ok {
			t.Errorf("expected tx in OnOrderSettledTx to implement sqlite.RawTxProvider")
		}
		settled = append(settled, struct {
			orderID string
			source  domain.SettlementSource
		}{o.ID, source})
		return nil
	})

	// Process both events in one batch: poison pill MUST be isolated and NOT block ord_good.
	err = svc.HandleTransferEvents(ctx, "base", 100, []domain.TransferEvent{
		{
			Chain: "base", Asset: "USDC", TxHash: "0xpoison", LogIndex: 0, BlockNumber: 100,
			FromAddress: "0x2222222222222222222222222222222222222222", ToAddress: addr, AmountRaw: "10000100", Decimals: 6,
		},
		{
			Chain: "base", Asset: "USDC", TxHash: "0xgood", LogIndex: 0, BlockNumber: 100,
			FromAddress: "0x2222222222222222222222222222222222222222", ToAddress: addr, AmountRaw: "20000200", Decimals: 6,
		},
	})
	if err != nil {
		t.Fatalf("HandleTransferEvents should isolate business error, got %v", err)
	}

	goodOrder, err := st.GetOrderByID(ctx, "t1", "ord_good")
	if err != nil || goodOrder.Status != domain.OrderStatusPaid {
		t.Fatalf("expected ord_good to be paid despite poison sibling, got %+v err=%v", goodOrder, err)
	}
	if len(settled) != 1 || settled[0].orderID != "ord_good" || settled[0].source != domain.SettlementSourceOnchain {
		t.Fatalf("unexpected OnOrderSettledTx calls: %+v", settled)
	}
	if len(alerts) < 2 {
		t.Fatalf("expected anomaly + payment confirmed alerts, got %+v", alerts)
	}

	// Verify atomic rollback when OnOrderSettledTx returns an error during ManualMarkPaid.
	if err := st.CreateOrder(ctx, &domain.Order{
		ID: "ord_manual", TenantID: "t1", ProjectID: "p1", MerchantOrderID: "M-MAN", CheckoutToken: "chk_man",
		FiatCurrency: "USD", FiatAmount: decimal.NewFromInt(30), LockedRate: decimal.NewFromInt(1),
		Chain: "base", Asset: "USDC", ReceiveAddress: addr, ExpectedAmount: decimal.RequireFromString("30.0003"),
		PaidAmount: decimal.Zero, RequiredConfirmations: 1, Status: domain.OrderStatusPending, Version: 1,
		ExpiresAt: now.Add(30 * time.Minute), GraceUntil: now.Add(60 * time.Minute), CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		t.Fatalf("create manual order: %v", err)
	}
	hookErr := errors.New("ledger write failed")
	svc.SetOnOrderSettledTx(func(_ context.Context, _ domain.TxStore, _ *domain.Order, _ domain.SettlementSource) error {
		return hookErr
	})
	if err := svc.ManualMarkPaid(ctx, "t1", "ord_manual"); !errors.Is(err, hookErr) {
		t.Fatalf("expected hookErr, got %v", err)
	}
	afterRB, _ := st.GetOrderByID(ctx, "t1", "ord_manual")
	if afterRB.Status != domain.OrderStatusPending {
		t.Fatalf("expected ord_manual to remain pending after hook rollback, got %s", afterRB.Status)
	}

	// Verify Project.WebhookEvents suppresses order.expired (project only subscribed to order.paid).
	if err := st.CreateOrder(ctx, &domain.Order{
		ID: "ord_exp", TenantID: "t1", ProjectID: "p1", MerchantOrderID: "M-EXP", CheckoutToken: "chk_exp",
		FiatCurrency: "USD", FiatAmount: decimal.NewFromInt(5), LockedRate: decimal.NewFromInt(1),
		PaidAmount: decimal.Zero, Status: domain.OrderStatusCreated, Version: 1,
		ExpiresAt: now.Add(-1 * time.Minute), GraceUntil: now.Add(20 * time.Minute), CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		t.Fatalf("create expiring order: %v", err)
	}
	if err := svc.ExpireOrders(ctx); err != nil {
		t.Fatalf("ExpireOrders: %v", err)
	}
	deliveries, _ := st.ListWebhookDeliveries(ctx, "t1", 50)
	foundGoodPaid := false
	for _, d := range deliveries {
		if d.EventType == "order.expired" {
			t.Fatalf("expected order.expired webhook to be filtered out by Project.WebhookEvents")
		}
		if d.OrderID == "ord_good" && d.EventType == "order.paid" {
			foundGoodPaid = true
			var env webhookEnvelope
			if err := json.Unmarshal([]byte(d.Payload), &env); err != nil {
				t.Fatalf("unmarshal webhook payload: %v", err)
			}
			if env.Data.FiatCurrency != "USD" || env.Data.FiatAmount != "20" {
				t.Fatalf("expected fiat_currency=USD and fiat_amount=20 in webhook payload, got %+v", env.Data)
			}
		}
	}
	if !foundGoodPaid {
		t.Fatalf("expected order.paid webhook delivery for ord_good")
	}
}

type fakeSolanaFinalityScanner struct {
	finalized bool
	slot      uint64
}

func (f *fakeSolanaFinalityScanner) ChainID() string { return "solana" }
func (f *fakeSolanaFinalityScanner) GetLatestBlock(context.Context) (uint64, error) {
	return f.slot + 60, nil
}
func (f *fakeSolanaFinalityScanner) ScanBlockRange(context.Context, uint64, uint64, []string) ([]domain.TransferEvent, error) {
	return nil, nil
}
func (f *fakeSolanaFinalityScanner) GetTxStatus(context.Context, string) (uint64, string, bool, error) {
	return f.slot, "", false, nil
}
func (f *fakeSolanaFinalityScanner) GetTxFinality(context.Context, string) (uint64, string, bool, bool, error) {
	return f.slot, "", false, f.finalized, nil
}

func TestSettlement_SolanaRequiresExplicitFinalizedStatus(t *testing.T) {
	ctx := context.Background()
	st, err := sqlite.Open(ctx, filepath.Join(t.TempDir(), "settle_sol_finality.db"))
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.Migrate(ctx); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	now := time.Now().UTC()
	proj := &domain.Project{
		ID: "p_sol", TenantID: "default", Name: "SolShop", APIKey: "uh_live_sol", APISecretEnc: "enc",
		OrderTTLSeconds: 1800, GracePeriodSeconds: 1800, CreatedAt: now,
	}
	if err := st.CreateProject(ctx, proj); err != nil {
		t.Fatalf("create project: %v", err)
	}

	solAddr := "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU"
	ord := &domain.Order{
		ID: "ord_sol_1", TenantID: "default", ProjectID: proj.ID, MerchantOrderID: "SOL-1", CheckoutToken: "chk_sol_1",
		FiatCurrency: "USD", FiatAmount: decimal.NewFromInt(10), LockedRate: decimal.NewFromInt(1),
		Chain: "solana", Asset: "USDC", ReceiveAddress: solAddr, ExpectedAmount: decimal.RequireFromString("10.0042"),
		PaidAmount: decimal.Zero, RequiredConfirmations: 32, Status: domain.OrderStatusPending, Version: 1,
		ExpiresAt: now.Add(30 * time.Minute), GraceUntil: now.Add(60 * time.Minute), CreatedAt: now, UpdatedAt: now,
	}
	if err := st.CreateOrder(ctx, ord); err != nil {
		t.Fatalf("create order: %v", err)
	}

	svc := NewService(st, nil)
	// Even if latestSlot is 60 slots ahead (> 32), initial confirmed-level ingestion MUST NOT settle Solana orders.
	if err := svc.HandleTransferEvents(ctx, "solana", 300060, []domain.TransferEvent{{
		Chain: "solana", Asset: "USDC", TxHash: "sig_sol_finality_test", LogIndex: 1, BlockNumber: 300000,
		FromAddress: "3yFwqXBfZY4jBVUafQ1YEXw189y2dN3V5KQq9uzBDycu", ToAddress: solAddr, AmountRaw: "10004200", Decimals: 6,
	}}); err != nil {
		t.Fatalf("handle events: %v", err)
	}
	got, err := st.GetOrderByID(ctx, "default", ord.ID)
	if err != nil {
		t.Fatalf("get order: %v", err)
	}
	if got.Status == domain.OrderStatusPaid {
		t.Fatalf("expected Solana order to remain unfinalized after initial confirmed scan, got %s", got.Status)
	}

	// AdvanceConfirmations with finalized=false MUST keep order confirming even though slot diff is 60 >= 32.
	sc := &fakeSolanaFinalityScanner{slot: 300000, finalized: false}
	if err := svc.AdvanceConfirmations(ctx, "solana", 300060, sc); err != nil {
		t.Fatalf("advance confirmations (not finalized): %v", err)
	}
	got, _ = st.GetOrderByID(ctx, "default", ord.ID)
	if got.Status == domain.OrderStatusPaid {
		t.Fatalf("expected Solana order to stay confirming while finalized=false, got %s", got.Status)
	}

	// Once Solana consensus reports confirmationStatus == "finalized", order settles to paid immediately.
	sc.finalized = true
	if err := svc.AdvanceConfirmations(ctx, "solana", 300060, sc); err != nil {
		t.Fatalf("advance confirmations (finalized): %v", err)
	}
	got, _ = st.GetOrderByID(ctx, "default", ord.ID)
	if got.Status != domain.OrderStatusPaid {
		t.Fatalf("expected Solana order to settle to paid once finalized=true, got %s", got.Status)
	}
}
