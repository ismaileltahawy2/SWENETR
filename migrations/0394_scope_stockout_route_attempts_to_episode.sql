-- Re-scope the referral attempt sequence to the exact origin listing and stockout
-- episode. A replacement cycle may begin at attempt 1 without mutating or
-- reusing any historical route evidence from a closed episode.
--
-- Child route ledgers use NO ACTION foreign keys. Defer validation during the
-- same-name rebuild, preserve every route row and restore all route-owned
-- indexes/guards before checking the complete FK graph.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE stockout_referral_routes_rebuild_0394 (
  id TEXT PRIMARY KEY,
  original_product_id TEXT NOT NULL REFERENCES products(id),
  original_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL CHECK (length(trim(manufacturing_year)) BETWEEN 4 AND 10),
  confirmed_fulfilled_sales INTEGER NOT NULL CHECK (confirmed_fulfilled_sales >= 3),
  identity_verified INTEGER NOT NULL CHECK (identity_verified = 1),
  original_stock_at_route INTEGER NOT NULL CHECK (original_stock_at_route = 0),
  attempt_no INTEGER NOT NULL CHECK (attempt_no BETWEEN 1 AND 3),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  route_status TEXT NOT NULL DEFAULT 'created' CHECK (route_status IN ('created','restock_notified','listing_hidden')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  stockout_episode_id TEXT REFERENCES merchant_product_stockout_episodes(id),
  UNIQUE (original_product_id, stockout_episode_id, attempt_no),
  CHECK (original_product_id <> receiving_product_id),
  CHECK (original_merchant_id <> receiving_merchant_id)
);

INSERT INTO stockout_referral_routes_rebuild_0394 (
  id,original_product_id,original_merchant_id,receiving_product_id,
  receiving_merchant_id,canonical_product_id,manufacturing_year,
  confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
  attempt_no,idempotency_key,route_status,created_at,stockout_episode_id
)
SELECT
  id,original_product_id,original_merchant_id,receiving_product_id,
  receiving_merchant_id,canonical_product_id,manufacturing_year,
  confirmed_fulfilled_sales,identity_verified,original_stock_at_route,
  attempt_no,idempotency_key,route_status,created_at,stockout_episode_id
FROM stockout_referral_routes;

DROP TABLE stockout_referral_routes;
ALTER TABLE stockout_referral_routes_rebuild_0394 RENAME TO stockout_referral_routes;

CREATE INDEX idx_stockout_routes_origin_created
  ON stockout_referral_routes(original_product_id,created_at);
CREATE INDEX idx_stockout_routes_episode
  ON stockout_referral_routes(stockout_episode_id,route_status);

-- Route-owned guards are recreated after the table swap.
CREATE TRIGGER trg_stockout_route_insert_verified_state
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN products receiver ON receiver.id=NEW.receiving_product_id
  WHERE origin.id=NEW.original_product_id
    AND origin.owner_id=NEW.original_merchant_id
    AND origin.stock=0 AND origin.status='active' AND origin.deleted_at IS NULL
    AND origin.canonical_product_id=NEW.canonical_product_id
    AND receiver.owner_id=NEW.receiving_merchant_id
    AND receiver.stock>0 AND receiver.status='active' AND receiver.deleted_at IS NULL
    AND receiver.canonical_product_id=NEW.canonical_product_id
    AND (
      SELECT COUNT(*) FROM orders completed
      WHERE completed.merchant_id=NEW.original_merchant_id
        AND completed.status='fulfilled'
        AND completed.canonical_product_id=NEW.canonical_product_id
    )>=3
    AND NEW.confirmed_fulfilled_sales<=(
      SELECT COUNT(*) FROM orders completed
      WHERE completed.merchant_id=NEW.original_merchant_id
        AND completed.status='fulfilled'
        AND completed.canonical_product_id=NEW.canonical_product_id
    )
)
BEGIN
  SELECT RAISE(ABORT,'stockout route requires three real fulfilled sales of the exact canonical product');
END;

CREATE TRIGGER trg_stockout_route_immutable
BEFORE UPDATE ON stockout_referral_routes
WHEN NEW.id IS NOT OLD.id
  OR NEW.original_product_id IS NOT OLD.original_product_id
  OR NEW.original_merchant_id IS NOT OLD.original_merchant_id
  OR NEW.receiving_product_id IS NOT OLD.receiving_product_id
  OR NEW.receiving_merchant_id IS NOT OLD.receiving_merchant_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.manufacturing_year IS NOT OLD.manufacturing_year
  OR NEW.confirmed_fulfilled_sales IS NOT OLD.confirmed_fulfilled_sales
  OR NEW.identity_verified IS NOT OLD.identity_verified
  OR NEW.original_stock_at_route IS NOT OLD.original_stock_at_route
  OR NEW.attempt_no IS NOT OLD.attempt_no
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.stockout_episode_id IS NOT OLD.stockout_episode_id
  OR NOT (
    (OLD.route_status='created' AND NEW.route_status IN ('created','restock_notified','listing_hidden'))
    OR (OLD.route_status='restock_notified' AND NEW.route_status IN ('restock_notified','listing_hidden'))
    OR (OLD.route_status='listing_hidden' AND NEW.route_status='listing_hidden')
  )
BEGIN
  SELECT RAISE(ABORT,'stockout route identity is immutable or status transition is invalid');
END;

CREATE TRIGGER trg_stockout_route_no_delete
BEFORE DELETE ON stockout_referral_routes
BEGIN
  SELECT RAISE(ABORT,'stockout route records are append-only');
END;

