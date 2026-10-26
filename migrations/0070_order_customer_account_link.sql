-- Link authenticated customer accounts to orders so registration ancestry can
-- be evaluated from verified server-side identity, never from an arbitrary order code.
ALTER TABLE orders ADD COLUMN customer_user_id TEXT REFERENCES users(id);
CREATE INDEX IF NOT EXISTS idx_orders_customer_user
  ON orders(customer_user_id,status,created_at);

CREATE TRIGGER IF NOT EXISTS trg_order_customer_identity_role
BEFORE INSERT ON orders
WHEN NEW.customer_user_id IS NOT NULL
 AND NOT EXISTS (
   SELECT 1 FROM users u
   WHERE u.id=NEW.customer_user_id AND u.role='customer'
     AND u.id IS NOT NEW.merchant_id
 )
BEGIN SELECT RAISE(ABORT, 'order customer identity must be a distinct authenticated customer account'); END;

CREATE TRIGGER IF NOT EXISTS trg_order_customer_identity_immutable
BEFORE UPDATE OF customer_user_id ON orders
WHEN NEW.customer_user_id IS NOT OLD.customer_user_id
BEGIN SELECT RAISE(ABORT, 'order customer identity is immutable'); END;
