-- The client-generated request key is the durable identity for order-placement retries.
-- Rewriting it after order creation could make the original request appear new and
-- permit a duplicate stock reservation/order. Preserve NULL legacy keys as well.
CREATE TRIGGER trg_orders_idempotency_key_immutable
BEFORE UPDATE OF idempotency_key ON orders
WHEN NEW.idempotency_key IS NOT OLD.idempotency_key
BEGIN
  SELECT RAISE(ABORT, 'order idempotency key is immutable');
END;
