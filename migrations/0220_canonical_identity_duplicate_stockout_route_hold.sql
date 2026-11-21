-- A confirmed duplicate canonical identity cannot seed NEW stockout reroutes.
-- Existing route chains, hops, orders and their immutable snapshots remain untouched.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_confirmed_duplicate_hold
BEFORE INSERT ON stockout_referral_routes
WHEN EXISTS (
  SELECT 1
  FROM canonical_product_identity_listing_admission a
  WHERE a.canonical_product_id=NEW.canonical_product_id
    AND a.new_listing_allowed=0
)
BEGIN
  SELECT RAISE(ABORT, 'new stockout route blocked: canonical identity has confirmed duplicate hold');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_chain_confirmed_duplicate_hold
BEFORE INSERT ON stockout_route_chains
WHEN EXISTS (
  SELECT 1
  FROM canonical_product_identity_listing_admission a
  WHERE a.canonical_product_id=NEW.canonical_product_id
    AND a.new_listing_allowed=0
)
BEGIN
  SELECT RAISE(ABORT, 'new stockout route chain blocked: canonical identity has confirmed duplicate hold');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hop_confirmed_duplicate_hold
BEFORE INSERT ON stockout_route_hops
WHEN EXISTS (
  SELECT 1
  FROM canonical_product_identity_listing_admission a
  WHERE a.canonical_product_id=NEW.canonical_product_id
    AND a.new_listing_allowed=0
)
BEGIN
  SELECT RAISE(ABORT, 'new stockout route hop blocked: canonical identity has confirmed duplicate hold');
END;
