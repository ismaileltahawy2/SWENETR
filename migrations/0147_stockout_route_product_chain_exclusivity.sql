-- Prevent one product from participating in parallel stockout route chains.
-- The application preflight is advisory; these guards serialize the invariant at D1.

CREATE UNIQUE INDEX IF NOT EXISTS idx_stockout_route_chains_one_root_product
  ON stockout_route_chains(root_product_id);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_chain_product_not_already_routed
BEFORE INSERT ON stockout_route_chains
WHEN EXISTS (
  SELECT 1
  FROM stockout_route_hops h
  WHERE h.source_product_id = NEW.root_product_id
     OR h.receiving_product_id = NEW.root_product_id
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route product already belongs to another chain');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hop_product_chain_exclusive
BEFORE INSERT ON stockout_route_hops
WHEN EXISTS (
  SELECT 1
  FROM stockout_route_chains other_chain
  WHERE other_chain.id <> NEW.chain_id
    AND other_chain.root_product_id IN (NEW.source_product_id, NEW.receiving_product_id)
)
OR EXISTS (
  SELECT 1
  FROM stockout_route_hops other_hop
  WHERE other_hop.chain_id <> NEW.chain_id
    AND (
      other_hop.source_product_id IN (NEW.source_product_id, NEW.receiving_product_id)
      OR other_hop.receiving_product_id IN (NEW.source_product_id, NEW.receiving_product_id)
    )
)
OR EXISTS (
  SELECT 1
  FROM stockout_route_chains same_chain
  WHERE same_chain.id = NEW.chain_id
    AND same_chain.root_product_id = NEW.receiving_product_id
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route products cannot fork across chains or revisit the root product');
END;
