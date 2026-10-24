-- Once a commission allocation exists, the order's attribution snapshot is a
-- financial fact. Changing either field would silently rewrite who may receive
-- referral/association credit after the ledger has been recorded.
CREATE TRIGGER IF NOT EXISTS trg_allocated_order_attribution_immutable
BEFORE UPDATE OF canonical_product_id, referral_code ON orders
WHEN EXISTS (SELECT 1 FROM commission_allocations WHERE order_id = OLD.id)
  AND (
    NEW.canonical_product_id IS NOT OLD.canonical_product_id
    OR NEW.referral_code IS NOT OLD.referral_code
  )
BEGIN
  SELECT RAISE(ABORT, 'allocated order attribution is immutable');
END;
