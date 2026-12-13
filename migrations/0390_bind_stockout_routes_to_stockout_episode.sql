-- Bind each referral route to the exact merchant/canonical stockout episode
-- that authorized it. Historical rows are associated only when their creation
-- timestamp falls inside an episode's observed lifetime. A uniquely backfillable
-- open episode is used for legacy rows; ambiguous rows remain NULL and force
-- restock closure to fail closed instead of guessing which cycle owns the route.
ALTER TABLE stockout_referral_routes
  ADD COLUMN stockout_episode_id TEXT REFERENCES merchant_product_stockout_episodes(id);

-- The original immutable trigger must be temporarily removed for this one-time
-- schema backfill, then restored with the new episode identity included.
DROP TRIGGER IF EXISTS trg_stockout_route_immutable;

UPDATE stockout_referral_routes
SET stockout_episode_id=(
  SELECT episode.id
  FROM merchant_product_stockout_episodes episode
  WHERE episode.merchant_id=stockout_referral_routes.original_merchant_id
    AND episode.canonical_product_id=stockout_referral_routes.canonical_product_id
    AND (
      (
        datetime(episode.opened_at)<=datetime(stockout_referral_routes.created_at)
        AND (episode.closed_at IS NULL OR datetime(episode.closed_at)>=datetime(stockout_referral_routes.created_at))
      )
      OR (
        episode.status='open'
        AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes only_episode
             WHERE only_episode.merchant_id=stockout_referral_routes.original_merchant_id
               AND only_episode.canonical_product_id=stockout_referral_routes.canonical_product_id)=1
      )
    )
  ORDER BY episode.episode_number DESC
  LIMIT 1
);

CREATE TRIGGER trg_stockout_route_immutable
BEFORE UPDATE ON stockout_referral_routes
WHEN NEW.id <> OLD.id
  OR NEW.original_product_id <> OLD.original_product_id
  OR NEW.original_merchant_id <> OLD.original_merchant_id
  OR NEW.receiving_product_id <> OLD.receiving_product_id
  OR NEW.receiving_merchant_id <> OLD.receiving_merchant_id
  OR NEW.canonical_product_id <> OLD.canonical_product_id
  OR NEW.manufacturing_year <> OLD.manufacturing_year
  OR NEW.confirmed_fulfilled_sales <> OLD.confirmed_fulfilled_sales
  OR NEW.identity_verified <> OLD.identity_verified
  OR NEW.original_stock_at_route <> OLD.original_stock_at_route
  OR NEW.attempt_no <> OLD.attempt_no
  OR NEW.idempotency_key <> OLD.idempotency_key
  OR NEW.created_at <> OLD.created_at
  OR NEW.stockout_episode_id IS NOT OLD.stockout_episode_id
  OR NOT (
    (OLD.route_status='created' AND NEW.route_status IN ('created','restock_notified','listing_hidden'))
    OR (OLD.route_status='restock_notified' AND NEW.route_status IN ('restock_notified','listing_hidden'))
    OR (OLD.route_status='listing_hidden' AND NEW.route_status='listing_hidden')
  )
BEGIN
  SELECT RAISE(ABORT,'stockout route identity is immutable or status transition is invalid');
END;

CREATE INDEX idx_stockout_routes_episode
  ON stockout_referral_routes(stockout_episode_id,route_status);

-- Journey sessions, hops and order intents may only be created against the
-- exact still-open episode captured by their reusable route.
DROP TRIGGER IF EXISTS trg_stockout_route_chain_session_insert_guard;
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
      AND EXISTS (
        SELECT 1 FROM merchant_product_stockout_episodes episode
        WHERE episode.id=r.stockout_episode_id
          AND episode.merchant_id=r.original_merchant_id
          AND episode.canonical_product_id=r.canonical_product_id
          AND episode.status='open'
      )
  )
BEGIN
  SELECT RAISE(ABORT, 'journey session must start unresolved from a notified reusable route');
END;

