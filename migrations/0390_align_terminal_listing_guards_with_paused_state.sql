-- Terminal hide state is represented by the paused listing status. Some
-- older rows may have NULL deleted_at because hide is not a product deletion;
-- lifecycle guards must therefore key off the immutable route evidence plus
-- paused status, not require a soft-delete timestamp.
DROP TRIGGER IF EXISTS trg_stockout_terminal_hidden_listing_no_reopen;
CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_reopen
BEFORE UPDATE OF owner_id,title,description,category,price_minor,currency,
  currency_minor_unit_precision,currency_definition_version_id,stock,status,
  deleted_at,canonical_product_id
ON products
WHEN OLD.status='paused'
  AND EXISTS (
    SELECT 1 FROM stockout_referral_routes terminal
    WHERE terminal.original_product_id=OLD.id
      AND terminal.original_merchant_id=OLD.owner_id
      AND terminal.canonical_product_id=OLD.canonical_product_id
      AND terminal.attempt_no=3
      AND terminal.route_status='listing_hidden'
  )
  AND (
    NEW.owner_id IS NOT OLD.owner_id
    OR NEW.title IS NOT OLD.title
    OR NEW.description IS NOT OLD.description
    OR NEW.category IS NOT OLD.category
    OR NEW.price_minor IS NOT OLD.price_minor
    OR NEW.currency IS NOT OLD.currency
    OR NEW.currency_minor_unit_precision IS NOT OLD.currency_minor_unit_precision
    OR NEW.currency_definition_version_id IS NOT OLD.currency_definition_version_id
    OR NEW.stock IS NOT OLD.stock
    OR NEW.status IS NOT OLD.status
    OR NEW.deleted_at IS NOT OLD.deleted_at
    OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout listing is permanently retired; create a new listing instead');
END;

DROP TRIGGER IF EXISTS trg_stockout_terminal_hidden_listing_no_delete;
CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_delete
BEFORE DELETE ON products
WHEN OLD.status='paused'
  AND EXISTS (
    SELECT 1 FROM stockout_referral_routes terminal
    WHERE terminal.original_product_id=OLD.id
      AND terminal.original_merchant_id=OLD.owner_id
      AND terminal.canonical_product_id=OLD.canonical_product_id
      AND terminal.attempt_no=3
      AND terminal.route_status='listing_hidden'
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout listing is permanently retired and cannot be deleted');
END;

DROP TRIGGER IF EXISTS trg_stockout_terminal_hidden_listing_no_replace;
CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_replace
BEFORE INSERT ON products
WHEN EXISTS (
  SELECT 1 FROM products existing
  JOIN stockout_referral_routes terminal
    ON terminal.original_product_id=existing.id
   AND terminal.original_merchant_id=existing.owner_id
   AND terminal.canonical_product_id=existing.canonical_product_id
  WHERE existing.id=NEW.id
    AND existing.status='paused'
    AND terminal.attempt_no=3
    AND terminal.route_status='listing_hidden'
)
BEGIN
  SELECT RAISE(ABORT,'terminal stockout listing is permanently retired and cannot be replaced');
END;

-- Make the generic duplicate-id guard disjoint from the precise open and
-- terminal lifecycle guards, irrespective of SQLite trigger firing order.
DROP TRIGGER IF EXISTS trg_products_reject_replacement;
CREATE TRIGGER trg_products_reject_replacement
BEFORE INSERT ON products
WHEN EXISTS (
  SELECT 1 FROM products existing
  WHERE existing.id=NEW.id
    AND NOT EXISTS (
      SELECT 1 FROM merchant_product_stockout_episodes episode
      WHERE episode.merchant_id=existing.owner_id
        AND episode.canonical_product_id=existing.canonical_product_id
        AND episode.status='open'
    )
    AND NOT EXISTS (
      SELECT 1 FROM stockout_referral_routes terminal
      WHERE terminal.original_product_id=existing.id
        AND terminal.original_merchant_id=existing.owner_id
        AND terminal.canonical_product_id=existing.canonical_product_id
        AND terminal.attempt_no=3
        AND terminal.route_status='listing_hidden'
        AND existing.status='paused'
    )
)
BEGIN
  SELECT RAISE(ABORT,'product records cannot be replaced; use the authorized update workflow');
END;

-- Product history still blocks hard deletion except for terminal listings,
-- whose stronger lifecycle guard above must own the rejection.
DROP TRIGGER IF EXISTS trg_products_with_order_history_reject_delete;
CREATE TRIGGER trg_products_with_order_history_reject_delete
BEFORE DELETE ON products
WHEN EXISTS (
  SELECT 1 FROM orders historical
  WHERE historical.product_id=OLD.id
)
AND NOT EXISTS (
  SELECT 1 FROM stockout_referral_routes terminal
  WHERE terminal.original_product_id=OLD.id
    AND terminal.original_merchant_id=OLD.owner_id
    AND terminal.canonical_product_id=OLD.canonical_product_id
    AND terminal.attempt_no=3
    AND terminal.route_status='listing_hidden'
    AND OLD.status='paused'
)
BEGIN
  SELECT RAISE(ABORT,'product with order history cannot be deleted; use soft deletion');
END;
