-- Product creation retries are bound to one merchant and one exact creation payload.
-- Legacy products keep NULL keys and remain untouched.
ALTER TABLE products
  ADD COLUMN creation_idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_creation_idempotency
  ON products(owner_id,creation_idempotency_key)
  WHERE creation_idempotency_key IS NOT NULL;
