-- Scope the three stockout referral attempts to one durable stockout episode.
-- Historical routes remain intact with a NULL episode reference; no episode is
-- inferred retrospectively. Every route created after this migration must bind
-- to the currently open episode for its merchant and canonical product.
PRAGMA defer_foreign_keys = ON;

-- This trigger is attached to stockout_route_order_intents, not the table being rebuilt.
-- SQLite validates its referenced table during DROP, so detach it and restore it after rename.
DROP TRIGGER IF EXISTS trg_stockout_route_intent_verified_insert;
DROP TRIGGER IF EXISTS trg_stockout_route_chain_session_insert_guard;
DROP TRIGGER IF EXISTS trg_stockout_route_chain_hop_insert_guard;
DROP TRIGGER IF EXISTS trg_stockout_route_fulfilled_evidence_valid_insert;

CREATE TABLE stockout_referral_routes_rebuilt (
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
  stockout_episode_id TEXT REFERENCES merchant_product_stockout_episodes(id),
  attempt_no INTEGER NOT NULL CHECK (attempt_no BETWEEN 1 AND 3),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  route_status TEXT NOT NULL DEFAULT 'created' CHECK (route_status IN ('created','restock_notified','listing_hidden')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (stockout_episode_id, attempt_no),
  CHECK (original_product_id <> receiving_product_id),
  CHECK (original_merchant_id <> receiving_merchant_id)
);

INSERT INTO stockout_referral_routes_rebuilt (
  id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,
  canonical_product_id,manufacturing_year,confirmed_fulfilled_sales,identity_verified,
  original_stock_at_route,stockout_episode_id,attempt_no,idempotency_key,route_status,created_at
)
SELECT id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,
       canonical_product_id,manufacturing_year,confirmed_fulfilled_sales,identity_verified,
       original_stock_at_route,NULL,attempt_no,idempotency_key,route_status,created_at
FROM stockout_referral_routes;

DROP TABLE stockout_referral_routes;
ALTER TABLE stockout_referral_routes_rebuilt RENAME TO stockout_referral_routes;

-- Restore journey guards whose owning tables are not part of this rebuild.
CREATE TRIGGER trg_stockout_route_chain_session_insert_guard
BEFORE INSERT ON stockout_route_chain_sessions
WHEN NEW.status <> 'resolved'
  OR NEW.order_id IS NOT NULL
  OR NEW.terminal_hop_id IS NOT NULL
  OR NEW.path_snapshot_json IS NOT NULL
  OR NEW.path_snapshot_sha256 IS NOT NULL
  OR NOT EXISTS (
    SELECT 1 FROM stockout_referral_routes r
    WHERE r.id = NEW.starting_route_id
      AND r.route_status IN ('restock_notified','listing_hidden')
  )
BEGIN
  SELECT RAISE(ABORT, 'journey session must start unresolved from a notified reusable route');
END;

CREATE TRIGGER trg_stockout_route_chain_hop_insert_guard
BEFORE INSERT ON stockout_route_chain_hops
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_route_chain_sessions s
  JOIN stockout_referral_routes r ON r.id = NEW.route_id
  WHERE s.id = NEW.journey_id
    AND s.status = 'resolved'
    AND s.order_id IS NULL
    AND r.route_status IN ('restock_notified','listing_hidden')
    AND r.original_product_id = NEW.original_product_id
    AND r.original_merchant_id = NEW.original_merchant_id
    AND r.receiving_product_id = NEW.receiving_product_id
    AND r.receiving_merchant_id = NEW.receiving_merchant_id
    AND r.canonical_product_id = NEW.canonical_product_id
    AND r.manufacturing_year = NEW.manufacturing_year
    AND r.route_status = NEW.route_status_snapshot
    AND (
      (NEW.hop_index = 1 AND NEW.predecessor_hop_id IS NULL
        AND s.starting_route_id = NEW.route_id)
      OR
      (NEW.hop_index > 1 AND EXISTS (
        SELECT 1 FROM stockout_route_chain_hops prior
        WHERE prior.id = NEW.predecessor_hop_id
          AND prior.journey_id = NEW.journey_id
          AND prior.hop_index = NEW.hop_index - 1
          AND prior.receiving_product_id = NEW.original_product_id
          AND prior.receiving_merchant_id = NEW.original_merchant_id
          AND prior.canonical_product_id = NEW.canonical_product_id
          AND prior.manufacturing_year = NEW.manufacturing_year
      ))
    )
    AND NOT EXISTS (
      SELECT 1 FROM stockout_route_chain_hops visited
      WHERE visited.journey_id = NEW.journey_id
        AND (
          visited.original_product_id = NEW.receiving_product_id
          OR visited.receiving_product_id = NEW.receiving_product_id
          OR visited.original_merchant_id = NEW.receiving_merchant_id
          OR visited.receiving_merchant_id = NEW.receiving_merchant_id
        )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'journey hop requires exact same-session predecessor and route snapshot');
END;

-- Restore the fulfilled-evidence guard whose owning table survives this rebuild.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_fulfilled_evidence_valid_insert
BEFORE INSERT ON stockout_route_fulfilled_evidence
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_route_order_intents i
  JOIN stockout_referral_routes r ON r.id = i.route_id
  JOIN orders o ON o.id = i.order_id
  JOIN commission_allocations a ON a.order_id = o.id
  JOIN products p ON p.id = o.product_id
  JOIN canonical_product_identities c ON c.id = i.canonical_product_id
  WHERE i.id = NEW.route_intent_id
    AND i.route_id = NEW.route_id
    AND i.order_id = NEW.order_id
    AND r.id = NEW.route_id
    AND o.status = 'fulfilled'
    AND o.product_id = i.receiving_product_id
    AND o.merchant_id = i.receiving_merchant_id
    AND o.canonical_product_id = i.canonical_product_id
    AND a.id = NEW.allocation_id
    AND a.order_id = o.id
    AND p.owner_id = i.receiving_merchant_id
    AND p.canonical_product_id = i.canonical_product_id
    AND c.verification_status = 'verified'
    AND NEW.canonical_product_id = i.canonical_product_id
    AND NEW.receiving_product_id = i.receiving_product_id
    AND NEW.receiving_merchant_id = i.receiving_merchant_id
)
BEGIN
  SELECT RAISE(ABORT, 'fulfilled route evidence requires matching fulfilled order and allocation');
