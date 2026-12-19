-- SQLite REPLACE can erase append-only cancellation evidence without invoking
-- the ordinary BEFORE DELETE guards when recursive_triggers is disabled.
-- Protect the adjustment identity and its unique order-event linkage at INSERT.
CREATE TRIGGER trg_order_quantity_adjustment_reject_replacement
BEFORE INSERT ON order_quantity_adjustments
WHEN EXISTS (
  SELECT 1 FROM order_quantity_adjustments existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (existing.order_id=NEW.order_id
       AND existing.sequence_number=NEW.sequence_number)
)
BEGIN
  SELECT RAISE(ABORT,'order quantity adjustments are append-only and cannot be replaced');
END;

CREATE TRIGGER trg_order_event_reject_replacement
BEFORE INSERT ON order_events
WHEN EXISTS (
  SELECT 1 FROM order_events existing
  WHERE (
    existing.id=NEW.id
    AND (existing.quantity_adjustment_id IS NOT NULL OR NEW.quantity_adjustment_id IS NOT NULL)
  )
  OR (
    NEW.quantity_adjustment_id IS NOT NULL
    AND existing.quantity_adjustment_id=NEW.quantity_adjustment_id
  )
)
BEGIN
  SELECT RAISE(ABORT,'order event evidence is append-only and cannot be replaced');
END;

-- Protect the linked order event itself, not only its unique adjustment pointer.
-- An UPDATE could otherwise rewrite the evidence while preserving the link.
CREATE TRIGGER trg_order_event_quantity_adjustment_no_update
BEFORE UPDATE ON order_events
WHEN OLD.quantity_adjustment_id IS NOT NULL OR NEW.quantity_adjustment_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'partial cancellation order event evidence is immutable');
END;

CREATE TRIGGER trg_order_event_quantity_adjustment_no_delete
BEFORE DELETE ON order_events
WHEN OLD.quantity_adjustment_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'partial cancellation order event evidence is append-only');
END;
