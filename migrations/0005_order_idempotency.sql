-- Make order creation safe to retry after network timeouts or duplicate submissions.
-- Existing orders remain valid; NULL keys are allowed for historical rows.
ALTER TABLE orders ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key
  ON orders(idempotency_key)
  WHERE idempotency_key IS NOT NULL;
