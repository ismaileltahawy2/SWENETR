-- Merchant-level stockout episodes and explicit replenishment evidence.
-- Order cancellation restores a reservation; it does not close an episode.

CREATE TABLE merchant_product_restock_events (
  id TEXT NOT NULL PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES users(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  canonical_product_id TEXT REFERENCES canonical_product_identities(id),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  event_kind TEXT NOT NULL CHECK (event_kind IN ('merchant_restock','new_listing_stock')),
  quantity_added INTEGER NOT NULL CHECK (typeof(quantity_added)='integer' AND quantity_added BETWEEN 1 AND 9007199254740991),
  stock_before INTEGER NOT NULL CHECK (typeof(stock_before)='integer' AND stock_before BETWEEN 0 AND 9007199254740991),
  stock_after INTEGER NOT NULL CHECK (typeof(stock_after)='integer' AND stock_after BETWEEN 1 AND 9007199254740991 AND stock_after=stock_before+quantity_added),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key))>0),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_merchant_restock_events_product
  ON merchant_product_restock_events(merchant_id,canonical_product_id,created_at);

CREATE TABLE merchant_product_stockout_episodes (
  id TEXT NOT NULL PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  episode_number INTEGER NOT NULL CHECK (episode_number>=1),
  status TEXT NOT NULL CHECK (status IN ('open','closed')),
  opening_reason TEXT NOT NULL CHECK (opening_reason IN ('stock_depletion','legacy_backfill')),
  opened_at TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at TEXT,
  closed_by_restock_event_id TEXT REFERENCES merchant_product_restock_events(id),
  UNIQUE (merchant_id,canonical_product_id,episode_number),
  CHECK (
    (status='open' AND closed_at IS NULL AND closed_by_restock_event_id IS NULL)
    OR (status='closed' AND closed_at IS NOT NULL AND closed_by_restock_event_id IS NOT NULL)
  )
);
CREATE UNIQUE INDEX idx_merchant_product_one_open_stockout_episode
  ON merchant_product_stockout_episodes(merchant_id,canonical_product_id) WHERE status='open';
CREATE INDEX idx_merchant_product_stockout_episode_lookup
  ON merchant_product_stockout_episodes(merchant_id,canonical_product_id,status,episode_number);

CREATE TRIGGER trg_merchant_restock_event_insert_guard
BEFORE INSERT ON merchant_product_restock_events
WHEN NOT EXISTS (
  SELECT 1 FROM products p
  JOIN users merchant ON merchant.id=NEW.merchant_id AND merchant.role='merchant'
  JOIN users actor ON actor.id=NEW.actor_user_id AND actor.role='merchant'
  WHERE p.id=NEW.product_id AND p.owner_id=NEW.merchant_id
    AND NEW.actor_user_id=NEW.merchant_id
    AND p.canonical_product_id IS NEW.canonical_product_id
    AND p.stock=NEW.stock_after
    AND NEW.stock_after=NEW.stock_before+NEW.quantity_added
    AND (NEW.event_kind='merchant_restock'
      OR (NEW.event_kind='new_listing_stock' AND NEW.stock_before=0))
)
BEGIN
  SELECT RAISE(ABORT,'merchant restock event must match an applied owner stock increase');
END;
CREATE TRIGGER trg_merchant_restock_event_no_update
BEFORE UPDATE ON merchant_product_restock_events
BEGIN SELECT RAISE(ABORT,'merchant restock events are immutable'); END;
CREATE TRIGGER trg_merchant_restock_event_no_delete
BEFORE DELETE ON merchant_product_restock_events
BEGIN SELECT RAISE(ABORT,'merchant restock events are append-only'); END;

CREATE TRIGGER trg_stockout_episode_insert_guard
BEFORE INSERT ON merchant_product_stockout_episodes
WHEN NEW.status<>'open' OR NEW.closed_at IS NOT NULL OR NEW.closed_by_restock_event_id IS NOT NULL
  OR NEW.episode_number<>(SELECT COALESCE(MAX(e.episode_number),0)+1
    FROM merchant_product_stockout_episodes e
    WHERE e.merchant_id=NEW.merchant_id AND e.canonical_product_id=NEW.canonical_product_id)
  OR NOT EXISTS (SELECT 1 FROM canonical_product_identities c
    WHERE c.id=NEW.canonical_product_id AND c.verification_status='verified')
  OR EXISTS (SELECT 1 FROM products p
    WHERE p.owner_id=NEW.merchant_id AND p.canonical_product_id=NEW.canonical_product_id
      AND p.deleted_at IS NULL AND p.stock>0)
  OR (NEW.opening_reason='legacy_backfill' AND
    (SELECT COUNT(*) FROM orders o WHERE o.merchant_id=NEW.merchant_id
      AND o.canonical_product_id=NEW.canonical_product_id AND o.status='fulfilled')<3)
