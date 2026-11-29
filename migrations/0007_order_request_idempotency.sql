-- Client-provided idempotency keys prevent duplicate order placement on retries.
-- Existing historical orders remain valid with NULL keys.
ALTER TABLE orders ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key
  ON orders(idempotency_key)
  WHERE idempotency_key IS NOT NULL;
