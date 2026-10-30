-- Phase 2E: v2-native stockout routing and fulfilled-sale evidence.
-- Unlike the v1 evidence table, the financial evidence points at v2 allocations.

CREATE TABLE stockout_referral_routes_v2 (
  id TEXT PRIMARY KEY,
  original_product_id TEXT NOT NULL REFERENCES products(id),
  original_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL CHECK (length(trim(manufacturing_year)) BETWEEN 4 AND 10),
  confirmed_fulfilled_sales INTEGER NOT NULL CHECK (confirmed_fulfilled_sales>=3),
  identity_verified INTEGER NOT NULL CHECK (identity_verified=1),
  original_stock_at_route INTEGER NOT NULL CHECK (original_stock_at_route=0),
  attempt_no INTEGER NOT NULL CHECK (attempt_no BETWEEN 1 AND 3),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key))>0),
  route_status TEXT NOT NULL DEFAULT 'created' CHECK (route_status IN ('created','restock_notified','listing_hidden')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (original_product_id,attempt_no),
  CHECK (original_product_id<>receiving_product_id),
  CHECK (original_merchant_id<>receiving_merchant_id)
);

CREATE INDEX idx_stockout_routes_v2_origin_created
  ON stockout_referral_routes_v2(original_product_id,created_at);

CREATE TRIGGER trg_stockout_routes_v2_verified_insert
BEFORE INSERT ON stockout_referral_routes_v2
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN products receiver ON receiver.id=NEW.receiving_product_id
  JOIN canonical_product_identities c ON c.id=NEW.canonical_product_id
  WHERE origin.id=NEW.original_product_id
    AND origin.owner_id=NEW.original_merchant_id
    AND origin.stock=0 AND origin.status='active' AND origin.deleted_at IS NULL
    AND origin.canonical_product_id=NEW.canonical_product_id
    AND receiver.owner_id=NEW.receiving_merchant_id
    AND receiver.stock>0 AND receiver.status='active' AND receiver.deleted_at IS NULL
    AND receiver.canonical_product_id=NEW.canonical_product_id
    AND c.verification_status='verified'
    AND (SELECT COUNT(*) FROM orders completed
      WHERE completed.merchant_id=NEW.original_merchant_id
        AND completed.status='fulfilled'
        AND completed.canonical_product_id=NEW.canonical_product_id)>=3
    AND NEW.confirmed_fulfilled_sales <= (SELECT COUNT(*) FROM orders completed
      WHERE completed.merchant_id=NEW.original_merchant_id
        AND completed.status='fulfilled'
        AND completed.canonical_product_id=NEW.canonical_product_id)
)
BEGIN
  SELECT RAISE(ABORT, 'v2 stockout route requires three real fulfilled sales of the exact verified canonical product');
END;

CREATE TRIGGER trg_stockout_routes_v2_immutable
BEFORE UPDATE ON stockout_referral_routes_v2
WHEN NEW.id IS NOT OLD.id
  OR NEW.original_product_id IS NOT OLD.original_product_id
  OR NEW.original_merchant_id IS NOT OLD.original_merchant_id
  OR NEW.receiving_product_id IS NOT OLD.receiving_product_id
  OR NEW.receiving_merchant_id IS NOT OLD.receiving_merchant_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.manufacturing_year IS NOT OLD.manufacturing_year
  OR NEW.confirmed_fulfilled_sales IS NOT OLD.confirmed_fulfilled_sales
  OR NEW.identity_verified IS NOT OLD.identity_verified
  OR NEW.original_stock_at_route IS NOT OLD.original_stock_at_route
  OR NEW.attempt_no IS NOT OLD.attempt_no
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.created_at IS NOT OLD.created_at
  OR NOT (
    (OLD.route_status='created' AND NEW.route_status IN ('created','restock_notified','listing_hidden'))
    OR (OLD.route_status='restock_notified' AND NEW.route_status IN ('restock_notified','listing_hidden'))
    OR (OLD.route_status='listing_hidden' AND NEW.route_status='listing_hidden')
  )
BEGIN SELECT RAISE(ABORT, 'v2 stockout route facts are immutable or status transition is invalid'); END;
CREATE TRIGGER trg_stockout_routes_v2_no_delete
BEFORE DELETE ON stockout_referral_routes_v2
BEGIN SELECT RAISE(ABORT, 'v2 stockout routes are append-only'); END;

