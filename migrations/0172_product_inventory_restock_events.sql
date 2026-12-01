-- Durable merchant inventory replenishment events and restock epochs.
-- Cancellation restores are deliberately excluded: only an explicit merchant
-- replenishment operation can append one of these events.
CREATE TABLE IF NOT EXISTS product_inventory_restock_events (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  merchant_id TEXT NOT NULL REFERENCES users(id),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT REFERENCES canonical_product_identities(id),
  previous_stock INTEGER NOT NULL CHECK (previous_stock BETWEEN 0 AND 1000000),
  quantity_added INTEGER NOT NULL CHECK (quantity_added BETWEEN 1 AND 1000000),
  resulting_stock INTEGER NOT NULL CHECK (
    resulting_stock = previous_stock + quantity_added
    AND resulting_stock BETWEEN 1 AND 1000000
  ),
  event_kind TEXT NOT NULL CHECK (event_kind IN ('inventory_replenished','restock_epoch_started')),
  restock_epoch INTEGER NOT NULL CHECK (restock_epoch >= 0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (previous_stock = 0 AND event_kind = 'restock_epoch_started' AND restock_epoch >= 1)
    OR (previous_stock > 0 AND event_kind = 'inventory_replenished')
  )
);

CREATE INDEX IF NOT EXISTS idx_product_inventory_restock_epoch
  ON product_inventory_restock_events(merchant_id, canonical_product_id, restock_epoch, created_at);

CREATE TRIGGER IF NOT EXISTS trg_product_inventory_restock_event_valid
BEFORE INSERT ON product_inventory_restock_events
WHEN NOT EXISTS (
  SELECT 1
  FROM products p
  WHERE p.id = NEW.product_id
    AND p.owner_id = NEW.merchant_id
    AND NEW.actor_user_id = NEW.merchant_id
    AND p.canonical_product_id IS NEW.canonical_product_id
    AND p.stock = NEW.previous_stock
    AND p.status = 'active'
    AND p.deleted_at IS NULL
    AND NEW.restock_epoch = CASE
      WHEN NEW.previous_stock = 0 THEN
        COALESCE((SELECT MAX(prior.restock_epoch)
                  FROM product_inventory_restock_events prior
                  WHERE prior.merchant_id = NEW.merchant_id
                    AND prior.canonical_product_id IS NEW.canonical_product_id), 0) + 1
      ELSE
        COALESCE((SELECT MAX(prior.restock_epoch)
                  FROM product_inventory_restock_events prior
                  WHERE prior.merchant_id = NEW.merchant_id
                    AND prior.canonical_product_id IS NEW.canonical_product_id), 0)
    END
)
BEGIN
  SELECT RAISE(ABORT, 'inventory replenishment must match current merchant-owned product stock and next restock epoch');
END;

CREATE TRIGGER IF NOT EXISTS trg_product_inventory_restock_event_apply
AFTER INSERT ON product_inventory_restock_events
BEGIN
  UPDATE products
  SET stock = NEW.resulting_stock
  WHERE id = NEW.product_id
    AND owner_id = NEW.merchant_id
    AND stock = NEW.previous_stock;
END;

CREATE TRIGGER IF NOT EXISTS trg_product_inventory_restock_event_immutable
BEFORE UPDATE ON product_inventory_restock_events
BEGIN
  SELECT RAISE(ABORT, 'inventory replenishment events are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_product_inventory_restock_event_no_delete
BEFORE DELETE ON product_inventory_restock_events
BEGIN
  SELECT RAISE(ABORT, 'inventory replenishment events are append-only');
END;
