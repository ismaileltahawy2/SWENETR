-- Immutable algorithm-version snapshots for registration-referral weighting.
-- Historical rows retain the algorithm that was active before this rollout (v1).
-- All columns default to v1. Existing rows acquire v1 without UPDATE statements
-- that could trip append-only financial triggers. Current order placement
-- explicitly snapshots v1 (child-double-parent). Fulfillment and settlement
-- writers must copy the exact immutable order snapshot. V2 (parent-double-child)
-- is retained only for historical compatibility; an older worker that omits
-- the version defaults to v1 and must fail closed against an explicit V2 order.
-- Horizontal transaction-referral rows deliberately have no tree-weighting version.
-- New order placement currently writes V1. Explicit V2 values are retained for
-- historical compatibility and may only be processed when copied end-to-end.

ALTER TABLE orders
  ADD COLUMN referral_tree_rule_version TEXT NOT NULL
  DEFAULT 'registration-tree-v1-child-double-parent'
  CHECK (referral_tree_rule_version IN (
    'registration-tree-v1-child-double-parent',
    'registration-tree-v2-parent-double-child'
  ));

ALTER TABLE commission_allocations
  ADD COLUMN referral_tree_rule_version TEXT NOT NULL
  DEFAULT 'registration-tree-v1-child-double-parent'
  CHECK (referral_tree_rule_version IN (
    'registration-tree-v1-child-double-parent',
    'registration-tree-v2-parent-double-child'
  ));

ALTER TABLE referral_tree_rewards
  ADD COLUMN referral_tree_rule_version TEXT NOT NULL
  DEFAULT 'registration-tree-v1-child-double-parent'
  CHECK (referral_tree_rule_version IN (
    'registration-tree-v1-child-double-parent',
    'registration-tree-v2-parent-double-child'
  ));

ALTER TABLE commission_referral_settlements
  ADD COLUMN referral_tree_rule_version TEXT NOT NULL
  DEFAULT 'registration-tree-v1-child-double-parent'
  CHECK (referral_tree_rule_version IN (
    'registration-tree-v1-child-double-parent',
    'registration-tree-v2-parent-double-child'
  ));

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
