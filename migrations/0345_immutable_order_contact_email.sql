-- Preserve an optional customer-supplied email as part of the immutable order contact snapshot.
-- This does not prove email ownership and must never be treated as verified contact data.
ALTER TABLE orders ADD COLUMN customer_email TEXT
  CHECK (customer_email IS NULL OR (length(customer_email) BETWEEN 3 AND 254 AND customer_email=trim(customer_email)));

CREATE TRIGGER trg_order_customer_email_immutable
BEFORE UPDATE OF customer_email ON orders
WHEN NEW.customer_email IS NOT OLD.customer_email
BEGIN
  SELECT RAISE(ABORT,'order customer email contact snapshot is immutable');
END;
