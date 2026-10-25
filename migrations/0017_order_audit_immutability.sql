-- Order events are append-only audit evidence.
CREATE TRIGGER IF NOT EXISTS trg_order_events_no_update
BEFORE UPDATE ON order_events
BEGIN
  SELECT RAISE(ABORT, 'order audit events are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_events_no_delete
BEFORE DELETE ON order_events
BEGIN
  SELECT RAISE(ABORT, 'order audit events cannot be deleted');
END;

-- Preserve orders with audit history or financial allocations; corrections must be recorded as new events.
CREATE TRIGGER IF NOT EXISTS trg_order_with_history_no_delete
BEFORE DELETE ON orders
WHEN EXISTS (SELECT 1 FROM order_events WHERE order_id = OLD.id)
  OR EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'orders with audit history or financial allocations cannot be deleted');
END;
