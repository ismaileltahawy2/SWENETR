-- SWENETR commission allocation state guard.
-- A commission allocation is created only while the order is accepted;
-- fulfillment must then reference that exact allocation in the same guarded workflow.
-- This prevents direct SQL or future callers from creating a ledger entry for a cancelled
-- or otherwise ineligible order. Existing immutable allocations are unaffected.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocation_requires_accepted_order
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
  SELECT 1 FROM orders
  WHERE id = NEW.order_id
    AND status = 'accepted'
)
BEGIN
  SELECT RAISE(ABORT, 'commission allocations require an accepted order');
END;

-- Once a ledger allocation exists, cancellation must use a reviewed compensating
-- workflow rather than silently leaving a completed financial fact attached to a cancelled order.
CREATE TRIGGER IF NOT EXISTS trg_order_with_commission_allocation_requires_compensation
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'cancelled'
  AND OLD.status <> 'cancelled'
  AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'orders with commission allocations require a compensating workflow');
END;
