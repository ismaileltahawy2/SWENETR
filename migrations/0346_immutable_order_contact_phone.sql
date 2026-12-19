-- A phone number recorded on an order is an ownership-proof destination, not mutable profile data.
-- Keep it stable so a future one-time guest claim cannot be redirected after checkout.
CREATE TRIGGER trg_order_customer_phone_immutable
BEFORE UPDATE OF customer_phone ON orders
WHEN NEW.customer_phone IS NOT OLD.customer_phone
BEGIN
  SELECT RAISE(ABORT,'order customer phone contact snapshot is immutable');
END;