END;

-- Restore the exact pending-order and verified-route guard after the canonical table exists.
CREATE TRIGGER IF NOT EXISTS trg_stockout_route_intent_verified_insert
BEFORE INSERT ON stockout_route_order_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN orders o ON o.id = NEW.order_id
  JOIN products p ON p.id = o.product_id
  JOIN canonical_product_identities c ON c.id = NEW.canonical_product_id
  WHERE r.id = NEW.route_id
    AND r.route_status IN ('restock_notified','listing_hidden')
    AND r.original_product_id = NEW.original_product_id
    AND r.original_merchant_id = NEW.original_merchant_id
    AND r.receiving_product_id = NEW.receiving_product_id
    AND r.receiving_merchant_id = NEW.receiving_merchant_id
    AND r.canonical_product_id = NEW.canonical_product_id
    AND r.manufacturing_year = NEW.manufacturing_year
    AND o.status = 'pending'
    AND o.idempotency_key = NEW.idempotency_key
    AND o.product_id = NEW.receiving_product_id
    AND o.merchant_id = NEW.receiving_merchant_id
    AND o.canonical_product_id = NEW.canonical_product_id
    AND p.owner_id = NEW.receiving_merchant_id
    AND p.canonical_product_id = NEW.canonical_product_id
    AND p.status = 'active'
    AND p.deleted_at IS NULL
    AND c.verification_status = 'verified'
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route intent requires a matching pending order and verified route');
END;

CREATE INDEX idx_stockout_routes_origin_created
  ON stockout_referral_routes(original_product_id,created_at);
CREATE INDEX idx_stockout_routes_episode_attempt
  ON stockout_referral_routes(stockout_episode_id,attempt_no,created_at);

-- New routes must bind to one open episode. Attempts and receiver uniqueness
-- are evaluated only within that episode, never across a merchant's history.
CREATE TRIGGER trg_stockout_route_episode_sequence_guard
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.stockout_episode_id IS NULL
  OR NEW.attempt_no <> (
    SELECT COUNT(*) + 1
    FROM stockout_referral_routes
    WHERE stockout_episode_id = NEW.stockout_episode_id
  )
  OR EXISTS (
    SELECT 1 FROM stockout_referral_routes
    WHERE stockout_episode_id = NEW.stockout_episode_id
      AND receiving_merchant_id = NEW.receiving_merchant_id
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout route attempt must be sequential and use a new receiving merchant within its episode');
END;

CREATE TRIGGER trg_stockout_route_requires_open_merchant_product_episode
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1 FROM merchant_product_stockout_episodes e
  WHERE e.id=NEW.stockout_episode_id
    AND e.merchant_id=NEW.original_merchant_id
    AND e.canonical_product_id=NEW.canonical_product_id
    AND e.status='open'
)
OR EXISTS (
  SELECT 1 FROM products p
  WHERE p.owner_id=NEW.original_merchant_id
    AND p.canonical_product_id=NEW.canonical_product_id
    AND p.deleted_at IS NULL AND p.stock>0
)
BEGIN
  SELECT RAISE(ABORT,'stockout route requires its exact open merchant-level episode and zero aggregate canonical-product stock');
END;

