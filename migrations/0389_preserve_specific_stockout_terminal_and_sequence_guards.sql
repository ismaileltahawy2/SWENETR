-- Keep the database-managed durable sequence guard as the single authority
-- for caller-supplied sequence values. The generic REPLACE guard introduced
-- earlier duplicated its protection but could mask the precise rejection.
-- The 0371 guard rejects non-next values, non-latest events, and reused events,
-- so it also prevents INSERT OR REPLACE from rewriting sequence evidence.
DROP TRIGGER IF EXISTS trg_restock_sequence_reject_replacement;

-- A terminally hidden listing has a lifecycle-specific permanent-retirement
-- guard. Do not let the generic product-history delete guard mask that result;
-- preserve the generic guard for every other product with order history.
DROP TRIGGER IF EXISTS trg_products_with_order_history_reject_delete;

CREATE TRIGGER trg_products_with_order_history_reject_delete
BEFORE DELETE ON products
WHEN EXISTS (
  SELECT 1 FROM orders historical
  WHERE historical.product_id=OLD.id
)
AND NOT EXISTS (
  SELECT 1
  FROM stockout_referral_routes terminal
  WHERE terminal.original_product_id=OLD.id
    AND terminal.original_merchant_id=OLD.owner_id
    AND terminal.canonical_product_id=OLD.canonical_product_id
    AND terminal.attempt_no=3
    AND terminal.route_status='listing_hidden'
    AND OLD.status='paused'
    AND OLD.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT,'product with order history cannot be deleted; use soft deletion');
END;