DROP TRIGGER IF EXISTS trg_stockout_route_chain_hop_insert_guard;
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
    AND EXISTS (
      SELECT 1 FROM merchant_product_stockout_episodes episode
      WHERE episode.id=r.stockout_episode_id
        AND episode.merchant_id=r.original_merchant_id
        AND episode.canonical_product_id=r.canonical_product_id
        AND episode.status='open'
    )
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

DROP TRIGGER IF EXISTS trg_stockout_route_intent_journey_insert_guard;
CREATE TRIGGER trg_stockout_route_intent_journey_insert_guard
BEFORE INSERT ON stockout_route_order_intents
WHEN (NEW.journey_id IS NULL AND (NEW.terminal_hop_id IS NOT NULL OR NEW.path_snapshot_sha256 IS NOT NULL))
  OR NOT EXISTS (
    SELECT 1 FROM stockout_referral_routes active_route
    JOIN merchant_product_stockout_episodes active_episode
      ON active_episode.id=active_route.stockout_episode_id
     AND active_episode.merchant_id=active_route.original_merchant_id
     AND active_episode.canonical_product_id=active_route.canonical_product_id
     AND active_episode.status='open'
    WHERE active_route.id=NEW.route_id
  )
  OR (NEW.journey_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM stockout_route_chain_sessions s
    JOIN stockout_route_chain_hops h ON h.id = NEW.terminal_hop_id
    JOIN stockout_referral_routes route ON route.id=NEW.route_id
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
      AND EXISTS (
        SELECT 1 FROM merchant_product_stockout_episodes episode
        WHERE episode.id=route.stockout_episode_id
          AND episode.merchant_id=route.original_merchant_id
          AND episode.canonical_product_id=route.canonical_product_id
          AND episode.status='open'
      )
  ))
BEGIN
  SELECT RAISE(ABORT, 'journey route intent requires pending order and exact terminal hop');
END;

