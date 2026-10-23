-- An allocated sale must not later be cancelled: commission allocations are created
-- as part of the fulfillment batch, and cancellation must never leave a ledgered
-- sale in a cancelled state. Recover exceptional cases with an explicit compensating
-- ledger workflow rather than rewriting the original transaction.
CREATE TRIGGER IF NOT EXISTS trg_allocated_order_cannot_be_cancelled
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'cancelled'
  AND OLD.status <> 'cancelled'
  AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'an order with a commission allocation cannot be cancelled');
END;
