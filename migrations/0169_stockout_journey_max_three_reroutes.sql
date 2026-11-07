-- The approved stockout policy permits at most three reroutes in one journey.
-- Preserve the older table CHECK (1..4) for historical rows; reject only new
-- fourth-hop inserts at the database boundary.
CREATE TRIGGER trg_stockout_route_chain_hop_three_reroute_limit
BEFORE INSERT ON stockout_route_chain_hops
WHEN NEW.hop_index > 3
BEGIN
  SELECT RAISE(ABORT,'stockout journeys are limited to three reroutes');
END;
