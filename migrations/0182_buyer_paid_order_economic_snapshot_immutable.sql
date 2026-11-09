-- Preserve the complete economic and attribution snapshot for every new buyer-paid order.
-- Legacy orders remain outside this guard and retain their separate reconciliation path.
CREATE TRIGGER trg_orders_buyer_paid_economic_snapshot_immutable
BEFORE UPDATE OF
  product_id,
  merchant_id,
  quantity,
  unit_price_minor,
  total_minor,
  commission_basis_minor,
  currency,
  referral_code,
  canonical_product_id
ON orders
WHEN OLD.commission_snapshot_required = 1
  AND (
    NEW.product_id IS NOT OLD.product_id
    OR NEW.merchant_id IS NOT OLD.merchant_id
    OR NEW.quantity IS NOT OLD.quantity
    OR NEW.unit_price_minor IS NOT OLD.unit_price_minor
    OR NEW.total_minor IS NOT OLD.total_minor
    OR NEW.commission_basis_minor IS NOT OLD.commission_basis_minor
    OR NEW.currency IS NOT OLD.currency
    OR NEW.referral_code IS NOT OLD.referral_code
    OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  )
BEGIN
  SELECT RAISE(ABORT, 'buyer-paid order economic and attribution snapshots are immutable');
END;
