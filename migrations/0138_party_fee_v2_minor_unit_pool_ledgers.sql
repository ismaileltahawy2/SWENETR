-- Phase 2B: held-only minor-unit reserve, Association, and Budget Surplus ledgers.
-- Referral reward and reserve-reclassification children are added in later phases.
-- No writer is connected; all money movement remains disabled.

CREATE TABLE commission_reserves_v2 (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations_v2(id),
  bucket_key TEXT NOT NULL CHECK (bucket_key IN ('referral','association','rounding')),
  amount_minor INTEGER NOT NULL CHECK (
    typeof(amount_minor)='integer' AND amount_minor>0 AND amount_minor<=9007199254740991
  ),
  currency TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('no_verified_referral','no_eligible_merchants','fractional_minor_unit_remainder','held_for_review')),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status='reserved'),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id,bucket_key,reason)
);

CREATE INDEX idx_commission_reserves_v2_status
  ON commission_reserves_v2(status,bucket_key,created_at);

CREATE TRIGGER trg_commission_reserves_v2_identity_guard
BEFORE INSERT ON commission_reserves_v2
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'v2 reserve must match allocation identity and currency');
END;

CREATE TABLE association_pool_rewards_v2 (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations_v2(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  merchant_id TEXT NOT NULL REFERENCES users(id),
  matched_product_id TEXT NOT NULL REFERENCES products(id),
  amount_minor INTEGER NOT NULL CHECK (
    typeof(amount_minor)='integer' AND amount_minor>0 AND amount_minor<=9007199254740991
  ),
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status='held'),
  eligibility_snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (order_id,merchant_id)
);

CREATE INDEX idx_association_pool_rewards_v2_merchant
  ON association_pool_rewards_v2(merchant_id,status,created_at);
CREATE INDEX idx_association_pool_rewards_v2_allocation
  ON association_pool_rewards_v2(allocation_id);

CREATE TRIGGER trg_association_pool_rewards_v2_allocation_match
BEFORE INSERT ON association_pool_rewards_v2
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  WHERE a.id=NEW.allocation_id AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency AND a.association_pool_minor>0
)
BEGIN
  SELECT RAISE(ABORT, 'v2 Association reward must match its allocation and order');
END;

CREATE TRIGGER trg_association_pool_rewards_v2_exact_identity_eligibility
BEFORE INSERT ON association_pool_rewards_v2
WHEN NOT EXISTS (
  SELECT 1
  FROM merchant_association_memberships m
  JOIN products p ON p.owner_id=m.merchant_id
  JOIN canonical_product_identities c ON c.id=p.canonical_product_id
  JOIN orders o ON o.id=NEW.order_id
  WHERE m.merchant_id=NEW.merchant_id AND m.status='active'
    AND p.id=NEW.matched_product_id AND p.canonical_product_id=o.canonical_product_id
    AND p.status='active' AND p.deleted_at IS NULL
    AND c.verification_status='verified'
    AND m.merchant_id<>o.merchant_id
    AND (SELECT COUNT(*) FROM orders completed
      WHERE completed.merchant_id=m.merchant_id
        AND completed.status='fulfilled'
        AND completed.canonical_product_id=p.canonical_product_id)>=3
)
BEGIN
  SELECT RAISE(ABORT, 'v2 Association reward requires three fulfilled sales of the exact verified product identity');
END;

CREATE TABLE budget_surplus_entries_v2 (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations_v2(id),
  bucket_key TEXT NOT NULL CHECK (bucket_key IN ('referral','association','other')),
  amount_minor INTEGER NOT NULL CHECK (
    typeof(amount_minor)='integer' AND amount_minor>0 AND amount_minor<=9007199254740991
  ),
  currency TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN (
    'no_referral_attribution',
    'no_eligible_merchants',
    'fractional_minor_unit_remainder',
    'unclaimed_commission_share',
    'referral_minor_unit_remainder'
  )),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id,bucket_key)
);

CREATE INDEX idx_budget_surplus_entries_v2_allocation
  ON budget_surplus_entries_v2(allocation_id,bucket_key,created_at);

