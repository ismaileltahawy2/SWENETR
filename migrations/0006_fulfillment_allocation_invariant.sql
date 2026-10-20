-- Guard the order/commission invariant for the Association rollout.
-- Fulfillment must insert its unique allocation first, then transition the order.
-- Any duplicate allocation or invalid source state raises a SQL error so the D1 batch can roll back.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_requires_open_order
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
  SELECT 1 FROM orders
  WHERE id = NEW.order_id
    AND status IN ('accepted','fulfilled')
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocation requires an accepted order');
END;

-- Do not allow a new fulfillment transition unless its allocation already exists.
-- The handler must create the allocation first in the same atomic D1 batch.
CREATE TRIGGER IF NOT EXISTS trg_fulfilled_order_requires_allocation
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND OLD.status <> 'fulfilled'
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations WHERE order_id = NEW.id
  )
BEGIN
  SELECT RAISE(ABORT, 'fulfilled order requires a commission allocation');
END;


-- Revalidate Association eligibility at reward insertion time, not only during pre-batch discovery.
-- If membership/listing/identity changed after the handler's read, fail the entire batch. The
-- caller can retry; the next eligibility query will distribute to current matches or reserve the pool.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_requires_current_eligibility
BEFORE INSERT ON association_pool_rewards
WHEN NOT EXISTS (
  SELECT 1
  FROM orders o
  JOIN canonical_product_identities ci ON ci.id = o.canonical_product_id
  JOIN products p ON p.id = NEW.matched_product_id
  JOIN users u ON u.id = p.owner_id AND u.role = 'merchant'
  JOIN merchant_association_memberships m ON m.merchant_id = p.owner_id
  WHERE o.id = NEW.order_id
    AND o.status = 'fulfilled'
    AND ci.verification_status = 'verified'
    AND p.canonical_product_id = o.canonical_product_id
    AND p.owner_id = NEW.merchant_id
    AND p.owner_id <> o.merchant_id
    AND p.status = 'active'
    AND p.deleted_at IS NULL
    AND m.status = 'active'
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward requires currently eligible matching merchant');
END;
