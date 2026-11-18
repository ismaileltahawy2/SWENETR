-- Distinguish historical single-customer-tree allocation from the final
-- dual-role vertical policy without introducing a second settlement route.
-- Existing rows acquire the legacy value; new orders must explicitly snapshot v2.
ALTER TABLE orders
  ADD COLUMN referral_distribution_policy_version TEXT NOT NULL
  DEFAULT 'referral-distribution-v1-customer-tree-channel-fallback'
  CHECK (referral_distribution_policy_version IN (
    'referral-distribution-v1-customer-tree-channel-fallback',
    'referral-distribution-v2-dual-vertical-independent-channels'
  ));

ALTER TABLE commission_allocations
  ADD COLUMN referral_distribution_policy_version TEXT NOT NULL
  DEFAULT 'referral-distribution-v1-customer-tree-channel-fallback'
  CHECK (referral_distribution_policy_version IN (
    'referral-distribution-v1-customer-tree-channel-fallback',
    'referral-distribution-v2-dual-vertical-independent-channels'
  ));

ALTER TABLE commission_referral_settlements
  ADD COLUMN referral_distribution_policy_version TEXT NOT NULL
  DEFAULT 'referral-distribution-v1-customer-tree-channel-fallback'
  CHECK (referral_distribution_policy_version IN (
    'referral-distribution-v1-customer-tree-channel-fallback',
    'referral-distribution-v2-dual-vertical-independent-channels'
  ));

CREATE TRIGGER trg_orders_referral_distribution_policy_immutable
BEFORE UPDATE OF referral_distribution_policy_version ON orders
WHEN NEW.referral_distribution_policy_version IS NOT OLD.referral_distribution_policy_version
BEGIN
  SELECT RAISE(ABORT, 'order referral distribution policy snapshot is immutable');
END;

CREATE TRIGGER trg_allocations_referral_distribution_policy_matches_order
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.id=NEW.order_id
    AND o.referral_distribution_policy_version=NEW.referral_distribution_policy_version
)
BEGIN
  SELECT RAISE(ABORT, 'allocation referral distribution policy must match its order snapshot');
END;

CREATE TRIGGER trg_allocations_referral_distribution_policy_immutable
BEFORE UPDATE OF referral_distribution_policy_version ON commission_allocations
WHEN NEW.referral_distribution_policy_version IS NOT OLD.referral_distribution_policy_version
BEGIN
  SELECT RAISE(ABORT, 'allocation referral distribution policy snapshot is immutable');
END;

CREATE TRIGGER trg_settlement_referral_distribution_policy_matches_source
BEFORE INSERT ON commission_referral_settlements
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.referral_distribution_policy_version=NEW.referral_distribution_policy_version
    AND o.referral_distribution_policy_version=NEW.referral_distribution_policy_version
)
BEGIN
  SELECT RAISE(ABORT, 'settlement referral distribution policy must match order and allocation snapshots');
END;

CREATE TRIGGER trg_settlement_referral_distribution_policy_immutable
BEFORE UPDATE OF referral_distribution_policy_version ON commission_referral_settlements
WHEN NEW.referral_distribution_policy_version IS NOT OLD.referral_distribution_policy_version
BEGIN
  SELECT RAISE(ABORT, 'settlement referral distribution policy snapshot is immutable');
END;
