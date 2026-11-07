-- Immutable algorithm-version snapshots for registration-referral weighting.
-- Historical rows retain the algorithm that was active before this rollout (v1).
-- New orders default to approved v2. Allocation/reward/settlement rows
-- deliberately default to v1 so an older application instance that omits the
-- new field cannot mislabel v1-computed amounts as v2. The new application must
-- explicitly copy v2 at every financial boundary; a stale writer then fails the
-- order/allocation/source equality triggers instead of committing mislabeled data.
-- Horizontal transaction-referral rows deliberately have no tree-weighting version.

ALTER TABLE orders
  ADD COLUMN referral_tree_rule_version TEXT NOT NULL
  DEFAULT 'registration-tree-v2-parent-double-child'
  CHECK (referral_tree_rule_version IN (
    'registration-tree-v1-child-double-parent',
    'registration-tree-v2-parent-double-child'
  ));

UPDATE orders
SET referral_tree_rule_version='registration-tree-v1-child-double-parent';

ALTER TABLE commission_allocations
  ADD COLUMN referral_tree_rule_version TEXT NOT NULL
  DEFAULT 'registration-tree-v1-child-double-parent'
  CHECK (referral_tree_rule_version IN (
    'registration-tree-v1-child-double-parent',
    'registration-tree-v2-parent-double-child'
  ));

UPDATE commission_allocations
SET referral_tree_rule_version='registration-tree-v1-child-double-parent';

ALTER TABLE referral_tree_rewards
  ADD COLUMN referral_tree_rule_version TEXT NOT NULL
  DEFAULT 'registration-tree-v1-child-double-parent'
  CHECK (referral_tree_rule_version IN (
    'registration-tree-v1-child-double-parent',
    'registration-tree-v2-parent-double-child'
  ));

UPDATE referral_tree_rewards
SET referral_tree_rule_version='registration-tree-v1-child-double-parent';

ALTER TABLE commission_referral_settlements
  ADD COLUMN referral_tree_rule_version TEXT NOT NULL
  DEFAULT 'registration-tree-v1-child-double-parent'
  CHECK (referral_tree_rule_version IN (
    'registration-tree-v1-child-double-parent',
    'registration-tree-v2-parent-double-child'
  ));

UPDATE commission_referral_settlements
SET referral_tree_rule_version='registration-tree-v1-child-double-parent';

-- A new order must use the currently approved v2 algorithm. The UPDATE above
-- is migration-only historical backfill; existing orders are not rewritten.
CREATE TRIGGER trg_orders_registration_tree_rule_version_insert_guard
BEFORE INSERT ON orders
WHEN NEW.referral_tree_rule_version <> 'registration-tree-v2-parent-double-child'
BEGIN
  SELECT RAISE(ABORT, 'new orders must snapshot the current registration tree weighting rule');
END;

CREATE TRIGGER trg_orders_registration_tree_rule_version_immutable
BEFORE UPDATE OF referral_tree_rule_version ON orders
WHEN NEW.referral_tree_rule_version IS NOT OLD.referral_tree_rule_version
BEGIN
  SELECT RAISE(ABORT, 'order registration tree weighting snapshot is immutable');
END;

-- Allocation must copy the exact algorithm version captured when the order
-- was placed. An accepted legacy order remains v1 even if fulfilled after rollout.
CREATE TRIGGER trg_commission_allocation_tree_rule_matches_order
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.referral_tree_rule_version=NEW.referral_tree_rule_version
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation tree weighting version must match its order snapshot');
END;

CREATE TRIGGER trg_commission_allocation_tree_rule_version_immutable
BEFORE UPDATE OF referral_tree_rule_version ON commission_allocations
WHEN NEW.referral_tree_rule_version IS NOT OLD.referral_tree_rule_version
BEGIN
  SELECT RAISE(ABORT, 'commission allocation tree weighting snapshot is immutable');
END;

-- Only registration-tree rewards carry geometric weights. Horizontal merchant
-- referral rewards remain equal-share and are intentionally not versioned here.
CREATE TRIGGER trg_referral_tree_reward_tree_rule_matches_allocation
BEFORE INSERT ON referral_tree_rewards
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.referral_tree_rule_version=NEW.referral_tree_rule_version
)
BEGIN
  SELECT RAISE(ABORT, 'registration tree reward weighting version must match its allocation');
END;

CREATE TRIGGER trg_referral_tree_reward_tree_rule_version_immutable
BEFORE UPDATE OF referral_tree_rule_version ON referral_tree_rewards
WHEN NEW.referral_tree_rule_version IS NOT OLD.referral_tree_rule_version
BEGIN
  SELECT RAISE(ABORT, 'registration tree reward weighting version is immutable');
END;

-- The settlement header freezes the same algorithm version used to derive the
-- beneficiary amounts, including on replay/read-back.
CREATE TRIGGER trg_commission_referral_settlement_tree_rule_matches_source
BEFORE INSERT ON commission_referral_settlements
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND o.referral_tree_rule_version=NEW.referral_tree_rule_version
    AND a.referral_tree_rule_version=NEW.referral_tree_rule_version
)
BEGIN
  SELECT RAISE(ABORT, 'referral settlement weighting version must match order and allocation snapshots');
END;

CREATE TRIGGER trg_commission_referral_settlement_tree_rule_version_immutable
BEFORE UPDATE OF referral_tree_rule_version ON commission_referral_settlements
WHEN NEW.referral_tree_rule_version IS NOT OLD.referral_tree_rule_version
BEGIN
  SELECT RAISE(ABORT, 'referral settlement weighting version is immutable');
END;
