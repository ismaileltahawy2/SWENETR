-- Restore authenticated customer identity immutability after later orders-table rebuilds.
-- customer_user_id is an attribution/security fact and cannot be rebound after order creation.
DROP TRIGGER IF EXISTS trg_order_customer_identity_immutable;

CREATE TRIGGER trg_order_customer_identity_immutable
BEFORE UPDATE OF customer_user_id ON orders
WHEN NEW.customer_user_id IS NOT OLD.customer_user_id
BEGIN
  SELECT RAISE(ABORT, 'order customer identity is immutable');
END;
