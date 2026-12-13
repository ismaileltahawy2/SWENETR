-- Bind each referral route to the exact merchant/canonical stockout episode
-- that authorized it. Historical rows are associated only when their creation
-- timestamp falls inside an episode's observed lifetime; ambiguous rows remain
-- NULL and therefore cannot authorize a later episode's special restock path.
ALTER TABLE stockout_referral_routes
  ADD COLUMN stockout_episode_id TEXT REFERENCES merchant_product_stockout_episodes(id);

UPDATE stockout_referral_routes
SET stockout_episode_id=(
  SELECT episode.id
  FROM merchant_product_stockout_episodes episode
  WHERE episode.merchant_id=stockout_referral_routes.original_merchant_id
    AND episode.canonical_product_id=stockout_referral_routes.canonical_product_id
    AND datetime(episode.opened_at)<=datetime(stockout_referral_routes.created_at)
    AND (episode.closed_at IS NULL OR datetime(episode.closed_at)>=datetime(stockout_referral_routes.created_at))
  ORDER BY episode.episode_number DESC
  LIMIT 1
);

CREATE INDEX idx_stockout_routes_episode
  ON stockout_referral_routes(stockout_episode_id,route_status);

CREATE TRIGGER trg_stockout_route_episode_insert_guard
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.stockout_episode_id IS NULL
  OR NOT EXISTS (
    SELECT 1 FROM merchant_product_stockout_episodes episode
    WHERE episode.id=NEW.stockout_episode_id
      AND episode.merchant_id=NEW.original_merchant_id
      AND episode.canonical_product_id=NEW.canonical_product_id
      AND episode.status='open'
  )
BEGIN
  SELECT RAISE(ABORT,'stockout referral route requires its exact open stockout episode');
END;

CREATE TRIGGER trg_stockout_route_episode_immutable
BEFORE UPDATE OF stockout_episode_id ON stockout_referral_routes
WHEN NEW.stockout_episode_id IS NOT OLD.stockout_episode_id
BEGIN
  SELECT RAISE(ABORT,'stockout route episode identity is immutable');
END;
