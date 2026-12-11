-- Do not permanently retire an origin listing while pending/accepted orders still
-- depend on its reserved stock. This keeps cancellation/restoration possible.
-- The third route remains uncommitted and retryable until those orders resolve.
DROP TRIGGER IF EXISTS trg_stockout_terminal_hide_requires_open_zero_stock_origin;

CREATE TRIGGER trg_stockout_terminal_hide_requires_open_zero_stock_origin
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='listing_hidden'
  AND OLD.route_status<>'listing_hidden'
  AND NOT EXISTS (
    SELECT 1
    FROM products origin
    JOIN merchant_product_stockout_episodes episode
      ON episode.merchant_id=NEW.original_merchant_id
     AND episode.canonical_product_id=NEW.canonical_product_id
     AND episode.status='open'
    WHERE origin.id=NEW.original_product_id
      AND origin.owner_id=NEW.original_merchant_id
      AND origin.canonical_product_id=NEW.canonical_product_id
      AND origin.status='active'
      AND origin.deleted_at IS NULL
      AND origin.stock=0
      AND NOT EXISTS (
        SELECT 1 FROM orders pending_order
        WHERE pending_order.product_id=NEW.original_product_id
          AND pending_order.status IN ('pending','accepted')
      )
      AND NOT EXISTS (
        SELECT 1 FROM products inventory
        WHERE inventory.owner_id=NEW.original_merchant_id
          AND inventory.canonical_product_id=NEW.canonical_product_id
          AND inventory.deleted_at IS NULL
          AND inventory.stock>0
      )
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout route requires no active origin orders, an open episode and active zero-stock origin listing');
END;

