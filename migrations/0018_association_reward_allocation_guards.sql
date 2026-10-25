-- Association rewards must belong to the exact allocation/order and verified matching product.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_matches_eligible_allocation
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id = a.order_id
  JOIN products p ON p.id = NEW.matched_product_id
  JOIN merchant_association_memberships m ON m.merchant_id = NEW.merchant_id
  JOIN canonical_product_identities c ON c.id = p.canonical_product_id
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
    AND a.status NOT IN ('cancelled','reversed','paid')
    AND o.status = 'fulfilled'
    AND o.commission_status = 'eligible'
    AND o.merchant_id <> NEW.merchant_id
    AND o.canonical_product_id IS NOT NULL
    AND p.owner_id = NEW.merchant_id
    AND p.canonical_product_id = o.canonical_product_id
    AND p.status = 'active'
    AND p.deleted_at IS NULL
    AND m.status = 'active'
    AND c.verification_status = 'verified'
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward does not match the eligible allocation and verified product');
END;

-- Rewards plus previously recorded rewards cannot exceed the Association pool share.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_within_pool_share
BEFORE INSERT ON association_pool_rewards
WHEN NEW.amount_minor + COALESCE((
  SELECT SUM(reward.amount_minor)
  FROM association_pool_rewards reward
  WHERE reward.allocation_id = NEW.allocation_id
), 0) + COALESCE((
  SELECT SUM(reserve.amount_minor)
  FROM commission_reserves reserve
  WHERE reserve.allocation_id = NEW.allocation_id
    AND reserve.bucket_key = 'association'
), 0) > COALESCE((
  SELECT association_pool_minor
  FROM commission_allocations
  WHERE id = NEW.allocation_id
), -1)
BEGIN
  SELECT RAISE(ABORT, 'Association rewards exceed the allocation pool share');
END;
