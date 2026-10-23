-- SWENETR order-state monotonicity guard.
-- A fulfilled order is terminal for the ordinary order workflow. It must not be
-- silently reopened as pending/accepted, which could repeat fulfillment-side effects.
-- Any exceptional correction must use a reviewed compensating workflow.
CREATE TRIGGER IF NOT EXISTS trg_fulfilled_order_cannot_reopen
BEFORE UPDATE OF status ON orders
WHEN OLD.status = 'fulfilled'
  AND NEW.status IN ('pending', 'accepted')
BEGIN
  SELECT RAISE(ABORT, 'fulfilled orders cannot return to pending or accepted');
END;