BEGIN
  SELECT RAISE(ABORT,'stockout episode requires verified identity, zero aggregate stock and valid sequence');
END;
CREATE TRIGGER trg_stockout_episode_update_guard
BEFORE UPDATE ON merchant_product_stockout_episodes
WHEN NEW.id IS NOT OLD.id OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.episode_number IS NOT OLD.episode_number
  OR NEW.opening_reason IS NOT OLD.opening_reason OR NEW.opened_at IS NOT OLD.opened_at
  OR OLD.status<>'open' OR NEW.status<>'closed' OR NEW.closed_at IS NULL
  OR NOT EXISTS (SELECT 1 FROM merchant_product_restock_events r
    WHERE r.id=NEW.closed_by_restock_event_id AND r.merchant_id=OLD.merchant_id
      AND r.canonical_product_id=OLD.canonical_product_id
      AND r.event_kind IN ('merchant_restock','new_listing_stock'))
BEGIN
  SELECT RAISE(ABORT,'stockout episode may close only once through verified merchant replenishment');
END;
CREATE TRIGGER trg_stockout_episode_no_delete
BEFORE DELETE ON merchant_product_stockout_episodes
BEGIN SELECT RAISE(ABORT,'stockout episodes are append-only'); END;

CREATE TRIGGER trg_merchant_restock_closes_stockout_episode
AFTER INSERT ON merchant_product_restock_events
WHEN NEW.canonical_product_id IS NOT NULL
BEGIN
  UPDATE merchant_product_stockout_episodes
  SET status='closed',closed_at=NEW.created_at,closed_by_restock_event_id=NEW.id
  WHERE merchant_id=NEW.merchant_id AND canonical_product_id=NEW.canonical_product_id AND status='open';
END;

CREATE TRIGGER trg_products_open_stockout_episode_after_depletion
AFTER UPDATE OF stock ON products
WHEN OLD.stock>0 AND NEW.stock=0 AND NEW.owner_id IS NOT NULL
  AND NEW.canonical_product_id IS NOT NULL AND NEW.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.owner_id=NEW.owner_id
    AND p.canonical_product_id=NEW.canonical_product_id AND p.deleted_at IS NULL AND p.stock>0)
  AND NOT EXISTS (SELECT 1 FROM merchant_product_stockout_episodes e
    WHERE e.merchant_id=NEW.owner_id AND e.canonical_product_id=NEW.canonical_product_id AND e.status='open')
  AND EXISTS (SELECT 1 FROM canonical_product_identities c
    WHERE c.id=NEW.canonical_product_id AND c.verification_status='verified')
BEGIN
  INSERT INTO merchant_product_stockout_episodes
    (id,merchant_id,canonical_product_id,episode_number,status,opening_reason)
  SELECT lower(hex(randomblob(16))),NEW.owner_id,NEW.canonical_product_id,
    COALESCE(MAX(e.episode_number),0)+1,'open','stock_depletion'
  FROM merchant_product_stockout_episodes e
  WHERE e.merchant_id=NEW.owner_id AND e.canonical_product_id=NEW.canonical_product_id;
END;

-- Backfill only already-proven merchant/product stockouts. The allowance starts
-- at rollout; this does not manufacture historical referral entitlements.
INSERT INTO merchant_product_stockout_episodes
  (id,merchant_id,canonical_product_id,episode_number,status,opening_reason,opened_at)
SELECT lower(hex(randomblob(16))),p.owner_id,p.canonical_product_id,1,'open','legacy_backfill',datetime('now')
FROM products p
JOIN canonical_product_identities c ON c.id=p.canonical_product_id AND c.verification_status='verified'
WHERE p.owner_id IS NOT NULL AND p.canonical_product_id IS NOT NULL AND p.deleted_at IS NULL
GROUP BY p.owner_id,p.canonical_product_id
HAVING SUM(p.stock)=0
  AND (SELECT COUNT(*) FROM orders o WHERE o.merchant_id=p.owner_id
    AND o.canonical_product_id=p.canonical_product_id AND o.status='fulfilled')>=3;

-- Prevent a false stockout when the same merchant has another listing with stock.
CREATE TRIGGER trg_stockout_route_requires_open_merchant_product_episode
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (SELECT 1 FROM merchant_product_stockout_episodes e
  WHERE e.merchant_id=NEW.original_merchant_id
    AND e.canonical_product_id=NEW.canonical_product_id AND e.status='open')
  OR EXISTS (SELECT 1 FROM products p
    WHERE p.owner_id=NEW.original_merchant_id AND p.canonical_product_id=NEW.canonical_product_id
      AND p.deleted_at IS NULL AND p.stock>0)
BEGIN
  SELECT RAISE(ABORT,'stockout route requires an open merchant-level episode and zero aggregate canonical-product stock');
END;
