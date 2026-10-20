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
