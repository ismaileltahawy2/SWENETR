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
WHEN NEW.unit_price_minor IS NOT OLD.unit_price_minor
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.total_minor IS NOT OLD.total_minor
  OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
  OR NEW.currency IS NOT OLD.currency
BEGIN
  SELECT RAISE(ABORT, 'merchant-listed order gross and currency snapshots are immutable');
END;