CREATE TRIGGER trg_stockout_route_sequential_attempt
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.attempt_no <> (
  SELECT COUNT(*)+1 FROM stockout_referral_routes
  WHERE original_product_id=NEW.original_product_id
    AND stockout_episode_id=NEW.stockout_episode_id
)
OR EXISTS (
  SELECT 1 FROM stockout_referral_routes
  WHERE original_product_id=NEW.original_product_id
    AND stockout_episode_id=NEW.stockout_episode_id
    AND receiving_merchant_id=NEW.receiving_merchant_id
)
BEGIN
  SELECT RAISE(ABORT,'stockout route attempt must be sequential within its episode and use a new receiving merchant');
END;

CREATE TRIGGER trg_stockout_route_canonical_identity_verified
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1 FROM canonical_product_identities identity
  WHERE identity.id=NEW.canonical_product_id
    AND identity.verification_status='verified'
    AND identity.canonical_key IS NOT NULL
    AND length(trim(identity.canonical_key))>0
)
BEGIN
  SELECT RAISE(ABORT,'stockout route requires a verified canonical product identity');
END;

CREATE TRIGGER trg_stockout_route_year_and_fulfilled_sales_guard
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1 FROM products origin
  JOIN canonical_product_identities identity ON identity.id=origin.canonical_product_id
  WHERE origin.id=NEW.original_product_id
    AND origin.canonical_product_id=NEW.canonical_product_id
    AND identity.verification_status='verified'
    AND json_valid(identity.canonical_key)
    AND lower(trim(NEW.manufacturing_year))=json_extract(identity.canonical_key,'$[2]')
    AND (
      SELECT COUNT(*) FROM orders fulfilled_order
      WHERE fulfilled_order.product_id=origin.id
        AND fulfilled_order.status='fulfilled'
    )>=3
)
BEGIN
  SELECT RAISE(ABORT,'stockout route requires matching verified manufacturing year and three persisted fulfilled sales');
END;

CREATE TRIGGER trg_stockout_route_hide_requires_final_notified_attempt
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='listing_hidden'
  AND NOT (OLD.route_status='restock_notified' AND OLD.attempt_no=3)
BEGIN
  SELECT RAISE(ABORT,'stockout listing can be hidden only after notification on the third referral attempt');
END;

CREATE TRIGGER trg_stockout_route_next_attempt_requires_notification
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.attempt_no>1
  AND NOT EXISTS (
    SELECT 1 FROM stockout_referral_routes previous_route
    WHERE previous_route.original_product_id=NEW.original_product_id
      AND previous_route.stockout_episode_id=NEW.stockout_episode_id
      AND previous_route.attempt_no=NEW.attempt_no-1
      AND previous_route.route_status='restock_notified'
  )
BEGIN
  SELECT RAISE(ABORT,'stockout reroute requires notification of the previous attempt in the same episode');
END;

CREATE TRIGGER trg_stockout_route_status_requires_both_notifications
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='restock_notified'
  AND OLD.route_status='created'
  AND (
    (SELECT COUNT(*) FROM user_notifications n
     WHERE n.route_id=NEW.id AND n.kind='stockout_referral'
       AND n.user_id IN (NEW.original_merchant_id,NEW.receiving_merchant_id))<>2
    OR NEW.original_merchant_id=NEW.receiving_merchant_id
    OR NOT EXISTS (
      SELECT 1 FROM merchant_product_stockout_episodes episode
      WHERE episode.id=NEW.stockout_episode_id
        AND episode.merchant_id=NEW.original_merchant_id
        AND episode.canonical_product_id=NEW.canonical_product_id
        AND episode.status='open'
    )
  )
BEGIN
  SELECT RAISE(ABORT,'stockout route cannot be marked notified until both merchants have durable notifications');
END;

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

CREATE TRIGGER trg_stockout_terminal_hide_requires_open_zero_stock_origin
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='listing_hidden'
  AND OLD.route_status<>'listing_hidden'
  AND NOT EXISTS (
    SELECT 1 FROM products origin
    JOIN merchant_product_stockout_episodes episode
      ON episode.id=NEW.stockout_episode_id
     AND episode.merchant_id=NEW.original_merchant_id
     AND episode.canonical_product_id=NEW.canonical_product_id
     AND episode.status='open'
    WHERE origin.id=NEW.original_product_id
      AND origin.owner_id=NEW.original_merchant_id
      AND origin.canonical_product_id=NEW.canonical_product_id
      AND origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0
      AND NOT EXISTS (
        SELECT 1 FROM orders pending_order
        WHERE pending_order.product_id=NEW.original_product_id
          AND pending_order.status IN ('pending','accepted')
      )
      AND NOT EXISTS (
        SELECT 1 FROM products inventory
        WHERE inventory.owner_id=NEW.original_merchant_id
          AND inventory.canonical_product_id=NEW.canonical_product_id
          AND inventory.deleted_at IS NULL AND inventory.stock>0
      )
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout route requires an open episode and active zero-stock origin listing');
END;

CREATE TRIGGER trg_stockout_route_insert_requires_created_status
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.route_status<>'created'
BEGIN
  SELECT RAISE(ABORT,'stockout route must begin in created status');
END;

CREATE TRIGGER trg_stockout_route_reject_replacement
BEFORE INSERT ON stockout_referral_routes
WHEN EXISTS (
  SELECT 1 FROM stockout_referral_routes existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (existing.original_product_id=NEW.original_product_id
       AND existing.stockout_episode_id=NEW.stockout_episode_id
       AND existing.attempt_no=NEW.attempt_no)
)
BEGIN
  SELECT RAISE(ABORT,'stockout route records are append-only and cannot be replaced');
END;

-- Validate that the rebuild retained every child-ledger reference.
PRAGMA foreign_key_check;
PRAGMA defer_foreign_keys = OFF;
