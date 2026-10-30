-- Phase 2A: exact TAHAWY component accruals for the isolated party-fee v2 parent.
-- These ledgers remain held-only and are not connected to fulfillment or payout.

ALTER TABLE commission_allocations_v2 ADD COLUMN project_share_tahawy TEXT
  CHECK (project_share_tahawy IS NULL OR (length(project_share_tahawy)>0 AND project_share_tahawy NOT GLOB '*[^0-9]*'));
ALTER TABLE commission_allocations_v2 ADD COLUMN referral_tree_share_tahawy TEXT
  CHECK (referral_tree_share_tahawy IS NULL OR (length(referral_tree_share_tahawy)>0 AND referral_tree_share_tahawy NOT GLOB '*[^0-9]*'));
ALTER TABLE commission_allocations_v2 ADD COLUMN transaction_referral_share_tahawy TEXT
  CHECK (transaction_referral_share_tahawy IS NULL OR (length(transaction_referral_share_tahawy)>0 AND transaction_referral_share_tahawy NOT GLOB '*[^0-9]*'));
ALTER TABLE commission_allocations_v2 ADD COLUMN association_share_tahawy TEXT
  CHECK (association_share_tahawy IS NULL OR (length(association_share_tahawy)>0 AND association_share_tahawy NOT GLOB '*[^0-9]*'));

CREATE TRIGGER trg_commission_allocations_v2_tahawy_snapshot_complete
BEFORE INSERT ON commission_allocations_v2
WHEN NEW.project_share_tahawy IS NULL
  OR NEW.referral_tree_share_tahawy IS NULL
  OR NEW.transaction_referral_share_tahawy IS NULL
  OR NEW.association_share_tahawy IS NULL
BEGIN
  SELECT RAISE(ABORT, 'v2 allocation requires all exact TAHAWY component snapshots');
END;

CREATE TRIGGER trg_commission_allocations_v2_tahawy_immutable
BEFORE UPDATE OF project_share_tahawy,referral_tree_share_tahawy,
  transaction_referral_share_tahawy,association_share_tahawy
ON commission_allocations_v2
BEGIN
  SELECT RAISE(ABORT, 'v2 allocation TAHAWY component snapshots are immutable');
END;

CREATE TABLE commission_component_accruals_v2 (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations_v2(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  component_key TEXT NOT NULL CHECK (component_key IN ('project','referral_tree','transaction_referral','association')),
  amount_tahawy TEXT NOT NULL CHECK (length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*'),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL CHECK (rule_version='commission-split-v2-50-20-20-10'),
  status TEXT NOT NULL DEFAULT 'held' CHECK (status='held'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id,component_key)
);

CREATE INDEX idx_commission_component_accruals_v2_status
  ON commission_component_accruals_v2(status,component_key,created_at);

CREATE TRIGGER trg_commission_component_accruals_v2_matches_snapshot
BEFORE INSERT ON commission_component_accruals_v2
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency
    AND a.rule_version=NEW.rule_version
    AND CASE NEW.component_key
      WHEN 'project' THEN a.project_share_tahawy
      WHEN 'referral_tree' THEN a.referral_tree_share_tahawy
      WHEN 'transaction_referral' THEN a.transaction_referral_share_tahawy
      WHEN 'association' THEN a.association_share_tahawy
      ELSE NULL
    END=NEW.amount_tahawy
)
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY component accrual must match its immutable allocation snapshot');
END;

CREATE TRIGGER trg_commission_component_accruals_v2_facts_immutable
BEFORE UPDATE OF allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,idempotency_key,created_at
ON commission_component_accruals_v2
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY component accrual facts are immutable');
END;

CREATE TRIGGER trg_commission_component_accruals_v2_no_delete
BEFORE DELETE ON commission_component_accruals_v2
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY component accruals are append-only');
END;

CREATE TRIGGER trg_commission_component_accruals_v2_no_payout_insert
BEFORE INSERT ON commission_component_accruals_v2
WHEN NEW.status<>'held'
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY accruals remain held pending reconciliation and authorization');
END;

CREATE TRIGGER trg_commission_component_accruals_v2_no_payout_update
BEFORE UPDATE OF status ON commission_component_accruals_v2
WHEN NEW.status<>'held'
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY accruals remain held pending reconciliation and authorization');
END;

CREATE TABLE budget_surplus_tahawy_entries_v2 (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations_v2(id),
  component_key TEXT NOT NULL CHECK (component_key IN ('project','referral_tree','transaction_referral','association','other')),
  amount_tahawy TEXT NOT NULL CHECK (length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*'),
  currency TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('confirmed_unearned','fractional_settlement_remainder','reviewed_correction')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id,component_key,reason)
);

CREATE INDEX idx_budget_surplus_tahawy_v2_currency
  ON budget_surplus_tahawy_entries_v2(currency,component_key,created_at);

CREATE TRIGGER trg_budget_surplus_tahawy_v2_currency_matches
BEFORE INSERT ON budget_surplus_tahawy_entries_v2
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY surplus currency must match its allocation');
END;

CREATE TRIGGER trg_budget_surplus_tahawy_v2_immutable
BEFORE UPDATE ON budget_surplus_tahawy_entries_v2
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY surplus entries are immutable');
END;

CREATE TRIGGER trg_budget_surplus_tahawy_v2_no_delete
BEFORE DELETE ON budget_surplus_tahawy_entries_v2
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY surplus entries are append-only');
END;


CREATE TABLE association_reward_tahawy_v2 (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations_v2(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  merchant_id TEXT NOT NULL REFERENCES users(id),
  matched_product_id TEXT NOT NULL REFERENCES products(id),
  amount_tahawy TEXT NOT NULL CHECK (length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*'),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL CHECK (rule_version='commission-split-v2-50-20-20-10'),
  eligibility_snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status='held'),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id,merchant_id)
);

CREATE INDEX idx_association_reward_tahawy_v2_merchant
  ON association_reward_tahawy_v2(merchant_id,status,created_at);
CREATE INDEX idx_association_reward_tahawy_v2_allocation
  ON association_reward_tahawy_v2(allocation_id);

CREATE TRIGGER trg_association_reward_tahawy_v2_allocation_matches
BEFORE INSERT ON association_reward_tahawy_v2
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  WHERE a.id=NEW.allocation_id AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency AND a.rule_version=NEW.rule_version
    AND a.association_share_tahawy IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY Association reward must match a v2 allocation');
END;

CREATE TRIGGER trg_association_reward_tahawy_v2_eligibility_guard
BEFORE INSERT ON association_reward_tahawy_v2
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
  SELECT RAISE(ABORT, 'v2 TAHAWY Association reward requires three fulfilled sales of the exact verified product identity');
END;

CREATE TRIGGER trg_association_reward_tahawy_v2_facts_immutable
BEFORE UPDATE OF allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot,created_at
ON association_reward_tahawy_v2
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY Association reward facts are immutable');
END;

CREATE TRIGGER trg_association_reward_tahawy_v2_no_delete
BEFORE DELETE ON association_reward_tahawy_v2
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY Association rewards are append-only');
END;

CREATE TRIGGER trg_association_reward_tahawy_v2_no_payout_update
BEFORE UPDATE OF status ON association_reward_tahawy_v2
WHEN NEW.status<>'held'
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY Association payouts remain disabled pending reconciliation');
END;
