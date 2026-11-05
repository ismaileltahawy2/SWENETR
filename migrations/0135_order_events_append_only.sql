-- Order events are the append-only audit trail for commerce state transitions.
-- Corrections must be represented by a new event; never rewrite or erase history.
CREATE TRIGGER IF NOT EXISTS trg_order_events_no_update
BEFORE UPDATE ON order_events
BEGIN
  SELECT RAISE(ABORT, 'order events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_events_no_delete
BEFORE DELETE ON order_events
BEGIN
  SELECT RAISE(ABORT, 'order events are append-only');
END;
