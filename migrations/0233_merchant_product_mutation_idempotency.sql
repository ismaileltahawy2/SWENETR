CREATE TABLE IF NOT EXISTS merchant_product_mutation_events (
  id TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES users(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  idempotency_key TEXT NOT NULL,
  mutation_type TEXT NOT NULL CHECK (mutation_type IN ('update','soft_delete')),
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (merchant_id,idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_merchant_product_mutation_product
  ON merchant_product_mutation_events(product_id,created_at);

CREATE TRIGGER IF NOT EXISTS trg_merchant_product_mutation_events_no_update
BEFORE UPDATE ON merchant_product_mutation_events
BEGIN
  SELECT RAISE(ABORT,'merchant product mutation evidence is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_merchant_product_mutation_events_no_delete
BEFORE DELETE ON merchant_product_mutation_events
BEGIN
  SELECT RAISE(ABORT,'merchant product mutation evidence is immutable');
END;
