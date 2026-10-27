-- Append-only linkage from a stockout route to a pending order, then to its fulfilled sale.
-- This migration creates evidence relations only; financial attribution remains held for review.
CREATE TABLE IF NOT EXISTS stockout_route_order_intents (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES stockout_referral_routes(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  original_product_id TEXT NOT NULL REFERENCES products(id),
  original_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (original_product_id <> receiving_product_id),
  CHECK (original_merchant_id <> receiving_merchant_id)
);

CREATE INDEX IF NOT EXISTS idx_stockout_route_intents_route
  ON stockout_route_order_intents(route_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_intent_verified_insert
BEFORE INSERT ON stockout_route_order_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN orders o ON o.id = NEW.order_id
  JOIN products p ON p.id = o.product_id
  JOIN canonical_product_identities c ON c.id = NEW.canonical_product_id
  WHERE r.id = NEW.route_id
    AND r.route_status IN ('restock_notified','listing_hidden')
    AND r.original_product_id = NEW.original_product_id
    AND r.original_merchant_id = NEW.original_merchant_id
    AND r.receiving_product_id = NEW.receiving_product_id
    AND r.receiving_merchant_id = NEW.receiving_merchant_id
    AND r.canonical_product_id = NEW.canonical_product_id
    AND r.manufacturing_year = NEW.manufacturing_year
    AND o.status = 'pending'
    AND o.idempotency_key = NEW.idempotency_key
    AND o.product_id = NEW.receiving_product_id
    AND o.merchant_id = NEW.receiving_merchant_id
    AND o.canonical_product_id = NEW.canonical_product_id
    AND p.owner_id = NEW.receiving_merchant_id
    AND p.canonical_product_id = NEW.canonical_product_id
    AND p.status = 'active'
    AND p.deleted_at IS NULL
    AND c.verification_status = 'verified'
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route intent requires a matching pending order and verified route');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_intent_immutable
BEFORE UPDATE ON stockout_route_order_intents
WHEN NEW.id IS NOT OLD.id
  OR NEW.route_id IS NOT OLD.route_id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.original_product_id IS NOT OLD.original_product_id
  OR NEW.original_merchant_id IS NOT OLD.original_merchant_id
  OR NEW.receiving_product_id IS NOT OLD.receiving_product_id
  OR NEW.receiving_merchant_id IS NOT OLD.receiving_merchant_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.manufacturing_year IS NOT OLD.manufacturing_year
  OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'stockout route order intent is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_intent_no_delete
BEFORE DELETE ON stockout_route_order_intents
BEGIN
  SELECT RAISE(ABORT, 'stockout route order intents are append-only');
END;

CREATE TABLE IF NOT EXISTS stockout_route_fulfilled_evidence (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES stockout_referral_routes(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id),
  route_intent_id TEXT NOT NULL UNIQUE REFERENCES stockout_route_order_intents(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  evidence_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_stockout_route_fulfilled_evidence_route
  ON stockout_route_fulfilled_evidence(route_id, evidence_at);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_fulfilled_evidence_valid_insert
BEFORE INSERT ON stockout_route_fulfilled_evidence
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_route_order_intents i
  JOIN stockout_referral_routes r ON r.id = i.route_id
  JOIN orders o ON o.id = i.order_id
  JOIN commission_allocations a ON a.order_id = o.id
  JOIN products p ON p.id = o.product_id
  JOIN canonical_product_identities c ON c.id = i.canonical_product_id
  WHERE i.id = NEW.route_intent_id
    AND i.route_id = NEW.route_id
    AND i.order_id = NEW.order_id
    AND r.id = NEW.route_id
    AND o.status = 'fulfilled'
    AND o.product_id = i.receiving_product_id
    AND o.merchant_id = i.receiving_merchant_id
    AND o.canonical_product_id = i.canonical_product_id
    AND a.id = NEW.allocation_id
    AND a.order_id = o.id
    AND p.owner_id = i.receiving_merchant_id
    AND p.canonical_product_id = i.canonical_product_id
    AND c.verification_status = 'verified'
    AND NEW.canonical_product_id = i.canonical_product_id
    AND NEW.receiving_product_id = i.receiving_product_id
    AND NEW.receiving_merchant_id = i.receiving_merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'fulfilled route evidence requires matching fulfilled order and allocation');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_fulfilled_evidence_immutable
BEFORE UPDATE ON stockout_route_fulfilled_evidence
BEGIN
  SELECT RAISE(ABORT, 'fulfilled route evidence is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_fulfilled_evidence_no_delete
BEFORE DELETE ON stockout_route_fulfilled_evidence
BEGIN
  SELECT RAISE(ABORT, 'fulfilled route evidence is append-only');
END;
