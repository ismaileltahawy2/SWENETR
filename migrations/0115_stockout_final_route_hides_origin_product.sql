-- Hiding the third referral also removes the original listing from merchant/public boards.
-- Keep this invariant at the database boundary so every future writer behaves consistently.
CREATE TRIGGER IF NOT EXISTS trg_stockout_final_route_hides_origin_product
AFTER UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status = 'listing_hidden'
  AND OLD.route_status <> 'listing_hidden'
  AND NEW.attempt_no = 3
BEGIN
  UPDATE products
  SET status = 'paused',
      deleted_at = COALESCE(deleted_at, datetime('now'))
  WHERE id = NEW.original_product_id
    AND owner_id = NEW.original_merchant_id
    AND stock = 0
    AND status = 'active'
    AND deleted_at IS NULL;
END;
