-- Migration 0009 created this trigger under the same name with a narrower field list.
-- Drop it first so this migration actually installs the expanded immutable-facts guard.
DROP TRIGGER IF EXISTS trg_allocated_order_attribution_immutable;

-- Once a commission allocation exists, the order's financial and attribution snapshot is a
-- financial fact. Changing price, quantity, currency, merchant ownership, commission basis, product identity, or referral
-- attribution would silently rewrite the financial facts behind the recorded ledger.
CREATE TRIGGER IF NOT EXISTS trg_allocated_order_attribution_immutable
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