CREATE TRIGGER trg_budget_surplus_entries_v2_identity_guard
BEFORE INSERT ON budget_surplus_entries_v2
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'v2 Budget Surplus entry must match allocation identity and currency');
END;

CREATE TRIGGER trg_budget_surplus_entries_v2_reason_bucket_guard
BEFORE INSERT ON budget_surplus_entries_v2
WHEN NOT (
  (NEW.bucket_key='referral' AND NEW.reason IN ('no_referral_attribution','referral_minor_unit_remainder'))
  OR (NEW.bucket_key='association' AND NEW.reason IN ('no_eligible_merchants','fractional_minor_unit_remainder'))
  OR (NEW.bucket_key='other' AND NEW.reason='unclaimed_commission_share')
)
BEGIN
  SELECT RAISE(ABORT, 'v2 Budget Surplus reason does not match its source bucket');
END;

CREATE TRIGGER trg_budget_surplus_entries_v2_pool_cap
BEFORE INSERT ON budget_surplus_entries_v2
WHEN
  (NEW.bucket_key='referral' AND
    COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
    + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
    + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
  OR
  (NEW.bucket_key='association' AND
    COALESCE((SELECT SUM(amount_minor) FROM association_pool_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
    + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
    + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
    + NEW.amount_minor > COALESCE((SELECT association_pool_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
  OR
  (NEW.bucket_key='other' AND
    COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='rounding'),0)
    + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='other'),0)
    + NEW.amount_minor > COALESCE((SELECT project_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
BEGIN
  SELECT RAISE(ABORT, 'v2 Budget Surplus entry exceeds its allocation component pool');
END;

CREATE TRIGGER trg_commission_reserves_v2_pool_cap
BEFORE INSERT ON commission_reserves_v2
WHEN
  (NEW.bucket_key='referral' AND
    COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
    + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
    + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
  OR
  (NEW.bucket_key='association' AND
    COALESCE((SELECT SUM(amount_minor) FROM association_pool_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
    + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
    + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
    + NEW.amount_minor > COALESCE((SELECT association_pool_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
  OR
  (NEW.bucket_key='rounding' AND
    COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='rounding'),0)
    + NEW.amount_minor > COALESCE((SELECT project_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
BEGIN
  SELECT RAISE(ABORT, 'v2 reserve exceeds its allocation component pool');
END;

CREATE TRIGGER trg_association_pool_rewards_v2_pool_cap
BEFORE INSERT ON association_pool_rewards_v2
WHEN
  COALESCE((SELECT SUM(amount_minor) FROM association_pool_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
  + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
  + NEW.amount_minor > COALESCE((SELECT association_pool_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'v2 Association reward exceeds remaining Association pool');
END;

CREATE TRIGGER trg_commission_reserves_v2_immutable
BEFORE UPDATE ON commission_reserves_v2
BEGIN SELECT RAISE(ABORT, 'v2 commission reserves are immutable'); END;
CREATE TRIGGER trg_commission_reserves_v2_no_delete
BEFORE DELETE ON commission_reserves_v2
BEGIN SELECT RAISE(ABORT, 'v2 commission reserves are append-only'); END;

CREATE TRIGGER trg_association_pool_rewards_v2_immutable
BEFORE UPDATE ON association_pool_rewards_v2
BEGIN SELECT RAISE(ABORT, 'v2 Association reward facts are immutable'); END;
CREATE TRIGGER trg_association_pool_rewards_v2_no_delete
BEFORE DELETE ON association_pool_rewards_v2
BEGIN SELECT RAISE(ABORT, 'v2 Association rewards are append-only'); END;

CREATE TRIGGER trg_budget_surplus_entries_v2_immutable
BEFORE UPDATE ON budget_surplus_entries_v2
BEGIN SELECT RAISE(ABORT, 'v2 Budget Surplus entries are immutable'); END;
CREATE TRIGGER trg_budget_surplus_entries_v2_no_delete
BEFORE DELETE ON budget_surplus_entries_v2
BEGIN SELECT RAISE(ABORT, 'v2 Budget Surplus entries are append-only'); END;
