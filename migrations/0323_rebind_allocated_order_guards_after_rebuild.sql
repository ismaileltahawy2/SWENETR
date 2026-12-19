-- Forward repair for databases that recorded migration 0133 before its
-- external order-guard dependencies were fully rebound. Keep the original
-- order protections intact after commission_allocations table rebuilds.

DROP TRIGGER IF EXISTS trg_allocated_order_cannot_be_cancelled;
DROP TRIGGER IF EXISTS trg_allocated_order_financial_basis_immutable;
DROP TRIGGER IF EXISTS trg_allocated_order_attribution_immutable;
DROP TRIGGER IF EXISTS trg_order_commercial_snapshot_immutable;
DROP TRIGGER IF EXISTS trg_orders_merchant_gross_snapshot_immutable;

CREATE TRIGGER trg_allocated_order_cannot_be_cancelled
BEFORE UPDATE OF status ON orders
WHEN NEW.status = 'cancelled'
  AND OLD.status <> 'cancelled'
  AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'an order with a commission allocation cannot be cancelled');
END;

CREATE TRIGGER trg_allocated_order_financial_basis_immutable
BEFORE UPDATE OF total_minor, commission_basis_minor, currency ON orders
WHEN EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
AND (
  NEW.total_minor <> OLD.total_minor
  OR NEW.commission_basis_minor <> OLD.commission_basis_minor
  OR NEW.currency <> OLD.currency
)
BEGIN
  SELECT RAISE(ABORT, 'allocated order financial basis is immutable');
END;

CREATE TRIGGER trg_allocated_order_attribution_immutable
BEFORE UPDATE OF product_id, merchant_id, quantity, unit_price_minor, total_minor, currency, commission_basis_minor, canonical_product_id, referral_code ON orders
WHEN EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
  AND (
    NEW.product_id IS NOT OLD.product_id
    OR NEW.merchant_id IS NOT OLD.merchant_id
    OR NEW.quantity IS NOT OLD.quantity
    OR NEW.unit_price_minor IS NOT OLD.unit_price_minor
    OR NEW.total_minor IS NOT OLD.total_minor
    OR NEW.currency IS NOT OLD.currency
    OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
    OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
    OR NEW.referral_code IS NOT OLD.referral_code
  )
BEGIN
  SELECT RAISE(ABORT, 'allocated order attribution is immutable');
END;

CREATE TRIGGER trg_order_commercial_snapshot_immutable
BEFORE UPDATE OF
  product_id,
  merchant_id,
  quantity,
  unit_price_minor,
  total_minor,
  currency,
  commission_basis_minor,
  canonical_product_id,
  referral_code
ON orders
WHEN (
  NEW.product_id IS NOT OLD.product_id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.unit_price_minor IS NOT OLD.unit_price_minor
  OR NEW.total_minor IS NOT OLD.total_minor
  OR NEW.currency IS NOT OLD.currency
  OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.referral_code IS NOT OLD.referral_code
)
AND NOT (
  OLD.commission_basis_minor = 0
  AND NEW.commission_basis_minor = OLD.total_minor
  AND NEW.product_id IS OLD.product_id
  AND NEW.merchant_id IS OLD.merchant_id
  AND NEW.quantity IS OLD.quantity
  AND NEW.unit_price_minor IS OLD.unit_price_minor
  AND NEW.total_minor IS OLD.total_minor
  AND NEW.currency IS OLD.currency
  AND NEW.canonical_product_id IS OLD.canonical_product_id
  AND NEW.referral_code IS OLD.referral_code
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations WHERE order_id = OLD.id
  )
)
BEGIN
  SELECT RAISE(ABORT, 'order commercial snapshot is immutable');
END;


-- Restore the merchant-gross guard after the allocation table rebuild.
CREATE TRIGGER trg_orders_merchant_gross_snapshot_immutable
BEFORE UPDATE OF unit_price_minor,quantity,total_minor,commission_basis_minor,currency ON orders
WHEN (
  NEW.unit_price_minor IS NOT OLD.unit_price_minor
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.total_minor IS NOT OLD.total_minor
  OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
  OR NEW.currency IS NOT OLD.currency
) AND NOT (
  OLD.commission_snapshot_required=0
  AND NEW.commission_snapshot_required=OLD.commission_snapshot_required
  AND OLD.commission_basis_minor=0
  AND NEW.commission_basis_minor=OLD.total_minor
  AND NEW.unit_price_minor IS OLD.unit_price_minor
  AND NEW.quantity IS OLD.quantity
  AND NEW.total_minor IS OLD.total_minor
  AND NEW.currency IS OLD.currency
  AND NOT EXISTS (
    SELECT 1 FROM commission_allocations allocation
    WHERE allocation.order_id=OLD.id
  )
)
BEGIN
  SELECT RAISE(ABORT, 'merchant-listed order gross and currency snapshots are immutable');
END;
