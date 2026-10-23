-- Enforce the documented order lifecycle at the database boundary.
-- Allowed: pending -> accepted/cancelled; accepted -> fulfilled/cancelled.
-- fulfilled and cancelled are terminal. Same-state updates remain allowed for unrelated fields.
CREATE TRIGGER IF NOT EXISTS trg_order_status_transition_guard
BEFORE UPDATE OF status ON orders
WHEN NEW.status <> OLD.status
AND NOT (
  (OLD.status = 'pending' AND NEW.status IN ('accepted','cancelled'))
  OR (OLD.status = 'accepted' AND NEW.status IN ('fulfilled','cancelled'))
)
BEGIN
  SELECT RAISE(ABORT, 'invalid order status transition');
END;