-- A route may become notified only while its own stockout episode is still open.
DROP TRIGGER IF EXISTS trg_stockout_route_status_requires_both_notifications;
CREATE TRIGGER trg_stockout_route_status_requires_both_notifications
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='restock_notified'
  AND OLD.route_status='created'
  AND (
    (SELECT COUNT(*)
     FROM user_notifications n
     WHERE n.route_id=NEW.id
       AND n.kind='stockout_referral'
       AND n.user_id IN (NEW.original_merchant_id,NEW.receiving_merchant_id)) <> 2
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

-- Terminal hiding is valid only inside the exact episode captured by the route.
DROP TRIGGER IF EXISTS trg_stockout_terminal_hide_requires_open_zero_stock_origin;
CREATE TRIGGER trg_stockout_terminal_hide_requires_open_zero_stock_origin
BEFORE UPDATE OF route_status ON stockout_referral_routes
WHEN NEW.route_status='listing_hidden'
  AND OLD.route_status<>'listing_hidden'
  AND NOT EXISTS (
    SELECT 1
    FROM products origin
    JOIN merchant_product_stockout_episodes episode
      ON episode.id=NEW.stockout_episode_id
     AND episode.merchant_id=NEW.original_merchant_id
     AND episode.canonical_product_id=NEW.canonical_product_id
     AND episode.status='open'
    WHERE origin.id=NEW.original_product_id
      AND origin.owner_id=NEW.original_merchant_id
      AND origin.canonical_product_id=NEW.canonical_product_id
      AND origin.status='active'
      AND origin.deleted_at IS NULL
      AND origin.stock=0
      AND NOT EXISTS (
        SELECT 1 FROM orders pending_order
        WHERE pending_order.product_id=NEW.original_product_id
          AND pending_order.status IN ('pending','accepted')
      )
      AND NOT EXISTS (
        SELECT 1 FROM products inventory
        WHERE inventory.owner_id=NEW.original_merchant_id
          AND inventory.canonical_product_id=NEW.canonical_product_id
          AND inventory.deleted_at IS NULL
          AND inventory.stock>0
      )
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout route requires an open episode and active zero-stock origin listing');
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

-- The terminal-hide exception is scoped to the episode that owns the terminal
-- route. Historical terminal routes must not force every later episode to use
-- new_listing_stock; ordinary replenishment closes subsequent episodes normally.
DROP TRIGGER IF EXISTS trg_stockout_episode_update_guard;
CREATE TRIGGER trg_stockout_episode_update_guard
BEFORE UPDATE ON merchant_product_stockout_episodes
WHEN NEW.id IS NOT OLD.id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR NEW.episode_number IS NOT OLD.episode_number
  OR NEW.opening_reason IS NOT OLD.opening_reason
  OR NEW.opened_at IS NOT OLD.opened_at
  OR NEW.opened_after_restock_event_rowid IS NOT OLD.opened_after_restock_event_rowid
  OR NOT (
    (
      OLD.status='open' AND NEW.status='open'
      AND NEW.closed_at IS OLD.closed_at
      AND NEW.closed_by_restock_event_id IS OLD.closed_by_restock_event_id
      AND (
        NEW.opened_after_restock_event_sequence IS OLD.opened_after_restock_event_sequence
        OR (
          OLD.opened_after_restock_event_sequence=0
          AND NEW.opened_after_restock_event_sequence=(
            SELECT COALESCE(MAX(s.sequence_id),0)
            FROM merchant_product_restock_event_sequences s
            JOIN merchant_product_restock_events r ON r.id=s.restock_event_id
            WHERE r.merchant_id=OLD.merchant_id
              AND r.canonical_product_id=OLD.canonical_product_id
          )
        )
      )
    )
    OR (
      OLD.status='open' AND NEW.status='closed'
      AND NEW.opened_after_restock_event_sequence IS OLD.opened_after_restock_event_sequence
      AND NEW.closed_at IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM merchant_product_restock_events r
        JOIN merchant_product_restock_event_sequences s ON s.restock_event_id=r.id
        JOIN products p
          ON p.id=r.product_id
         AND p.owner_id=r.merchant_id
         AND p.canonical_product_id=r.canonical_product_id
        WHERE r.id=NEW.closed_by_restock_event_id
          AND s.sequence_id>OLD.opened_after_restock_event_sequence
          AND r.merchant_id=OLD.merchant_id
          AND r.canonical_product_id=OLD.canonical_product_id
          AND r.actor_user_id=OLD.merchant_id
          AND r.event_kind IN ('merchant_restock','new_listing_stock')
          AND NEW.closed_at IS r.created_at
          AND p.status='active'
          AND p.deleted_at IS NULL
          AND p.stock=r.stock_after
          AND p.stock>0
          AND (
            NOT EXISTS (
              SELECT 1 FROM stockout_referral_routes terminal
              WHERE (terminal.stockout_episode_id=OLD.id OR terminal.stockout_episode_id IS NULL)
                AND terminal.original_merchant_id=OLD.merchant_id
                AND terminal.canonical_product_id=OLD.canonical_product_id
                AND terminal.attempt_no=3
                AND terminal.route_status='listing_hidden'
            )
            OR (
              r.event_kind='new_listing_stock'
              AND EXISTS (
                SELECT 1 FROM canonical_product_identities identity
                WHERE identity.id=OLD.canonical_product_id
                  AND identity.verification_status='verified'
              )
              AND NOT EXISTS (
                SELECT 1 FROM stockout_referral_routes terminal
                WHERE (terminal.stockout_episode_id=OLD.id OR terminal.stockout_episode_id IS NULL)
                  AND terminal.original_product_id=r.product_id
                  AND terminal.original_merchant_id=OLD.merchant_id
                  AND terminal.canonical_product_id=OLD.canonical_product_id
                  AND terminal.attempt_no=3
                  AND terminal.route_status='listing_hidden'
              )
            )
          )
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT,'stockout episode update requires immutable identity and a fresh sequenced replenishment event');
END;
