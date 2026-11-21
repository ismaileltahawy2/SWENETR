-- Scope route-chain membership to the durable merchant + canonical-product restock epoch.
-- Historical chain/hop rows remain NULL and are deliberately treated as unknown/non-renewable.
ALTER TABLE stockout_route_chains
  ADD COLUMN root_restock_epoch INTEGER
  CHECK (root_restock_epoch IS NULL OR root_restock_epoch >= 0);

ALTER TABLE stockout_route_hops
  ADD COLUMN receiving_restock_epoch INTEGER
  CHECK (receiving_restock_epoch IS NULL OR receiving_restock_epoch >= 0);

DROP INDEX IF EXISTS idx_stockout_route_chains_one_root_product;
CREATE UNIQUE INDEX IF NOT EXISTS idx_stockout_route_chains_one_legacy_root_product
  ON stockout_route_chains(root_product_id)
  WHERE root_restock_epoch IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_stockout_route_chains_one_root_product_epoch
  ON stockout_route_chains(root_product_id, root_restock_epoch)
  WHERE root_restock_epoch IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_stockout_route_chains_one_root_identity_epoch
  ON stockout_route_chains(root_merchant_id, canonical_product_id, root_restock_epoch)
  WHERE root_restock_epoch IS NOT NULL;

DROP TRIGGER IF EXISTS trg_stockout_route_chain_verified_insert;
CREATE TRIGGER trg_stockout_route_chain_verified_insert
BEFORE INSERT ON stockout_route_chains
WHEN NEW.root_restock_epoch IS NULL
  OR NEW.root_restock_epoch <> COALESCE((
    SELECT MAX(e.restock_epoch)
    FROM product_inventory_restock_events e
    WHERE e.merchant_id=NEW.root_merchant_id
      AND e.canonical_product_id=NEW.canonical_product_id
  ),0)
  OR NOT EXISTS (
    SELECT 1
    FROM products p
    JOIN users u ON u.id=p.owner_id AND u.role='merchant'
    JOIN canonical_product_identities c ON c.id=p.canonical_product_id
    WHERE p.id=NEW.root_product_id
      AND p.owner_id=NEW.root_merchant_id
      AND NEW.created_by_user_id=NEW.root_merchant_id
      AND p.canonical_product_id=NEW.canonical_product_id
      AND json_extract(c.canonical_key,'$[2]')=NEW.manufacturing_year
      AND c.verification_status='verified'
      AND p.status='active'
      AND p.deleted_at IS NULL
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout route chain requires authenticated root merchant, verified identity, and current root restock epoch');
END;

DROP TRIGGER IF EXISTS trg_stockout_route_chain_product_not_already_routed;
CREATE TRIGGER trg_stockout_route_chain_product_not_already_routed
BEFORE INSERT ON stockout_route_chains
WHEN EXISTS (
  SELECT 1
  FROM stockout_route_chains other_chain
  WHERE other_chain.id <> NEW.id
    AND other_chain.root_merchant_id=NEW.root_merchant_id
    AND other_chain.canonical_product_id=NEW.canonical_product_id
    AND (other_chain.root_restock_epoch IS NULL
      OR other_chain.root_restock_epoch=NEW.root_restock_epoch)
)
OR EXISTS (
  SELECT 1
  FROM stockout_route_hops h
  WHERE h.chain_id <> NEW.id
    AND (
      (h.source_merchant_id=NEW.root_merchant_id
        AND h.canonical_product_id=NEW.canonical_product_id
        AND (h.source_restock_epoch IS NULL OR h.source_restock_epoch=NEW.root_restock_epoch))
      OR
      (h.receiving_merchant_id=NEW.root_merchant_id
        AND h.canonical_product_id=NEW.canonical_product_id
        AND (h.receiving_restock_epoch IS NULL OR h.receiving_restock_epoch=NEW.root_restock_epoch))
    )
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route product already belongs to another chain in this restock epoch or has unknown legacy epoch');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hop_receiver_restock_epoch_valid
BEFORE INSERT ON stockout_route_hops
WHEN NEW.receiving_restock_epoch IS NULL
  OR NEW.receiving_restock_epoch <> COALESCE((
    SELECT MAX(e.restock_epoch)
    FROM product_inventory_restock_events e
    WHERE e.merchant_id=NEW.receiving_merchant_id
      AND e.canonical_product_id=NEW.canonical_product_id
  ),0)
BEGIN
  SELECT RAISE(ABORT, 'stockout route hop requires the current durable receiving merchant restock epoch');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hop_root_epoch_matches_chain
BEFORE INSERT ON stockout_route_hops
WHEN NEW.sequence_no=1
  AND NEW.source_restock_epoch IS NOT (
    SELECT ch.root_restock_epoch
    FROM stockout_route_chains ch
    WHERE ch.id=NEW.chain_id
  )
BEGIN
  SELECT RAISE(ABORT, 'first stockout route hop must match the chain root restock epoch');
END;

DROP TRIGGER IF EXISTS trg_stockout_route_hop_product_chain_exclusive;
CREATE TRIGGER trg_stockout_route_hop_product_chain_exclusive
BEFORE INSERT ON stockout_route_hops
WHEN EXISTS (
  SELECT 1
  FROM stockout_route_chains other_chain
  WHERE other_chain.id <> NEW.chain_id
    AND other_chain.root_merchant_id IN (NEW.source_merchant_id,NEW.receiving_merchant_id)
    AND other_chain.canonical_product_id=NEW.canonical_product_id
    AND (
      other_chain.root_restock_epoch IS NULL
      OR (other_chain.root_merchant_id=NEW.source_merchant_id
          AND other_chain.root_restock_epoch=NEW.source_restock_epoch)
      OR (other_chain.root_merchant_id=NEW.receiving_merchant_id
          AND other_chain.root_restock_epoch=NEW.receiving_restock_epoch)
    )
)
OR EXISTS (
  SELECT 1
  FROM stockout_route_hops other_hop
  WHERE other_hop.chain_id <> NEW.chain_id
    AND other_hop.canonical_product_id=NEW.canonical_product_id
    AND (
      (other_hop.source_merchant_id=NEW.source_merchant_id
        AND (other_hop.source_restock_epoch IS NULL
          OR other_hop.source_restock_epoch=NEW.source_restock_epoch))
      OR
      (other_hop.receiving_merchant_id=NEW.source_merchant_id
        AND (other_hop.receiving_restock_epoch IS NULL
          OR other_hop.receiving_restock_epoch=NEW.source_restock_epoch))
      OR
      (other_hop.source_merchant_id=NEW.receiving_merchant_id
        AND (other_hop.source_restock_epoch IS NULL
          OR other_hop.source_restock_epoch=NEW.receiving_restock_epoch))
      OR
      (other_hop.receiving_merchant_id=NEW.receiving_merchant_id
        AND (other_hop.receiving_restock_epoch IS NULL
          OR other_hop.receiving_restock_epoch=NEW.receiving_restock_epoch))
    )
)
OR EXISTS (
  SELECT 1
  FROM stockout_route_chains same_chain
  WHERE same_chain.id=NEW.chain_id
    AND same_chain.root_product_id=NEW.receiving_product_id
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route products cannot fork across chains in the same or unknown restock epoch');
END;
