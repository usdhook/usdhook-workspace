-- +goose Up
CREATE INDEX IF NOT EXISTS idx_orders_tenant_paid_at
    ON orders(tenant_id, paid_at DESC, status)
    WHERE paid_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_tenant_project_paid_at
    ON orders(tenant_id, project_id, paid_at DESC, status)
    WHERE paid_at IS NOT NULL;

-- +goose Down
DROP INDEX IF EXISTS idx_orders_tenant_project_paid_at;
DROP INDEX IF EXISTS idx_orders_tenant_paid_at;
