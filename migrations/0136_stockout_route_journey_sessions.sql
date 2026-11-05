-- Additive, order-scoped stockout route journey ledger.
-- Reusable stockout_referral_routes remain shared edges; journey rows represent one traversal.
CREATE TABLE stockout_route_chain_sessions (
  id TEXT PRIMARY KEY,
  starting_route_id TEXT NOT NULL REFERENCES stockout_referral_routes(id),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  resolution_policy_version TEXT NOT NULL CHECK (length(trim(resolution_policy_version)) > 0),
  status TEXT NOT NULL DEFAULT 'resolved'
    CHECK (status IN ('resolved','order_pending','fulfilled','cancelled')),
  order_id TEXT UNIQUE REFERENCES orders(id),
  terminal_hop_id TEXT,
  path_snapshot_json TEXT,
  path_snapshot_sha256 TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (status = 'resolved' AND order_id IS NULL AND terminal_hop_id IS NULL
      AND path_snapshot_json IS NULL AND path_snapshot_sha256 IS NULL)
    OR
    (status IN ('order_pending','fulfilled','cancelled')
      AND order_id IS NOT NULL AND terminal_hop_id IS NOT NULL
      AND path_snapshot_json IS NOT NULL AND json_valid(path_snapshot_json)
      AND path_snapshot_sha256 IS NOT NULL AND length(path_snapshot_sha256) = 64
      AND path_snapshot_sha256 NOT GLOB '*[^0-9a-f]*')
  )
);

