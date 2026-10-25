-- Enforce the order's own arithmetic and preserve fulfillment attribution after ledgering.
-- Orders store money in minor units (piastres for EGP); no floating-point arithmetic is used.
CREATE TRIGGER IF NOT EXISTS trg_order_total_matches_quantity_and_unit_price_on_insert
BEFORE INSERT ON orders
WHEN NEW.quantity < 1
  OR NEW.unit_price_minor < 1
  OR NEW.total_minor <> (NEW.unit_price_minor * NEW.quantity)
    + (COALESCE(NEW.swenetr_commission_unit_minor, 0) * NEW.quantity)
    + COALESCE(NEW.external_platform_fee_total_minor, 0)
BEGIN
  SELECT RAISE(ABORT, 'order total must equal product subtotal plus saved commission and applicable platform fee');
END;

CREATE TRIGGER IF NOT EXISTS trg_order_total_matches_quantity_and_unit_price_on_update
BEFORE UPDATE OF quantity, unit_price_minor, total_minor ON orders
WHEN NEW.quantity < 1
  OR NEW.unit_price_minor < 1
  OR NEW.total_minor <> (NEW.unit_price_minor * NEW.quantity)
    + (COALESCE(NEW.swenetr_commission_unit_minor, 0) * NEW.quantity)
    + COALESCE(NEW.external_platform_fee_total_minor, 0)
BEGIN
  SELECT RAISE(ABORT, 'order total must equal product subtotal plus saved commission and applicable platform fee');
END;

-- Once commission has been allocated, prevent rewriting the sale's product,
-- seller, quantity, unit price, referral attribution, or canonical identity.
-- Status transitions remain possible through the existing guarded workflow.
CREATE TRIGGER IF NOT EXISTS trg_allocated_order_attribution_immutable
BEFORE UPDATE OF product_id, merchant_id, quantity, unit_price_minor, referral_code, canonical_product_id ON orders
WHEN EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
AND (
  NEW.product_id IS NOT OLD.product_id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.quantity <> OLD.quantity
  OR NEW.unit_price_minor <> OLD.unit_price_minor
  OR NEW.referral_code IS NOT OLD.referral_code
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
)
BEGIN
  SELECT RAISE(ABORT, 'allocated order attribution is immutable');
END;
