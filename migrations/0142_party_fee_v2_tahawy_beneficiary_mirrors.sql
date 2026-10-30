-- Phase 2F: beneficiary-level TAHAWY mirrors for v2 rewards and surplus.
-- Amounts are derived from source minor-unit rows at exactly 100,000,000 TAHAWY
-- per minor unit. No conversion, payout, or wallet credit is performed here.

ALTER TABLE association_reward_tahawy_v2
  ADD COLUMN source_reward_id TEXT REFERENCES association_pool_rewards_v2(id);

CREATE TRIGGER trg_association_reward_tahawy_v2_requires_minor_source
BEFORE INSERT ON association_reward_tahawy_v2
WHEN NEW.source_reward_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM association_pool_rewards_v2 r
  WHERE r.id=NEW.source_reward_id
    AND r.allocation_id=NEW.allocation_id
    AND r.order_id=NEW.order_id
    AND r.merchant_id=NEW.merchant_id
    AND r.matched_product_id=NEW.matched_product_id
    AND r.currency=NEW.currency
    AND NEW.amount_tahawy=CAST(r.amount_minor AS TEXT)||'00000000'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 Association TAHAWY reward must exactly mirror its minor-unit reward');
END;

CREATE TABLE referral_tree_reward_tahawy_v2 (
  id TEXT PRIMARY KEY,
  source_reward_id TEXT NOT NULL UNIQUE REFERENCES referral_tree_rewards_v2(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations_v2(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  beneficiary_user_id TEXT NOT NULL REFERENCES users(id),
  amount_tahawy TEXT NOT NULL CHECK (length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*'),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL CHECK (rule_version='referral-tree-v2-parent-half-child'),
  status TEXT NOT NULL DEFAULT 'held' CHECK (status='held'),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_referral_tree_reward_tahawy_v2_beneficiary
  ON referral_tree_reward_tahawy_v2(beneficiary_user_id,status,created_at);

CREATE TRIGGER trg_referral_tree_reward_tahawy_v2_exact_source
BEFORE INSERT ON referral_tree_reward_tahawy_v2
WHEN NOT EXISTS (
  SELECT 1 FROM referral_tree_rewards_v2 r
  WHERE r.id=NEW.source_reward_id
    AND r.allocation_id=NEW.allocation_id
    AND r.order_id=NEW.order_id
    AND r.beneficiary_user_id=NEW.beneficiary_user_id
    AND r.currency=NEW.currency
    AND r.rule_version=NEW.rule_version
    AND NEW.amount_tahawy=CAST(r.amount_minor AS TEXT)||'00000000'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 referral tree TAHAWY reward must exactly mirror its minor-unit reward');
END;

CREATE TRIGGER trg_referral_tree_reward_tahawy_v2_immutable
BEFORE UPDATE ON referral_tree_reward_tahawy_v2
BEGIN SELECT RAISE(ABORT, 'v2 referral tree TAHAWY reward facts are immutable'); END;
CREATE TRIGGER trg_referral_tree_reward_tahawy_v2_no_delete
BEFORE DELETE ON referral_tree_reward_tahawy_v2
BEGIN SELECT RAISE(ABORT, 'v2 referral tree TAHAWY rewards are append-only'); END;

CREATE TABLE transaction_referral_reward_tahawy_v2 (
  id TEXT PRIMARY KEY,
  source_reward_id TEXT NOT NULL UNIQUE REFERENCES transaction_referral_rewards_v2(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations_v2(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  beneficiary_merchant_id TEXT NOT NULL REFERENCES users(id),
  amount_tahawy TEXT NOT NULL CHECK (length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*'),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL CHECK (rule_version='transaction-referral-v2-equal-route-merchants'),
  status TEXT NOT NULL DEFAULT 'held' CHECK (status='held'),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_transaction_referral_reward_tahawy_v2_beneficiary
  ON transaction_referral_reward_tahawy_v2(beneficiary_merchant_id,status,created_at);

CREATE TRIGGER trg_transaction_referral_reward_tahawy_v2_exact_source
BEFORE INSERT ON transaction_referral_reward_tahawy_v2
WHEN NOT EXISTS (
  SELECT 1 FROM transaction_referral_rewards_v2 r
  WHERE r.id=NEW.source_reward_id
    AND r.allocation_id=NEW.allocation_id
    AND r.order_id=NEW.order_id
    AND r.beneficiary_merchant_id=NEW.beneficiary_merchant_id
    AND r.currency=NEW.currency
    AND r.rule_version=NEW.rule_version
    AND NEW.amount_tahawy=CAST(r.amount_minor AS TEXT)||'00000000'
)
BEGIN
  SELECT RAISE(ABORT, 'v2 transaction referral TAHAWY reward must exactly mirror its minor-unit reward');
END;

CREATE TRIGGER trg_transaction_referral_reward_tahawy_v2_immutable
BEFORE UPDATE ON transaction_referral_reward_tahawy_v2
BEGIN SELECT RAISE(ABORT, 'v2 transaction referral TAHAWY reward facts are immutable'); END;
CREATE TRIGGER trg_transaction_referral_reward_tahawy_v2_no_delete
BEFORE DELETE ON transaction_referral_reward_tahawy_v2
BEGIN SELECT RAISE(ABORT, 'v2 transaction referral TAHAWY rewards are append-only'); END;

ALTER TABLE budget_surplus_tahawy_entries_v2
  ADD COLUMN source_surplus_id TEXT REFERENCES budget_surplus_entries_v2(id);

CREATE TRIGGER trg_budget_surplus_tahawy_entries_v2_exact_source
BEFORE INSERT ON budget_surplus_tahawy_entries_v2
WHEN NEW.source_surplus_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM budget_surplus_entries_v2 s
  WHERE s.id=NEW.source_surplus_id
    AND s.allocation_id=NEW.allocation_id
    AND s.currency=NEW.currency
    AND NEW.amount_tahawy=CAST(s.amount_minor AS TEXT)||'00000000'
    AND (
      (NEW.component_key='referral_tree' AND s.bucket_key='referral')
      OR (NEW.component_key='transaction_referral' AND s.bucket_key='referral')
      OR (NEW.component_key='association' AND s.bucket_key='association')
      OR (NEW.component_key IN ('project','other') AND s.bucket_key='other')
    )
)
BEGIN
  SELECT RAISE(ABORT, 'v2 TAHAWY Budget Surplus entry must exactly mirror its minor-unit source entry');
END;

CREATE TRIGGER trg_association_reward_tahawy_v2_no_payout_insert
BEFORE INSERT ON association_reward_tahawy_v2
WHEN NEW.status<>'held'
BEGIN SELECT RAISE(ABORT, 'v2 Association TAHAWY rewards remain held'); END;
CREATE TRIGGER trg_association_reward_tahawy_v2_no_payout_update
BEFORE UPDATE OF status ON association_reward_tahawy_v2
WHEN NEW.status<>'held'
BEGIN SELECT RAISE(ABORT, 'v2 Association TAHAWY rewards remain held'); END;
