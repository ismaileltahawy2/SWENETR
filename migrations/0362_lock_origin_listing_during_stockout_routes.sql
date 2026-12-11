-- Freeze the original merchant's listing identity and commercial terms while a
-- notified stockout route is active. Inventory restoration remains permitted;
-- only an explicit merchant restock closes the episode and lifts this lock.
-- The terminal third-attempt hide is the sole allowed listing-state mutation.
CREATE TRIGGER trg_stockout_origin_listing_lock_while_episode_open
BEFORE UPDATE OF title,description,category,price_minor,currency,
  currency_minor_unit_precision,currency_definition_version_id,status,deleted_at,canonical_product_id
ON products
WHEN EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN merchant_product_stockout_episodes e
    ON e.merchant_id=r.original_merchant_id
   AND e.canonical_product_id=r.canonical_product_id
   AND e.status='open'
  WHERE r.original_product_id=OLD.id
    AND r.original_merchant_id=OLD.owner_id
    AND r.canonical_product_id=OLD.canonical_product_id
    AND r.route_status IN ('created','restock_notified')
)
AND (
  NEW.title IS NOT OLD.title
  OR NEW.description IS NOT OLD.description
  OR NEW.category IS NOT OLD.category
  OR NEW.price_minor IS NOT OLD.price_minor
  OR NEW.currency IS NOT OLD.currency
  OR NEW.currency_minor_unit_precision IS NOT OLD.currency_minor_unit_precision
  OR NEW.currency_definition_version_id IS NOT OLD.currency_definition_version_id
  OR NEW.status IS NOT OLD.status
  OR NEW.deleted_at IS NOT OLD.deleted_at
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
)
BEGIN
  SELECT RAISE(ABORT,'original merchant listing is immutable while its stockout referral episode is open');
END;

CREATE TRIGGER trg_stockout_origin_listing_delete_lock_while_episode_open
BEFORE DELETE ON products
WHEN EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN merchant_product_stockout_episodes e
    ON e.merchant_id=r.original_merchant_id
   AND e.canonical_product_id=r.canonical_product_id
   AND e.status='open'
  WHERE r.original_product_id=OLD.id
    AND r.original_merchant_id=OLD.owner_id
    AND r.canonical_product_id=OLD.canonical_product_id
    AND r.route_status IN ('created','restock_notified')
)
BEGIN
  SELECT RAISE(ABORT,'original merchant listing cannot be deleted while its stockout referral episode is open');
END;