CREATE TRIGGER trg_stockout_route_insert_verified_state
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN products receiver ON receiver.id=NEW.receiving_product_id
  WHERE origin.id=NEW.original_product_id
    AND origin.owner_id=NEW.original_merchant_id
    AND origin.stock=0
    AND origin.status='active'
    AND origin.deleted_at IS NULL
    AND origin.canonical_product_id=NEW.canonical_product_id
    AND receiver.owner_id=NEW.receiving_merchant_id
    AND receiver.stock>0
    AND receiver.status='active'
    AND receiver.deleted_at IS NULL
    AND receiver.canonical_product_id=NEW.canonical_product_id
    AND (
      SELECT COUNT(*) FROM orders completed
      WHERE completed.merchant_id=NEW.original_merchant_id
        AND completed.status='fulfilled'
        AND completed.canonical_product_id=NEW.canonical_product_id
    ) >= 3
    AND NEW.confirmed_fulfilled_sales <= (
      SELECT COUNT(*) FROM orders completed
      WHERE completed.merchant_id=NEW.original_merchant_id
        AND completed.status='fulfilled'
        AND completed.canonical_product_id=NEW.canonical_product_id
    )
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires three real fulfilled sales of the exact canonical product');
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
  SELECT RAISE(ABORT, 'stockout route requires a verified canonical product identity');
END;

CREATE TRIGGER trg_stockout_route_verified_year_guard
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1
  FROM products origin
  JOIN canonical_product_identities identity ON identity.id=origin.canonical_product_id
  WHERE origin.id=NEW.original_product_id
    AND origin.canonical_product_id=NEW.canonical_product_id
    AND identity.verification_status='verified'
    AND json_valid(identity.canonical_key)
    AND lower(trim(NEW.manufacturing_year))=
        lower(trim(json_extract(identity.canonical_key,'$[2]')))
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route requires matching verified manufacturing year');
END;

CREATE TRIGGER trg_stockout_route_next_attempt_requires_notification
BEFORE INSERT ON stockout_referral_routes
WHEN NEW.attempt_no>1
  AND NOT EXISTS (
    SELECT 1 FROM stockout_referral_routes previous_route
    WHERE previous_route.stockout_episode_id=NEW.stockout_episode_id
      AND previous_route.attempt_no=NEW.attempt_no-1
      AND previous_route.route_status='restock_notified'
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout reroute requires notification of the previous attempt in the same episode');
END;

CREATE TRIGGER trg_stockout_route_receiver_must_be_merchant
BEFORE INSERT ON stockout_referral_routes
WHEN NOT EXISTS (
  SELECT 1 FROM users receiver_owner
  JOIN products receiver ON receiver.owner_id=receiver_owner.id
  WHERE receiver.id=NEW.receiving_product_id
    AND receiver_owner.id=NEW.receiving_merchant_id
    AND receiver_owner.role='merchant'
)
BEGIN
  SELECT RAISE(ABORT, 'stockout route receiver must be owned by a merchant account');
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
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout route cannot be marked notified until both merchants have durable notifications');
END;

CREATE TRIGGER trg_stockout_route_hide_requires_final_notified_attempt
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='listing_hidden'
  AND NOT (
    OLD.route_status='restock_notified'
    AND OLD.attempt_no=3
    AND NEW.stockout_episode_id IS OLD.stockout_episode_id
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout listing can be hidden only after notification on the third attempt of its episode');
END;

CREATE TRIGGER trg_stockout_final_route_hides_origin_product
AFTER UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='listing_hidden'
  AND OLD.route_status<>'listing_hidden'
  AND NEW.attempt_no=3
BEGIN
  UPDATE products
  SET status='paused',deleted_at=COALESCE(deleted_at,datetime('now'))
  WHERE id=NEW.original_product_id
    AND owner_id=NEW.original_merchant_id
    AND stock=0 AND status='active' AND deleted_at IS NULL;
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
  OR NEW.stockout_episode_id IS NOT OLD.stockout_episode_id
  OR NEW.attempt_no IS NOT OLD.attempt_no
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.created_at IS NOT OLD.created_at
  OR NOT (
    (OLD.route_status='created' AND NEW.route_status IN ('created','restock_notified','listing_hidden'))
    OR (OLD.route_status='restock_notified' AND NEW.route_status IN ('restock_notified','listing_hidden'))
    OR (OLD.route_status='listing_hidden' AND NEW.route_status='listing_hidden')
  )
BEGIN
  SELECT RAISE(ABORT, 'stockout route identity is immutable or status transition is invalid');
END;

CREATE TRIGGER trg_stockout_route_no_delete
BEFORE DELETE ON stockout_referral_routes
BEGIN
  SELECT RAISE(ABORT, 'stockout route records are append-only');
END;

PRAGMA foreign_key_check;
PRAGMA defer_foreign_keys = OFF;
