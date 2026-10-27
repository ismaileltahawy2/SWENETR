-- Durable, fail-closed stockout referral route records.
-- This ledger records routing decisions only; it does not create financial entitlements.
CREATE TABLE IF NOT EXISTS stockout_referral_routes (
  id TEXT PRIMARY KEY,
  original_product_id TEXT NOT NULL REFERENCES products(id),
  original_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL CHECK (length(trim(manufacturing_year)) BETWEEN 4 AND 10),
  confirmed_fulfilled_sales INTEGER NOT NULL CHECK (confirmed_fulfilled_sales >= 3),
  identity_verified INTEGER NOT NULL CHECK (identity_verified = 1),
  original_stock_at_route INTEGER NOT NULL CHECK (original_stock_at_route = 0),
  attempt_no INTEGER NOT NULL CHECK (attempt_no BETWEEN 1 AND 3),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  route_status TEXT NOT NULL DEFAULT 'created' CHECK (route_status IN ('created','restock_notified','listing_hidden')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (original_product_id, attempt_no),
  CHECK (original_product_id <> receiving_product_id),
  CHECK (original_merchant_id <> receiving_merchant_id)
);

CREATE INDEX IF NOT EXISTS idx_stockout_routes_origin_created
  ON stockout_referral_routes(original_product_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_insert_verified_state
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN products receiver
    ON receiver.id = NEW.receiving_product_id
  WHERE origin.id = NEW.original_product_id
    AND origin.owner_id = NEW.original_merchant_id
    AND origin.stock = 0
    AND origin.status = 'active'
    AND origin.deleted_at IS NULL
    AND origin.canonical_product_id = NEW.canonical_product_id
    AND receiver.owner_id = NEW.receiving_merchant_id
    AND receiver.stock > 0
    AND receiver.status = 'active'
    AND receiver.deleted_at IS NULL
    AND receiver.canonical_product_id = NEW.canonical_product_id
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires verified matching active products and zero origin stock');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_immutable
BEFORE UPDATE ON stockout_referral_routes
WHEN NEW.id <> OLD.id
  OR NEW.original_product_id <> OLD.original_product_id
  OR NEW.original_merchant_id <> OLD.original_merchant_id
  OR NEW.receiving_product_id <> OLD.receiving_product_id
  OR NEW.receiving_merchant_id <> OLD.receiving_merchant_id
  OR NEW.canonical_product_id <> OLD.canonical_product_id
  OR NEW.manufacturing_year <> OLD.manufacturing_year
  OR NEW.confirmed_fulfilled_sales <> OLD.confirmed_fulfilled_sales
  OR NEW.identity_verified <> OLD.identity_verified
  OR NEW.original_stock_at_route <> OLD.original_stock_at_route
  OR NEW.attempt_no <> OLD.attempt_no
  OR NEW.idempotency_key <> OLD.idempotency_key
  OR NEW.created_at <> OLD.created_at
  OR NOT (
    (OLD.route_status = 'created' AND NEW.route_status IN ('created','restock_notified','listing_hidden'))
    OR (OLD.route_status = 'restock_notified' AND NEW.route_status IN ('restock_notified','listing_hidden'))
    OR (OLD.route_status = 'listing_hidden' AND NEW.route_status = 'listing_hidden')
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout route identity is immutable or status transition is invalid');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_no_delete
BEFORE DELETE ON stockout_referral_routes
BEGIN
  SELECT RAISE(ABORT, 'stockout route records are append-only');
END;
