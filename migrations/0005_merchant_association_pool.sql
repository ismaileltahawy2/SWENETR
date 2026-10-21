-- SWENETR Merchant Association Pool foundation. Additive only; not applied to live D1.
CREATE TABLE IF NOT EXISTS merchant_association_memberships (
  merchant_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','withdrawn')),
  policy_version TEXT NOT NULL DEFAULT 'association-v1',
  joined_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Enroll new merchant accounts automatically at database level.
CREATE TRIGGER IF NOT EXISTS trg_association_membership_on_merchant_insert
AFTER INSERT ON users
WHEN NEW.role = 'merchant'
BEGIN
  INSERT OR IGNORE INTO merchant_association_memberships (merchant_id) VALUES (NEW.id);
END;

-- Backfill existing merchant accounts in this database.
INSERT OR IGNORE INTO merchant_association_memberships (merchant_id)
SELECT id FROM users WHERE role = 'merchant';

CREATE TABLE IF NOT EXISTS canonical_product_identities (
  id TEXT PRIMARY KEY,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  variant TEXT NOT NULL DEFAULT '',
  capacity_spec TEXT NOT NULL DEFAULT '',
  memory_spec TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  condition TEXT NOT NULL CHECK (condition IN ('new','used','refurbished','other')),
  region_version TEXT NOT NULL DEFAULT '',
  barcode TEXT NOT NULL DEFAULT '',
  canonical_key TEXT NOT NULL UNIQUE,
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified','verified','held','rejected')),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_product_identity_verification
  ON canonical_product_identities(verification_status, canonical_key);

ALTER TABLE products ADD COLUMN canonical_product_id TEXT REFERENCES canonical_product_identities(id);
CREATE INDEX IF NOT EXISTS idx_products_canonical_identity
  ON products(canonical_product_id, owner_id, status, deleted_at);

ALTER TABLE orders ADD COLUMN canonical_product_id TEXT REFERENCES canonical_product_identities(id);
CREATE INDEX IF NOT EXISTS idx_orders_canonical_identity
  ON orders(canonical_product_id, status, created_at);

CREATE TABLE IF NOT EXISTS commission_allocations (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  currency TEXT NOT NULL,
  gross_minor INTEGER NOT NULL CHECK (gross_minor >= 0),
  commission_minor INTEGER NOT NULL CHECK (commission_minor >= 0),
  project_share_minor INTEGER NOT NULL CHECK (project_share_minor >= 0),
  referral_share_minor INTEGER NOT NULL CHECK (referral_share_minor >= 0),
  association_pool_minor INTEGER NOT NULL CHECK (association_pool_minor >= 0),
  referral_user_id TEXT REFERENCES users(id),
  rule_version TEXT NOT NULL DEFAULT 'commission-split-v1-50-40-10',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','eligible','held','payable','paid','cancelled','reversed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (project_share_minor + referral_share_minor + association_pool_minor = commission_minor),
  CHECK (commission_minor = CAST((gross_minor + 50) / 100 AS INTEGER))
);
CREATE INDEX IF NOT EXISTS idx_commission_allocations_status_created
  ON commission_allocations(status, created_at);

CREATE TABLE IF NOT EXISTS association_pool_rewards (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  merchant_id TEXT NOT NULL REFERENCES users(id),
  matched_product_id TEXT NOT NULL REFERENCES products(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','eligible','held','payable','paid','cancelled','reversed')),
  eligibility_snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (order_id, merchant_id)
);
CREATE INDEX IF NOT EXISTS idx_association_rewards_merchant_status
  ON association_pool_rewards(merchant_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_association_rewards_allocation
  ON association_pool_rewards(allocation_id);

CREATE TABLE IF NOT EXISTS commission_reserves (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  bucket_key TEXT NOT NULL CHECK (bucket_key IN ('referral','association','rounding')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  reason TEXT NOT NULL CHECK (reason IN ('no_verified_referral','no_eligible_merchants','fractional_minor_unit_remainder','held_for_review')),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','released','reversed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id, bucket_key, reason)
);
CREATE INDEX IF NOT EXISTS idx_commission_reserves_status
  ON commission_reserves(status, bucket_key, created_at);

CREATE TABLE IF NOT EXISTS canonical_product_identity_events (
  id TEXT PRIMARY KEY,
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  previous_status TEXT NOT NULL CHECK (previous_status IN ('unverified','verified','held','rejected')),
  new_status TEXT NOT NULL CHECK (new_status IN ('unverified','verified','held','rejected')),
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_product_identity_events_identity
  ON canonical_product_identity_events(canonical_product_id, created_at);

-- Financial integrity guardrails: monetary facts and review evidence are append-only.
-- Status fields may evolve through authorized workflows; amounts/attribution may not be rewritten.
CREATE TRIGGER IF NOT EXISTS trg_identity_review_events_no_update
BEFORE UPDATE ON canonical_product_identity_events
BEGIN
  SELECT RAISE(ABORT, 'canonical product identity review events are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_identity_review_events_no_delete
BEFORE DELETE ON canonical_product_identity_events
BEGIN
  SELECT RAISE(ABORT, 'canonical product identity review events cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_financial_facts_immutable
BEFORE UPDATE OF order_id, idempotency_key, currency, gross_minor, commission_minor,
  project_share_minor, referral_share_minor, association_pool_minor, referral_user_id,
  rule_version, created_at
ON commission_allocations
BEGIN
  SELECT RAISE(ABORT, 'commission allocation financial facts are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_delete
BEFORE DELETE ON commission_allocations
BEGIN
  SELECT RAISE(ABORT, 'commission allocations cannot be deleted; use compensating entries');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_financial_facts_immutable
BEFORE UPDATE OF allocation_id, order_id, merchant_id, matched_product_id, amount_minor,
  currency, eligibility_snapshot, created_at
ON association_pool_rewards
BEGIN
  SELECT RAISE(ABORT, 'Association reward financial facts are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_no_delete
BEFORE DELETE ON association_pool_rewards
BEGIN
  SELECT RAISE(ABORT, 'Association rewards cannot be deleted; use compensating entries');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_financial_facts_immutable
BEFORE UPDATE OF allocation_id, bucket_key, amount_minor, reason, created_at
ON commission_reserves
BEGIN
  SELECT RAISE(ABORT, 'commission reserve financial facts are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_delete
BEFORE DELETE ON commission_reserves
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be deleted; use compensating entries');
END;

-- Fail closed: no payable/paid state is permitted until verified attribution,
-- reconciliation and a payout ledger/workflow are implemented and reviewed.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_payout_insert
BEFORE INSERT ON commission_allocations
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN
  SELECT RAISE(ABORT, 'commission settlement is disabled until verified attribution and payout controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_payout_update
BEFORE UPDATE OF status ON commission_allocations
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN
  SELECT RAISE(ABORT, 'commission settlement is disabled until verified attribution and payout controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_no_payout_insert
BEFORE INSERT ON association_pool_rewards
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN
  SELECT RAISE(ABORT, 'Association rewards remain held until payout controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_rewards_no_payout_update
BEFORE UPDATE OF status ON association_pool_rewards
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN
  SELECT RAISE(ABORT, 'Association rewards remain held until payout controls exist');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_release_insert
BEFORE INSERT ON commission_reserves
WHEN NEW.status = 'released'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be released before verified eligibility and reconciliation');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_release_update
BEFORE UPDATE OF status ON commission_reserves
WHEN NEW.status = 'released'
BEGIN
  SELECT RAISE(ABORT, 'commission reserves cannot be released before verified eligibility and reconciliation');
END;


-- Database-level invariant: an order cannot transition to fulfilled without its
-- immutable commission allocation already being present in the same transaction.
CREATE TRIGGER IF NOT EXISTS trg_fulfilled_order_requires_commission_allocation
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND OLD.status <> 'fulfilled'
  AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders require a commission allocation');
END;
