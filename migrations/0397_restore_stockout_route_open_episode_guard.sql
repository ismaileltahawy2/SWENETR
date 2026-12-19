-- Reassert the merchant-level stockout episode insert guard after migration 0394's
-- in-place route and episode trigger refresh. No route table rebuild is performed.
-- Keep the original fail-closed eligibility predicate unchanged.
DROP TRIGGER IF EXISTS trg_stockout_route_requires_open_merchant_product_episode;

CREATE TRIGGER trg_stockout_route_requires_open_merchant_product_episode
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM merchant_product_stockout_episodes episode
  WHERE episode.merchant_id=NEW.original_merchant_id
    AND episode.canonical_product_id=NEW.canonical_product_id
    AND episode.status='open'
)
OR EXISTS (
  SELECT 1
  FROM products product
  WHERE product.owner_id=NEW.original_merchant_id
    AND product.canonical_product_id=NEW.canonical_product_id
    AND product.deleted_at IS NULL
    AND product.stock>0
)
BEGIN
  SELECT RAISE(ABORT,'stockout route requires an open merchant-level episode and zero aggregate canonical-product stock');
END;
