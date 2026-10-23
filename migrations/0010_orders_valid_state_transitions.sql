-- Enforce the ordinary order lifecycle in the database, not only in handlers.
-- Allowed transitions: pending -> accepted/cancelled; accepted -> fulfilled/cancelled.
-- Cancelled and fulfilled are terminal in the ordinary workflow. Corrections require
-- a separately reviewed compensating workflow and must not rewrite history silently.
CREATE TRIGGER IF NOT EXISTS trg_orders_valid_state_transition
BEFORE UPDATE OF status ON orders
WHEN NEW.status <> OLD.status
 AND NOT (
   (OLD.status = 'pending' AND NEW.status IN ('accepted', 'cancelled'))
   OR
   (OLD.status = 'accepted' AND NEW.status IN ('fulfilled', 'cancelled'))
 )
BEGIN
  SELECT RAISE(ABORT, 'invalid order state transition');
END;
