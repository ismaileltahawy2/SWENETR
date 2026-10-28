-- Once a stockout route intent records the order's retry identity, that
-- order key is part of the durable evidence chain and must not be rewritten.
CREATE TRIGGER IF NOT EXISTS trg_order_stockout_intent_idempotency_key_immutable
BEFORE UPDATE OF idempotency_key ON orders
WHEN NEW.idempotency_key IS NOT OLD.idempotency_key
  AND EXISTS (
    SELECT 1
    FROM stockout_route_order_intents i
    WHERE i.order_id = OLD.id
  )
BEGIN
  SELECT RAISE(ABORT, 'order idempotency key is immutable after stockout route intent');
END;
