-- Require a verified customer identity at the database boundary before any order can
-- become fulfilled or enter either the canonical pending vault or the legacy allocation
-- path. Guest checkout remains available; the one-time OTP claim must bind the order first.

CREATE TRIGGER trg_orders_unclaimed_guest_fulfillment_insert_guard
BEFORE INSERT ON orders
WHEN NEW.status='fulfilled'
 AND NEW.customer_user_id IS NULL
BEGIN
 SELECT RAISE(ABORT,'guest order requires a verified customer claim before fulfillment');
END;

CREATE TRIGGER trg_orders_unclaimed_guest_fulfillment_guard
BEFORE UPDATE OF status ON orders
WHEN NEW.status='fulfilled'
 AND OLD.status<>'fulfilled'
 AND NEW.customer_user_id IS NULL
BEGIN
 SELECT RAISE(ABORT,'guest order requires a verified customer claim before fulfillment');
END;

CREATE TRIGGER trg_commission_pending_vault_requires_claimed_customer
BEFORE INSERT ON commission_pending_vault
WHEN NOT EXISTS (
 SELECT 1 FROM orders o
 WHERE o.id=NEW.order_id
  AND o.customer_user_id IS NOT NULL
)
BEGIN
 SELECT RAISE(ABORT,'pending commission vault requires a verified customer claim');
END;

CREATE TRIGGER trg_commission_allocations_requires_claimed_customer
BEFORE INSERT ON commission_allocations
WHEN NOT EXISTS (
 SELECT 1 FROM orders o
 WHERE o.id=NEW.order_id
  AND o.customer_user_id IS NOT NULL
)
BEGIN
 SELECT RAISE(ABORT,'commission allocation requires a verified customer claim');
END;
