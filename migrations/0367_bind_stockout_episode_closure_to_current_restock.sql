-- A stockout episode may close only as the immediate consequence of a valid,
-- post-opening replenishment event for the same merchant/canonical product.
-- Do not allow a caller to reuse an older immutable event to close a later episode.
DROP TRIGGER IF EXISTS trg_stockout_episode_update_guard;
CREATE TRIGGER trg_stockout_episode_update_guard
BEFORE UPDATE ON merchant_product_stockout_episodes
WHEN NEW.id IS NOT OLD.id OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.episode_number IS NOT OLD.episode_number
  OR NEW.opening_reason IS NOT OLD.opening_reason OR NEW.opened_at IS NOT OLD.opened_at
  OR OLD.status<>'open' OR NEW.status<>'closed' OR NEW.closed_at IS NULL
  OR NOT EXISTS (
    SELECT 1
    FROM merchant_product_restock_events r
    JOIN products p
      ON p.id=r.product_id
     AND p.owner_id=r.merchant_id
     AND p.canonical_product_id=r.canonical_product_id
    WHERE r.id=NEW.closed_by_restock_event_id
      AND r.merchant_id=OLD.merchant_id
      AND r.canonical_product_id=OLD.canonical_product_id
      AND r.actor_user_id=OLD.merchant_id
      AND r.event_kind IN ('merchant_restock','new_listing_stock')
      AND r.created_at>=OLD.opened_at
      AND NEW.closed_at IS r.created_at
      AND p.status='active'
      AND p.deleted_at IS NULL
      AND p.stock=r.stock_after
      AND p.stock>0
  )
BEGIN
  SELECT RAISE(ABORT,'stockout episode may close only through a current post-opening replenishment event');
END;
