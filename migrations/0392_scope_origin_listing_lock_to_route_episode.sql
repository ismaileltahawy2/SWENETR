-- Scope an origin listing's edit/delete lock to the exact stockout episode
-- captured by each route. A closed historical route must not keep a listing
-- locked merely because a later episode for the same merchant/product opens.
-- Legacy routes whose episode could not be backfilled remain conservative:
-- an unbound route still locks while any matching episode is open.

DROP TRIGGER IF EXISTS trg_stockout_origin_listing_lock_while_episode_open;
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
   AND (e.id=r.stockout_episode_id OR r.stockout_episode_id IS NULL)
  WHERE r.original_product_id=OLD.id
    AND r.original_merchant_id=OLD.owner_id
    AND r.canonical_product_id=OLD.canonical_product_id
    AND r.route_status IN ('created','restock_notified','listing_hidden')
)
AND (
  NEW.title IS NOT OLD.title
  OR NEW.description IS NOT OLD.description
  OR NEW.category IS NOT OLD.category
  OR NEW.price_minor IS NOT OLD.price_minor
  OR NEW.currency IS NOT OLD.currency
  OR NEW.currency_minor_unit_precision IS NOT OLD.currency_minor_unit_precision
  OR NEW.currency_definition_version_id IS NOT OLD.currency_definition_version_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR (
    (NEW.status IS NOT OLD.status OR NEW.deleted_at IS NOT OLD.deleted_at)
    AND NOT (
      OLD.status='active'
      AND OLD.deleted_at IS NULL
      AND NEW.status='paused'
      AND NEW.deleted_at IS NOT NULL
      AND NEW.title IS OLD.title
      AND NEW.description IS OLD.description
      AND NEW.category IS OLD.category
      AND NEW.price_minor IS OLD.price_minor
      AND NEW.currency IS OLD.currency
      AND NEW.currency_minor_unit_precision IS OLD.currency_minor_unit_precision
      AND NEW.currency_definition_version_id IS OLD.currency_definition_version_id
      AND NEW.canonical_product_id IS OLD.canonical_product_id
      AND EXISTS (
        SELECT 1
        FROM stockout_referral_routes terminal
        WHERE terminal.original_product_id=OLD.id
          AND terminal.original_merchant_id=OLD.owner_id
          AND terminal.canonical_product_id=OLD.canonical_product_id
          AND terminal.attempt_no=3
          AND terminal.route_status='listing_hidden'
      )
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'original merchant listing is immutable while a related stockout route episode is open or unresolved');
END;

DROP TRIGGER IF EXISTS trg_stockout_origin_listing_delete_lock_while_episode_open;
CREATE TRIGGER trg_stockout_origin_listing_delete_lock_while_episode_open
BEFORE DELETE ON products
WHEN EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN merchant_product_stockout_episodes e
    ON e.merchant_id=r.original_merchant_id
   AND e.canonical_product_id=r.canonical_product_id
   AND e.status='open'
   AND (e.id=r.stockout_episode_id OR r.stockout_episode_id IS NULL)
  WHERE r.original_product_id=OLD.id
    AND r.original_merchant_id=OLD.owner_id
    AND r.canonical_product_id=OLD.canonical_product_id
    AND r.route_status IN ('created','restock_notified','listing_hidden')
)
BEGIN
  SELECT RAISE(ABORT,'original merchant listing cannot be deleted while a related stockout route episode is open or unresolved');
END;
