-- Bind every newly created stockout route hop to the product's durable
-- restock epoch. Historical rows remain NULL: their epoch is unknown and is
-- never reconstructed from current stock or notification status.
ALTER TABLE stockout_route_hops
  ADD COLUMN source_restock_epoch INTEGER
  CHECK (source_restock_epoch IS NULL OR source_restock_epoch >= 0);

ALTER TABLE stockout_referral_routes
  ADD COLUMN source_restock_epoch INTEGER
  CHECK (source_restock_epoch IS NULL OR source_restock_epoch >= 0);

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_hop_restock_epoch_valid
BEFORE INSERT ON stockout_route_hops
WHEN NEW.source_restock_epoch IS NULL
  OR NEW.source_restock_epoch <> COALESCE((
    SELECT MAX(e.restock_epoch)
    FROM product_inventory_restock_events e
    WHERE e.merchant_id=NEW.source_merchant_id
      AND e.canonical_product_id=NEW.canonical_product_id
  ),0)
BEGIN
  SELECT RAISE(ABORT, 'stockout route hop requires the current durable source restock epoch');
END;

CREATE TRIGGER IF NOT EXISTS trg_stockout_route_legacy_restock_epoch_valid
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.source_restock_epoch IS NULL
  OR NEW.source_restock_epoch <> COALESCE((
    SELECT MAX(e.restock_epoch)
    FROM product_inventory_restock_events e
    WHERE e.merchant_id=NEW.original_merchant_id
      AND e.canonical_product_id=NEW.canonical_product_id
  ),0)
BEGIN
  SELECT RAISE(ABORT, 'stockout legacy route requires the current durable source restock epoch');
END;

DROP TRIGGER IF EXISTS trg_stockout_route_legacy_hop_link_valid;
CREATE TRIGGER trg_stockout_route_legacy_hop_link_valid
BEFORE INSERT ON stockout_route_legacy_hop_links
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN stockout_route_hops h
    ON h.id=NEW.hop_id AND h.chain_id=NEW.chain_id
  WHERE r.id=NEW.route_id
    AND r.original_product_id=h.source_product_id
    AND r.original_merchant_id=h.source_merchant_id
    AND r.receiving_product_id=h.receiving_product_id
    AND r.receiving_merchant_id=h.receiving_merchant_id
    AND r.canonical_product_id=h.canonical_product_id
    AND r.manufacturing_year=h.manufacturing_year
    AND r.source_restock_epoch=h.source_restock_epoch
    AND r.source_restock_epoch IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT, 'legacy route compatibility link must match exact hop identity and restock epoch');
END;