CREATE TABLE stockout_route_chain_hops (
  id TEXT PRIMARY KEY,
  journey_id TEXT NOT NULL REFERENCES stockout_route_chain_sessions(id),
  hop_index INTEGER NOT NULL CHECK (hop_index BETWEEN 1 AND 4),
  route_id TEXT NOT NULL REFERENCES stockout_referral_routes(id),
  predecessor_hop_id TEXT REFERENCES stockout_route_chain_hops(id),
  original_product_id TEXT NOT NULL REFERENCES products(id),
  original_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_product_id TEXT NOT NULL REFERENCES products(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  manufacturing_year TEXT NOT NULL,
  route_status_snapshot TEXT NOT NULL CHECK (route_status_snapshot IN ('restock_notified','listing_hidden')),
  append_idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (journey_id, hop_index),
  UNIQUE (journey_id, route_id),
  UNIQUE (journey_id, id),
  UNIQUE (journey_id, predecessor_hop_id),
  CHECK (original_product_id <> receiving_product_id),
  CHECK (original_merchant_id <> receiving_merchant_id),
  CHECK ((hop_index = 1 AND predecessor_hop_id IS NULL AND append_idempotency_key IS NULL)
      OR (hop_index > 1 AND predecessor_hop_id IS NOT NULL AND append_idempotency_key IS NOT NULL))
);

CREATE INDEX idx_stockout_route_chain_hops_route
  ON stockout_route_chain_hops(route_id, journey_id);

CREATE TABLE stockout_route_chain_events (
  id TEXT PRIMARY KEY,
  journey_id TEXT NOT NULL REFERENCES stockout_route_chain_sessions(id),
  order_id TEXT REFERENCES orders(id),
  from_status TEXT CHECK (from_status IS NULL OR from_status IN ('resolved','order_pending')),
  to_status TEXT NOT NULL CHECK (to_status IN ('resolved','order_pending','fulfilled','cancelled')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE stockout_route_order_intents
  ADD COLUMN journey_id TEXT REFERENCES stockout_route_chain_sessions(id);
ALTER TABLE stockout_route_order_intents
  ADD COLUMN terminal_hop_id TEXT REFERENCES stockout_route_chain_hops(id);
ALTER TABLE stockout_route_order_intents
  ADD COLUMN path_snapshot_sha256 TEXT;

ALTER TABLE stockout_route_fulfilled_evidence
  ADD COLUMN journey_id TEXT REFERENCES stockout_route_chain_sessions(id);
ALTER TABLE stockout_route_fulfilled_evidence
  ADD COLUMN terminal_hop_id TEXT REFERENCES stockout_route_chain_hops(id);
ALTER TABLE stockout_route_fulfilled_evidence
  ADD COLUMN path_snapshot_sha256 TEXT;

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

CREATE TRIGGER trg_stockout_route_chain_hop_no_update
BEFORE UPDATE ON stockout_route_chain_hops
BEGIN
  SELECT RAISE(ABORT, 'journey hops are immutable');
END;

CREATE TRIGGER trg_stockout_route_chain_hop_no_delete
BEFORE DELETE ON stockout_route_chain_hops
BEGIN
  SELECT RAISE(ABORT, 'journey hops are append-only');
END;

CREATE TRIGGER trg_stockout_route_chain_session_update_guard
BEFORE UPDATE ON stockout_route_chain_sessions
WHEN NEW.id IS NOT OLD.id
  OR NEW.starting_route_id IS NOT OLD.starting_route_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.resolution_policy_version IS NOT OLD.resolution_policy_version
  OR NEW.created_at IS NOT OLD.created_at
  OR NOT (
    (
      OLD.status = 'resolved' AND NEW.status = 'order_pending'
      AND NEW.order_id IS NOT NULL
      AND NEW.terminal_hop_id IS NOT NULL
      AND NEW.path_snapshot_json IS NOT NULL
      AND length(NEW.path_snapshot_sha256) = 64
      AND EXISTS (
        SELECT 1 FROM orders o
        JOIN stockout_route_order_intents i ON i.order_id = o.id
        JOIN stockout_route_chain_hops h ON h.id = NEW.terminal_hop_id
        WHERE o.id = NEW.order_id AND o.status = 'pending'
          AND i.journey_id = NEW.id AND i.terminal_hop_id = h.id
          AND i.path_snapshot_sha256 = NEW.path_snapshot_sha256
          AND h.journey_id = NEW.id
          AND h.hop_index = (SELECT MAX(last_hop.hop_index)
                             FROM stockout_route_chain_hops last_hop
                             WHERE last_hop.journey_id = NEW.id)
          AND i.route_id = h.route_id
      )
    )
    OR
    (
      OLD.status = 'order_pending' AND NEW.status = 'cancelled'
      AND NEW.order_id IS OLD.order_id
      AND NEW.terminal_hop_id IS OLD.terminal_hop_id
      AND NEW.path_snapshot_json IS OLD.path_snapshot_json
      AND NEW.path_snapshot_sha256 IS OLD.path_snapshot_sha256
      AND EXISTS (SELECT 1 FROM orders o WHERE o.id = OLD.order_id AND o.status = 'cancelled')
      AND NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id = OLD.order_id)
      AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = OLD.order_id AND e.event_type = 'cancelled')
    )
    OR
    (
      OLD.status = 'order_pending' AND NEW.status = 'fulfilled'
      AND NEW.order_id IS OLD.order_id
      AND NEW.terminal_hop_id IS OLD.terminal_hop_id
      AND NEW.path_snapshot_json IS OLD.path_snapshot_json
      AND NEW.path_snapshot_sha256 IS OLD.path_snapshot_sha256
      AND EXISTS (
        SELECT 1 FROM orders o
        JOIN commission_allocations a ON a.order_id = o.id
        JOIN stockout_route_fulfilled_evidence e ON e.order_id = o.id
        WHERE o.id = OLD.order_id AND o.status = 'fulfilled'
          AND e.journey_id = OLD.id
          AND e.terminal_hop_id = OLD.terminal_hop_id
          AND e.path_snapshot_sha256 = OLD.path_snapshot_sha256
          AND a.id IS NOT NULL
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'invalid or incomplete stockout journey state transition');
END;

CREATE TRIGGER trg_stockout_route_chain_session_no_delete
BEFORE DELETE ON stockout_route_chain_sessions
BEGIN
  SELECT RAISE(ABORT, 'journey sessions are append-only');
END;

CREATE TRIGGER trg_stockout_route_chain_event_insert_guard
BEFORE INSERT ON stockout_route_chain_events
WHEN NOT EXISTS (
  SELECT 1 FROM stockout_route_chain_sessions s
  WHERE s.id = NEW.journey_id
    AND s.status = NEW.to_status
    AND s.order_id IS NEW.order_id
    AND (
      (NEW.from_status IS NULL AND NEW.to_status = 'resolved')
      OR (NEW.from_status = 'resolved' AND NEW.to_status = 'order_pending')
      OR (NEW.from_status = 'order_pending' AND NEW.to_status IN ('fulfilled','cancelled'))
    )
)
BEGIN
  SELECT RAISE(ABORT, 'journey event must describe a persisted valid state transition');
END;

CREATE TRIGGER trg_stockout_route_chain_event_no_update
BEFORE UPDATE ON stockout_route_chain_events
BEGIN
  SELECT RAISE(ABORT, 'journey events are append-only');
END;

CREATE TRIGGER trg_stockout_route_chain_event_no_delete
BEFORE DELETE ON stockout_route_chain_events
BEGIN
  SELECT RAISE(ABORT, 'journey events are append-only');
END;

CREATE TRIGGER trg_stockout_route_intent_journey_insert_guard
BEFORE INSERT ON stockout_route_order_intents
WHEN (NEW.journey_id IS NULL AND (NEW.terminal_hop_id IS NOT NULL OR NEW.path_snapshot_sha256 IS NOT NULL))
  OR (NEW.journey_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM stockout_route_chain_sessions s
    JOIN stockout_route_chain_hops h ON h.id = NEW.terminal_hop_id
    JOIN orders o ON o.id = NEW.order_id
    WHERE s.id = NEW.journey_id AND s.status = 'resolved'
      AND s.starting_route_id IS NOT NULL
      AND h.journey_id = s.id
      AND h.route_id = NEW.route_id
      AND h.hop_index = (SELECT MAX(last_hop.hop_index)
                         FROM stockout_route_chain_hops last_hop
                         WHERE last_hop.journey_id = s.id)
      AND o.status = 'pending'
      AND o.idempotency_key = NEW.idempotency_key
      AND length(NEW.path_snapshot_sha256) = 64
  ))
BEGIN
  SELECT RAISE(ABORT, 'journey route intent requires pending order and exact terminal hop');
END;

CREATE TRIGGER trg_stockout_route_intent_journey_immutable
BEFORE UPDATE ON stockout_route_order_intents
WHEN NEW.journey_id IS NOT OLD.journey_id
  OR NEW.terminal_hop_id IS NOT OLD.terminal_hop_id
  OR NEW.path_snapshot_sha256 IS NOT OLD.path_snapshot_sha256
BEGIN
  SELECT RAISE(ABORT, 'journey intent attribution is immutable');
END;

CREATE TRIGGER trg_stockout_route_fulfilled_evidence_journey_insert_guard
BEFORE INSERT ON stockout_route_fulfilled_evidence
WHEN (NEW.journey_id IS NULL AND (NEW.terminal_hop_id IS NOT NULL OR NEW.path_snapshot_sha256 IS NOT NULL))
  OR (NEW.journey_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM stockout_route_chain_sessions s
    JOIN stockout_route_chain_hops h ON h.id = NEW.terminal_hop_id
    JOIN stockout_route_order_intents i ON i.order_id = NEW.order_id
    JOIN orders o ON o.id = NEW.order_id
    JOIN commission_allocations a ON a.id = NEW.allocation_id AND a.order_id = o.id
    WHERE s.id = NEW.journey_id AND s.status = 'order_pending'
      AND s.order_id = o.id
      AND s.terminal_hop_id = h.id
      AND s.path_snapshot_sha256 = NEW.path_snapshot_sha256
      AND i.journey_id = s.id
      AND i.terminal_hop_id = h.id
      AND i.path_snapshot_sha256 = NEW.path_snapshot_sha256
      AND h.journey_id = s.id
      AND h.route_id = NEW.route_id
      AND o.status = 'fulfilled'
  ))
BEGIN
  SELECT RAISE(ABORT, 'journey fulfillment evidence requires exact session, order, allocation and snapshot');
END;
