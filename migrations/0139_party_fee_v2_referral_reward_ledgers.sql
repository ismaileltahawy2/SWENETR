-- Phase 2C: held-only v2 referral reward ledgers.
-- The schema intentionally mirrors the audited v1 entitlement facts while
-- referencing only v2 allocations and v2 component pools. No payout writer is added.

CREATE TABLE referral_tree_rewards_v2 (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations_v2(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  beneficiary_user_id TEXT NOT NULL REFERENCES users(id),
  child_user_id TEXT NOT NULL REFERENCES users(id),
  source_edge_id TEXT NOT NULL REFERENCES referral_tree_edges(id),
  depth_from_root INTEGER NOT NULL CHECK (typeof(depth_from_root)='integer' AND depth_from_root>=0),
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor)='integer' AND amount_minor>0 AND amount_minor<=9007199254740991),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL CHECK (rule_version='referral-tree-v2-parent-half-child'),
  ancestry_snapshot TEXT NOT NULL,
  attribution_evidence TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status='held'),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id,beneficiary_user_id)
);

CREATE INDEX idx_referral_tree_rewards_v2_beneficiary
  ON referral_tree_rewards_v2(beneficiary_user_id,status,created_at);
CREATE INDEX idx_referral_tree_rewards_v2_allocation
  ON referral_tree_rewards_v2(allocation_id);

CREATE TRIGGER trg_referral_tree_rewards_v2_identity_guard
BEFORE INSERT ON referral_tree_rewards_v2
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  JOIN orders o ON o.id=a.order_id
  JOIN referral_tree_edges e ON e.id=NEW.source_edge_id
  WHERE a.id=NEW.allocation_id AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND e.parent_user_id=NEW.beneficiary_user_id
    AND e.child_user_id=NEW.child_user_id
    AND e.status='verified'
    AND e.rule_version='referral-tree-v1-parent-half-child'
    AND NEW.beneficiary_user_id<>NEW.child_user_id
    AND length(trim(NEW.ancestry_snapshot))>0
    AND length(trim(NEW.attribution_evidence))>0
)
BEGIN
  SELECT RAISE(ABORT, 'v2 referral tree reward requires a verified matching ancestry edge and allocation');
END;

CREATE TRIGGER trg_referral_tree_rewards_v2_component_cap
BEFORE INSERT ON referral_tree_rewards_v2
WHEN
  COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
  + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
  + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
  OR
  COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + NEW.amount_minor > COALESCE((SELECT referral_tree_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'v2 referral tree rewards exceed the tree or aggregate referral component');
END;

CREATE TRIGGER trg_referral_tree_rewards_v2_facts_immutable
BEFORE UPDATE OF allocation_id,order_id,beneficiary_user_id,child_user_id,source_edge_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,created_at
ON referral_tree_rewards_v2
BEGIN SELECT RAISE(ABORT, 'v2 referral tree reward facts are immutable'); END;
CREATE TRIGGER trg_referral_tree_rewards_v2_no_delete
BEFORE DELETE ON referral_tree_rewards_v2
BEGIN SELECT RAISE(ABORT, 'v2 referral tree rewards are append-only'); END;
CREATE TRIGGER trg_referral_tree_rewards_v2_no_payout_update
BEFORE UPDATE OF status ON referral_tree_rewards_v2
WHEN NEW.status<>'held'
BEGIN SELECT RAISE(ABORT, 'v2 referral tree payout remains disabled pending reconciliation'); END;

CREATE TABLE transaction_referral_rewards_v2 (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations_v2(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  beneficiary_merchant_id TEXT NOT NULL REFERENCES users(id),
  referred_to_merchant_id TEXT NOT NULL REFERENCES users(id),
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor)='integer' AND amount_minor>0 AND amount_minor<=9007199254740991),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL CHECK (rule_version='transaction-referral-v2-equal-route-merchants'),
  eligibility_snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status='held'),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id,beneficiary_merchant_id)
);

CREATE INDEX idx_transaction_referral_rewards_v2_beneficiary
  ON transaction_referral_rewards_v2(beneficiary_merchant_id,status,created_at);
CREATE INDEX idx_transaction_referral_rewards_v2_allocation
  ON transaction_referral_rewards_v2(allocation_id);

CREATE TRIGGER trg_transaction_referral_rewards_v2_identity_guard
BEFORE INSERT ON transaction_referral_rewards_v2
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  JOIN orders o ON o.id=a.order_id
  WHERE a.id=NEW.allocation_id AND a.order_id=NEW.order_id
    AND a.currency=NEW.currency
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND NEW.beneficiary_merchant_id<>NEW.referred_to_merchant_id
    AND length(trim(NEW.eligibility_snapshot))>0
)
BEGIN
  SELECT RAISE(ABORT, 'v2 transaction referral reward must match its allocation and distinct merchants');
END;

CREATE TRIGGER trg_transaction_referral_rewards_v2_component_cap
BEFORE INSERT ON transaction_referral_rewards_v2
WHEN
  COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
  + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
  + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
  OR
  COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + NEW.amount_minor > COALESCE((SELECT transaction_referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'v2 transaction referral rewards exceed the transaction or aggregate referral component');
END;

CREATE TRIGGER trg_transaction_referral_rewards_v2_facts_immutable
BEFORE UPDATE OF allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,created_at
ON transaction_referral_rewards_v2
BEGIN SELECT RAISE(ABORT, 'v2 transaction referral reward facts are immutable'); END;
CREATE TRIGGER trg_transaction_referral_rewards_v2_no_delete
BEFORE DELETE ON transaction_referral_rewards_v2
BEGIN SELECT RAISE(ABORT, 'v2 transaction referral rewards are append-only'); END;
CREATE TRIGGER trg_transaction_referral_rewards_v2_no_payout_update
BEFORE UPDATE OF status ON transaction_referral_rewards_v2
WHEN NEW.status<>'held'
BEGIN SELECT RAISE(ABORT, 'v2 transaction referral payout remains disabled pending reconciliation'); END;

-- Reassert aggregate referral-pool caps from the reverse reserve/surplus write paths.
CREATE TRIGGER trg_commission_reserves_v2_referral_reward_cap
BEFORE INSERT ON commission_reserves_v2
WHEN NEW.bucket_key='referral'
 AND COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
   + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
   + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
   + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
   + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'v2 referral rewards and reserves exceed aggregate referral share'); END;

CREATE TRIGGER trg_budget_surplus_entries_v2_referral_reward_cap
BEFORE INSERT ON budget_surplus_entries_v2
WHEN NEW.bucket_key='referral'
 AND COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
   + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
   + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
   + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
   + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'v2 referral rewards and surplus exceed aggregate referral share'); END;
