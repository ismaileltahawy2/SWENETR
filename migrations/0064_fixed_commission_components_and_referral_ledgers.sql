-- Additive schema for the owner-approved fixed 50/20/20/10 commission policy.
-- Existing 50/40/10 rows remain historical facts; never rewrite past allocations.
-- New order handlers must populate both referral subcomponents so their sum equals
-- the legacy aggregate referral_share_minor used by existing conservation guards.
ALTER TABLE commission_allocations ADD COLUMN referral_tree_share_minor INTEGER NOT NULL DEFAULT 0 CHECK (referral_tree_share_minor >= 0);
ALTER TABLE commission_allocations ADD COLUMN transaction_referral_share_minor INTEGER NOT NULL DEFAULT 0 CHECK (transaction_referral_share_minor >= 0);
ALTER TABLE commission_allocations ADD COLUMN commission_tahawy TEXT;
ALTER TABLE commission_allocations ADD COLUMN project_share_tahawy TEXT;
ALTER TABLE commission_allocations ADD COLUMN referral_tree_share_tahawy TEXT;
ALTER TABLE commission_allocations ADD COLUMN transaction_referral_share_tahawy TEXT;
ALTER TABLE commission_allocations ADD COLUMN association_share_tahawy TEXT;
ALTER TABLE commission_allocations ADD COLUMN tahawy_rule_version TEXT;

CREATE TRIGGER IF NOT EXISTS trg_commission_v2_referral_components_match
BEFORE INSERT ON commission_allocations
WHEN NEW.rule_version = 'commission-split-v2-50-20-20-10'
 AND NEW.referral_tree_share_minor + NEW.transaction_referral_share_minor <> NEW.referral_share_minor
BEGIN
  SELECT RAISE(ABORT, '50/20/20/10 referral subcomponents must sum to aggregate referral share');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_v2_referral_components_immutable
BEFORE UPDATE OF referral_tree_share_minor, transaction_referral_share_minor,
  commission_tahawy, project_share_tahawy, referral_tree_share_tahawy,
  transaction_referral_share_tahawy, association_share_tahawy, tahawy_rule_version
ON commission_allocations
BEGIN
  SELECT RAISE(ABORT, 'commission subcomponents and TAHAWY snapshots are immutable');
END;

CREATE TABLE IF NOT EXISTS referral_tree_rewards (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  beneficiary_user_id TEXT NOT NULL REFERENCES users(id),
  child_user_id TEXT NOT NULL REFERENCES users(id),
  depth_from_root INTEGER NOT NULL CHECK (depth_from_root >= 0),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  ancestry_snapshot TEXT NOT NULL,
  attribution_evidence TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held'
    CHECK (status IN ('held','eligible','payable','paid','cancelled','reversed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id, beneficiary_user_id)
);
CREATE INDEX IF NOT EXISTS idx_referral_tree_rewards_beneficiary
  ON referral_tree_rewards(beneficiary_user_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_referral_tree_rewards_allocation
  ON referral_tree_rewards(allocation_id);

CREATE TABLE IF NOT EXISTS transaction_referral_rewards (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  beneficiary_merchant_id TEXT NOT NULL REFERENCES users(id),
  referred_to_merchant_id TEXT NOT NULL REFERENCES users(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  eligibility_snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held'
    CHECK (status IN ('held','eligible','payable','paid','cancelled','reversed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id, beneficiary_merchant_id)
);
CREATE INDEX IF NOT EXISTS idx_transaction_referral_rewards_beneficiary
  ON transaction_referral_rewards(beneficiary_merchant_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_transaction_referral_rewards_allocation
  ON transaction_referral_rewards(allocation_id);

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_financial_facts_immutable
BEFORE UPDATE OF allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,
  amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,created_at
ON referral_tree_rewards
BEGIN SELECT RAISE(ABORT, 'referral tree reward facts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_no_delete
BEFORE DELETE ON referral_tree_rewards
BEGIN SELECT RAISE(ABORT, 'referral tree rewards cannot be deleted; use compensating entries'); END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_facts_immutable
BEFORE UPDATE OF allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
  amount_minor,currency,rule_version,eligibility_snapshot,created_at
ON transaction_referral_rewards
BEGIN SELECT RAISE(ABORT, 'transaction referral reward facts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_no_delete
BEFORE DELETE ON transaction_referral_rewards
BEGIN SELECT RAISE(ABORT, 'transaction referral rewards cannot be deleted; use compensating entries'); END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_currency_matches
BEFORE INSERT ON referral_tree_rewards
WHEN NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency)
BEGIN SELECT RAISE(ABORT, 'referral tree reward currency must match allocation'); END;
CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_currency_matches
BEFORE INSERT ON transaction_referral_rewards
WHEN NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency)
BEGIN SELECT RAISE(ABORT, 'transaction referral reward currency must match allocation'); END;

-- No settlement is enabled by this schema. Rewards default to held and existing
-- payout fail-closed triggers remain authoritative until complete eligibility,
-- reconciliation, access control, and settlement workflows are tested.