CREATE TABLE stockout_route_order_intents_v2 (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES stockout_referral_routes_v2(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  original_product_id TEXT NOT NULL REFERENCES products(id),
  original_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (original_product_id<>receiving_product_id),
  CHECK (original_merchant_id<>receiving_merchant_id)
);

CREATE TRIGGER trg_stockout_route_order_intents_v2_valid_insert
BEFORE INSERT ON stockout_route_order_intents_v2
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_referral_routes_v2 r
  JOIN orders o ON o.id=NEW.order_id
  JOIN products p ON p.id=o.product_id
  JOIN canonical_product_identities c ON c.id=NEW.canonical_product_id
  WHERE r.id=NEW.route_id
    AND r.route_status IN ('restock_notified','listing_hidden')
    AND r.original_product_id=NEW.original_product_id
    AND r.original_merchant_id=NEW.original_merchant_id
    AND r.receiving_product_id=NEW.receiving_product_id
    AND r.receiving_merchant_id=NEW.receiving_merchant_id
    AND r.canonical_product_id=NEW.canonical_product_id
    AND r.manufacturing_year=NEW.manufacturing_year
    AND o.status='pending'
    AND o.idempotency_key=NEW.idempotency_key
    AND o.product_id=NEW.receiving_product_id
    AND o.merchant_id=NEW.receiving_merchant_id
    AND o.canonical_product_id=NEW.canonical_product_id
    AND p.owner_id=NEW.receiving_merchant_id
    AND p.canonical_product_id=NEW.canonical_product_id
    AND p.status='active' AND p.deleted_at IS NULL
    AND c.verification_status='verified'
)
BEGIN SELECT RAISE(ABORT, 'v2 stockout route intent requires a matching pending order and verified route'); END;

CREATE TRIGGER trg_stockout_route_order_intents_v2_immutable
BEFORE UPDATE ON stockout_route_order_intents_v2
BEGIN SELECT RAISE(ABORT, 'v2 stockout route order intents are immutable'); END;
CREATE TRIGGER trg_stockout_route_order_intents_v2_no_delete
BEFORE DELETE ON stockout_route_order_intents_v2
BEGIN SELECT RAISE(ABORT, 'v2 stockout route order intents are append-only'); END;

CREATE TABLE stockout_route_fulfilled_evidence_v2 (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES stockout_referral_routes_v2(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations_v2(id),
  route_intent_id TEXT NOT NULL UNIQUE REFERENCES stockout_route_order_intents_v2(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  evidence_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_stockout_route_fulfilled_evidence_v2_route
  ON stockout_route_fulfilled_evidence_v2(route_id,evidence_at);

CREATE TRIGGER trg_stockout_route_fulfilled_evidence_v2_valid_insert
BEFORE INSERT ON stockout_route_fulfilled_evidence_v2
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_route_order_intents_v2 i
  JOIN stockout_referral_routes_v2 r ON r.id=i.route_id
  JOIN orders o ON o.id=i.order_id
  JOIN commission_allocations_v2 a ON a.order_id=o.id
  JOIN commission_party_fee_events e ON e.order_id=o.id
  JOIN products p ON p.id=o.product_id
  JOIN canonical_product_identities c ON c.id=i.canonical_product_id
  WHERE i.id=NEW.route_intent_id
    AND i.route_id=NEW.route_id
    AND i.order_id=NEW.order_id
    AND r.id=NEW.route_id
    AND r.route_status IN ('restock_notified','listing_hidden')
    AND o.status='fulfilled'
    AND o.product_id=i.receiving_product_id
    AND o.merchant_id=i.receiving_merchant_id
    AND o.canonical_product_id=i.canonical_product_id
    AND a.id=NEW.allocation_id
    AND a.order_id=o.id
    AND e.order_id=o.id
    AND p.owner_id=i.receiving_merchant_id
    AND p.canonical_product_id=i.canonical_product_id
    AND c.verification_status='verified'
    AND NEW.canonical_product_id=i.canonical_product_id
    AND NEW.receiving_product_id=i.receiving_product_id
    AND NEW.receiving_merchant_id=i.receiving_merchant_id
)
BEGIN SELECT RAISE(ABORT, 'v2 fulfilled route evidence requires matching fulfilled order, fee event, and v2 allocation'); END;

CREATE TRIGGER trg_stockout_route_fulfilled_evidence_v2_immutable
BEFORE UPDATE ON stockout_route_fulfilled_evidence_v2
BEGIN SELECT RAISE(ABORT, 'v2 fulfilled route evidence is immutable'); END;
CREATE TRIGGER trg_stockout_route_fulfilled_evidence_v2_no_delete
BEFORE DELETE ON stockout_route_fulfilled_evidence_v2
BEGIN SELECT RAISE(ABORT, 'v2 fulfilled route evidence is append-only'); END;

ALTER TABLE transaction_referral_rewards_v2
  ADD COLUMN source_route_id TEXT REFERENCES stockout_referral_routes_v2(id);

CREATE TRIGGER trg_transaction_referral_rewards_v2_requires_fulfilled_route
BEFORE INSERT ON transaction_referral_rewards_v2
WHEN NEW.source_route_id IS NULL OR NOT EXISTS (
  SELECT 1
  FROM stockout_route_fulfilled_evidence_v2 e
  JOIN stockout_route_order_intents_v2 i ON i.id=e.route_intent_id
  JOIN stockout_referral_routes_v2 r ON r.id=e.route_id
  WHERE e.route_id=NEW.source_route_id
    AND e.order_id=NEW.order_id
    AND e.allocation_id=NEW.allocation_id
    AND e.receiving_merchant_id=NEW.beneficiary_merchant_id
    AND i.receiving_merchant_id=NEW.beneficiary_merchant_id
    AND r.original_merchant_id=NEW.referred_to_merchant_id
    AND r.route_status IN ('restock_notified','listing_hidden')
)
BEGIN SELECT RAISE(ABORT, 'v2 transaction referral reward requires matching fulfilled stockout route evidence'); END;
