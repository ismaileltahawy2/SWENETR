-- Merchant gross is an order-time fact, not a mutable projection of the
-- current product price or a fee-inclusive buyer payable amount.
-- Keep the listed unit amount, quantity, gross total, commission basis, and
-- currency unchanged for the entire order lifecycle.

CREATE TRIGGER IF NOT EXISTS trg_orders_merchant_gross_snapshot_insert_guard
BEFORE INSERT ON orders
WHEN NEW.commission_snapshot_required=1 AND (
  typeof(NEW.unit_price_minor)<>'integer'
  OR NEW.unit_price_minor<=0
  OR NEW.unit_price_minor>9007199254740991
  OR typeof(NEW.quantity)<>'integer'
  OR NEW.quantity NOT BETWEEN 1 AND 100
  OR typeof(NEW.total_minor)<>'integer'
  OR NEW.total_minor<=0
  OR NEW.total_minor>9007199254740991
  OR NEW.total_minor IS NOT NEW.unit_price_minor*NEW.quantity
  OR NEW.commission_basis_minor IS NOT NEW.total_minor
)
BEGIN
  SELECT RAISE(ABORT, 'order must preserve the exact merchant-listed gross snapshot');
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_merchant_gross_snapshot_immutable
BEFORE UPDATE OF unit_price_minor,quantity,total_minor,commission_basis_minor,currency ON orders
WHEN (
  NEW.unit_price_minor IS NOT OLD.unit_price_minor
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.total_minor IS NOT OLD.total_minor
  OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
  OR NEW.currency IS NOT OLD.currency
)
AND NOT (
  -- Preserve the narrowly scoped legacy initialization allowed since migration 0098:
  -- a zero commission basis may be initialized once to the existing gross total,
  -- but only while every other merchant snapshot field remains unchanged and
  -- before any allocation exists for the order.
  OLD.commission_snapshot_required=0
  AND OLD.commission_basis_minor=0
  AND NEW.commission_basis_minor=OLD.total_minor
  AND NEW.unit_price_minor IS OLD.unit_price_minor
  AND NEW.quantity IS OLD.quantity
  AND NEW.total_minor IS OLD.total_minor
  AND NEW.currency IS OLD.currency
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations WHERE order_id=OLD.id
  )
)
BEGIN
  SELECT RAISE(ABORT, 'merchant-listed order gross and currency snapshots are immutable');
END;

-- SQLite REPLACE can delete a prior order row before inserting its replacement.
-- Reject primary-key and request-idempotency collisions before that can happen.
CREATE TRIGGER IF NOT EXISTS trg_orders_no_replace_order_identity
BEFORE INSERT ON orders
WHEN EXISTS (
  SELECT 1 FROM orders existing
  WHERE existing.id=NEW.id
     OR (NEW.idempotency_key IS NOT NULL AND existing.idempotency_key=NEW.idempotency_key)
)
BEGIN
  SELECT RAISE(ABORT, 'existing order identity cannot be replaced');
END;
