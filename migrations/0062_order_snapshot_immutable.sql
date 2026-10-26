-- Freeze the commercial order snapshot from creation onward.
-- Permit only the legacy commission-basis initialization from zero to sale total.
-- Workflow fields remain governed by the existing state-machine triggers.

CREATE TRIGGER IF NOT EXISTS trg_order_commercial_snapshot_immutable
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
  
AND NOT EXISTS (
  SELECT 1
  FROM commission_allocations
  WHERE order_id = OLD.id
)
AND NOT (
  OLD.commission_basis_minor = 0
  AND NEW.commission_basis_minor = OLD.total_minor
  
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
)
BEGIN
  SELECT RAISE(ABORT, 'order commercial snapshot is immutable');
END;
