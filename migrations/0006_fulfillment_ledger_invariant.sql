-- SWENETR fulfillment ledger invariant.
-- New migration so databases that already applied 0005 receive this guard.
CREATE TRIGGER IF NOT EXISTS trg_fulfilled_order_requires_commission_allocation
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'fulfilled'
  AND OLD.status <> 'fulfilled'
  AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders require a commission allocation');
END;
