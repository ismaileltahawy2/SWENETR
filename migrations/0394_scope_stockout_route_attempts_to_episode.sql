-- Re-scope the referral attempt sequence to the exact origin listing and stockout
-- episode. A replacement cycle may begin at attempt 1 without mutating or
-- reusing any historical route evidence from a closed episode.
--
-- Child route ledgers use NO ACTION foreign keys. Defer validation during the
-- same-name rebuild, preserve every route row and restore all route-owned
-- indexes/guards before checking the complete FK graph.
PRAGMA defer_foreign_keys = ON;

-- D1 reparses dependent trigger SQL when a referenced parent table is dropped.
-- Detach those guards for the table swap and restore their exact latest definitions below.
DROP TRIGGER IF EXISTS trg_stockout_route_intent_verified_insert;
DROP TRIGGER IF EXISTS trg_stockout_route_fulfilled_evidence_valid_insert;
DROP TRIGGER IF EXISTS trg_stockout_route_chain_session_insert_guard;
DROP TRIGGER IF EXISTS trg_stockout_route_chain_hop_insert_guard;
DROP TRIGGER IF EXISTS trg_stockout_route_fulfilled_evidence_journey_insert_guard;
DROP TRIGGER IF EXISTS trg_stockout_route_intent_journey_insert_guard;
DROP TRIGGER IF EXISTS trg_stockout_episode_update_guard;
DROP TRIGGER IF EXISTS trg_stockout_origin_listing_delete_lock_while_episode_open;
DROP TRIGGER IF EXISTS trg_stockout_origin_listing_lock_while_episode_open;
DROP TRIGGER IF EXISTS trg_stockout_terminal_hidden_listing_no_reopen;
DROP TRIGGER IF EXISTS trg_stockout_terminal_hidden_listing_no_delete;
DROP TRIGGER IF EXISTS trg_stockout_terminal_hidden_listing_no_replace;
DROP TRIGGER IF EXISTS trg_products_with_order_history_reject_delete;
DROP TRIGGER IF EXISTS trg_stockout_terminal_origin_restock_reject;
DROP TRIGGER IF EXISTS trg_stockout_terminal_new_listing_restock_guard;
DROP TRIGGER IF EXISTS trg_products_reject_replacement;
DROP TRIGGER IF EXISTS trg_pending_horizontal_eligibility_insert_guard;
DROP TRIGGER IF EXISTS trg_horizontal_referral_eligibility_decision_insert_guard;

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

-- Restore external product and eligibility guards that depend on the rebuilt route table.
CREATE TRIGGER trg_products_reject_replacement
BEFORE INSERT ON products
WHEN EXISTS (
  SELECT 1 FROM products existing
  WHERE existing.id=NEW.id
    AND NOT EXISTS (
      SELECT 1 FROM merchant_product_stockout_episodes episode
      WHERE episode.merchant_id=existing.owner_id
        AND episode.canonical_product_id=existing.canonical_product_id
        AND episode.status='open'
    )
    AND NOT EXISTS (
      SELECT 1 FROM stockout_referral_routes terminal
      WHERE terminal.original_product_id=existing.id
        AND terminal.original_merchant_id=existing.owner_id
        AND terminal.canonical_product_id=existing.canonical_product_id
        AND terminal.attempt_no=3
        AND terminal.route_status='listing_hidden'
        AND existing.status='paused'
    )
)
BEGIN
  SELECT RAISE(ABORT,'product records cannot be replaced; use the authorized update workflow');
END;

CREATE TRIGGER trg_pending_horizontal_eligibility_insert_guard
BEFORE INSERT ON commission_pending_horizontal_referral_eligibility_decisions
WHEN NEW.idempotency_key<>'commission-pending-horizontal-eligibility:' || NEW.vault_id || ':' || NEW.merchant_id
  OR NEW.id<>'horizontal-referral-eligibility-preflight:' || NEW.order_id || ':' || NEW.route_hop_id
  OR json_extract(NEW.snapshot_json,'$.policyVersion')<>NEW.policy_version
  OR json_extract(NEW.snapshot_json,'$.merchantId')<>NEW.merchant_id
  OR json_extract(NEW.snapshot_json,'$.canonicalProductId')<>NEW.canonical_product_id
  OR json_extract(NEW.snapshot_json,'$.routeHopId')<>NEW.route_hop_id
  OR json_extract(NEW.snapshot_json,'$.hopIndex')<>(SELECT hop_index FROM stockout_route_chain_hops WHERE id=NEW.route_hop_id)
  OR json_extract(NEW.snapshot_json,'$.priorFulfilledSales')<>NEW.prior_fulfilled_sales
  OR json_extract(NEW.snapshot_json,'$.stockAtDecision')<>NEW.stock_at_decision
  OR json_extract(NEW.snapshot_json,'$.stockoutEpisodeId') IS NOT NEW.stockout_episode_id
  OR json_extract(NEW.snapshot_json,'$.entitlementCountBefore')<>NEW.entitlement_count_before
  OR json_extract(NEW.snapshot_json,'$.entitlementSequence') IS NOT NEW.entitlement_sequence
  OR json_extract(NEW.snapshot_json,'$.eligible')<>NEW.eligible
  OR json_extract(NEW.snapshot_json,'$.reason')<>NEW.reason
  OR NOT EXISTS (
    SELECT 1
    FROM orders o
    JOIN commission_pending_vault v ON v.id=NEW.vault_id AND v.order_id=o.id
    JOIN canonical_product_identities identity
      ON identity.id=NEW.canonical_product_id AND identity.verification_status='verified'
    JOIN stockout_route_order_intents intent ON intent.order_id=o.id
    JOIN stockout_route_chain_sessions session
      ON session.id=intent.journey_id AND session.order_id=o.id AND session.status='fulfilled'
    JOIN stockout_route_chain_hops hop
      ON hop.id=NEW.route_hop_id AND hop.journey_id=session.id
    JOIN stockout_route_vault_fulfilled_evidence route_evidence
      ON route_evidence.vault_id=v.id AND route_evidence.order_id=o.id
        AND route_evidence.journey_id=session.id AND route_evidence.terminal_hop_id=session.terminal_hop_id
        AND route_evidence.path_snapshot_sha256=session.path_snapshot_sha256
    WHERE o.id=NEW.order_id AND o.status='fulfilled'
      AND o.merchant_id<>NEW.merchant_id
      AND o.canonical_product_id=NEW.canonical_product_id
      AND hop.original_merchant_id=NEW.merchant_id
      AND hop.canonical_product_id=NEW.canonical_product_id
      AND EXISTS (
        SELECT 1 FROM json_each(session.path_snapshot_json,'$.hops') path_hop
        WHERE json_extract(path_hop.value,'$.hopIndex')=hop.hop_index
          AND json_extract(path_hop.value,'$.routeId')=hop.route_id
          AND json_extract(path_hop.value,'$.originalProductId')=hop.original_product_id
          AND json_extract(path_hop.value,'$.originalMerchantId')=hop.original_merchant_id
          AND json_extract(path_hop.value,'$.receivingProductId')=hop.receiving_product_id
          AND json_extract(path_hop.value,'$.receivingMerchantId')=hop.receiving_merchant_id
          AND json_extract(path_hop.value,'$.canonicalProductId')=hop.canonical_product_id
          AND json_extract(path_hop.value,'$.manufacturingYear')=hop.manufacturing_year
          AND json_extract(path_hop.value,'$.routeStatus')=hop.route_status_snapshot
      )
      AND EXISTS (
        SELECT 1 FROM json_each(v.payload_json,'$.fulfillmentEvidence.channelAvailability.horizontalReferralEligibilityDecisions') decision
        WHERE json_extract(decision.value,'$.merchantId')=NEW.merchant_id
          AND json_extract(decision.value,'$.routeHopId')=NEW.route_hop_id
          AND json_extract(decision.value,'$.snapshotJson')=NEW.snapshot_json
          AND json_extract(decision.value,'$.eligible')=NEW.eligible
      )
      AND NEW.prior_fulfilled_sales=(
        SELECT COUNT(*) FROM orders completed
        WHERE completed.merchant_id=NEW.merchant_id
          AND completed.canonical_product_id=NEW.canonical_product_id
          AND completed.status='fulfilled'
      )
      AND NEW.stock_at_decision=(
        SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
        WHERE inventory.owner_id=NEW.merchant_id
          AND inventory.canonical_product_id=NEW.canonical_product_id
          AND inventory.deleted_at IS NULL
      )
      AND EXISTS (
        SELECT 1 FROM stockout_route_chain_hops route_hop
        JOIN stockout_referral_routes route ON route.id=route_hop.route_id
        JOIN merchant_product_stockout_episodes route_episode
          ON route_episode.id=route.stockout_episode_id
        WHERE route_hop.id=NEW.route_hop_id
          AND route.original_merchant_id=NEW.merchant_id
          AND route.canonical_product_id=NEW.canonical_product_id
          AND route_episode.merchant_id=NEW.merchant_id
          AND route_episode.canonical_product_id=NEW.canonical_product_id
      )
      AND NEW.stockout_episode_id IS (
        SELECT CASE WHEN route_episode.status='open' THEN route_episode.id ELSE NULL END
        FROM stockout_route_chain_hops route_hop
        JOIN stockout_referral_routes route ON route.id=route_hop.route_id
        JOIN merchant_product_stockout_episodes route_episode
          ON route_episode.id=route.stockout_episode_id
        WHERE route_hop.id=NEW.route_hop_id
          AND route.original_merchant_id=NEW.merchant_id
          AND route.canonical_product_id=NEW.canonical_product_id
          AND route_episode.merchant_id=NEW.merchant_id
          AND route_episode.canonical_product_id=NEW.canonical_product_id
      )
      AND (NEW.stockout_episode_id IS NULL OR EXISTS (
        SELECT 1 FROM merchant_product_stockout_episodes episode
        WHERE episode.id=NEW.stockout_episode_id AND episode.merchant_id=NEW.merchant_id
          AND episode.canonical_product_id=NEW.canonical_product_id AND episode.status='open'
      ))
      AND NEW.entitlement_count_before=CASE WHEN NEW.stockout_episode_id IS NULL THEN 0 ELSE
        (SELECT COUNT(*) FROM horizontal_referral_eligibility_decisions prior
          WHERE prior.stockout_episode_id=NEW.stockout_episode_id AND prior.eligible=1 AND prior.entitlement_sequence IS NOT NULL)
        +(SELECT COUNT(*) FROM commission_pending_horizontal_referral_eligibility_decisions prior
          WHERE prior.stockout_episode_id=NEW.stockout_episode_id AND prior.eligible=1 AND prior.entitlement_sequence IS NOT NULL)
      END
      AND NEW.eligible=CASE
        WHEN NEW.prior_fulfilled_sales<3 THEN 0
        WHEN NEW.stockout_episode_id IS NULL AND NEW.stock_at_decision>0 THEN 1
        WHEN NEW.stockout_episode_id IS NOT NULL AND NEW.entitlement_count_before<3 THEN 1
        ELSE 0 END
      AND NEW.reason=CASE
        WHEN NEW.prior_fulfilled_sales<3 THEN 'insufficient_sales'
        WHEN NEW.stockout_episode_id IS NULL AND NEW.stock_at_decision=0 THEN 'stockout_episode_missing'
        WHEN NEW.stockout_episode_id IS NULL AND NEW.stock_at_decision>0 THEN 'eligible_in_stock'
        WHEN NEW.entitlement_count_before>=3 THEN 'post_stockout_allowance_exhausted'
        WHEN NEW.stock_at_decision>0 THEN 'eligible_in_stock'
        ELSE 'eligible_within_post_stockout_allowance' END
      AND NEW.entitlement_sequence IS CASE
        WHEN NEW.eligible=1 AND NEW.stockout_episode_id IS NOT NULL
          THEN NEW.entitlement_count_before+1
        ELSE NULL END
      AND (NEW.entitlement_sequence IS NULL OR (
        NOT EXISTS (SELECT 1 FROM horizontal_referral_eligibility_decisions prior
          WHERE prior.stockout_episode_id=NEW.stockout_episode_id AND prior.entitlement_sequence=NEW.entitlement_sequence)
        AND NOT EXISTS (SELECT 1 FROM commission_pending_horizontal_referral_eligibility_decisions prior
          WHERE prior.stockout_episode_id=NEW.stockout_episode_id AND prior.entitlement_sequence=NEW.entitlement_sequence)
      ))
  )
BEGIN
  SELECT RAISE(ABORT,'pending horizontal eligibility decision does not match the immutable vault, fulfilled route, stock, sales, or episode evidence');
END;

CREATE TRIGGER trg_horizontal_referral_eligibility_decision_insert_guard
BEFORE INSERT ON horizontal_referral_eligibility_decisions
WHEN NEW.idempotency_key<>'horizontal-referral-eligibility:' || NEW.order_id || ':' || NEW.merchant_id
  OR json_extract(NEW.snapshot_json,'$.policyVersion') IS NOT NEW.policy_version
  OR json_extract(NEW.snapshot_json,'$.merchantId') IS NOT NEW.merchant_id
  OR json_extract(NEW.snapshot_json,'$.canonicalProductId') IS NOT NEW.canonical_product_id
  OR json_extract(NEW.snapshot_json,'$.routeHopId') IS NOT NEW.route_hop_id
  OR json_extract(NEW.snapshot_json,'$.hopIndex') IS NOT (SELECT hop_index FROM stockout_route_chain_hops WHERE id=NEW.route_hop_id)
  OR json_extract(NEW.snapshot_json,'$.priorFulfilledSales') IS NOT NEW.prior_fulfilled_sales
  OR json_extract(NEW.snapshot_json,'$.stockAtDecision') IS NOT NEW.stock_at_decision
  OR json_extract(NEW.snapshot_json,'$.stockoutEpisodeId') IS NOT NEW.stockout_episode_id
  OR json_extract(NEW.snapshot_json,'$.entitlementCountBefore') IS NOT NEW.entitlement_count_before
  OR json_extract(NEW.snapshot_json,'$.entitlementSequence') IS NOT NEW.entitlement_sequence
  OR json_extract(NEW.snapshot_json,'$.eligible') IS NOT NEW.eligible
  OR json_extract(NEW.snapshot_json,'$.reason') IS NOT NEW.reason
  OR NOT EXISTS (
    SELECT 1
    FROM orders o
    JOIN commission_allocations a ON a.id=NEW.allocation_id AND a.order_id=o.id
    JOIN canonical_product_identities identity
      ON identity.id=NEW.canonical_product_id AND identity.verification_status='verified'
    JOIN stockout_route_order_intents intent ON intent.order_id=o.id
    JOIN stockout_route_chain_sessions session
      ON session.id=intent.journey_id AND session.order_id=o.id AND session.status='order_pending'
    JOIN stockout_route_chain_hops hop
      ON hop.id=NEW.route_hop_id AND hop.journey_id=session.id
    WHERE o.id=NEW.order_id AND o.status='accepted'
      AND o.merchant_id<>NEW.merchant_id
      AND o.canonical_product_id=NEW.canonical_product_id
      AND a.horizontal_referral_rule_version='horizontal-referral-eligibility-v1'
      AND EXISTS (
        SELECT 1 FROM json_each(a.horizontal_referral_eligibility_snapshot,'$.decisions') decision
        WHERE json_extract(decision.value,'$.merchantId')=NEW.merchant_id
          AND json_extract(decision.value,'$.routeHopId')=NEW.route_hop_id
          AND json_extract(decision.value,'$.eligible')=NEW.eligible
      )
      AND hop.original_merchant_id=NEW.merchant_id
      AND hop.canonical_product_id=NEW.canonical_product_id
      AND NEW.prior_fulfilled_sales=(
        SELECT COUNT(*) FROM orders completed
        WHERE completed.merchant_id=NEW.merchant_id
          AND completed.canonical_product_id=NEW.canonical_product_id
          AND completed.status='fulfilled'
      )
      AND NEW.stock_at_decision=(
        SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
        WHERE inventory.owner_id=NEW.merchant_id
          AND inventory.canonical_product_id=NEW.canonical_product_id
          AND inventory.deleted_at IS NULL
      )
      AND EXISTS (
        SELECT 1 FROM stockout_route_chain_hops route_hop
        JOIN stockout_referral_routes route ON route.id=route_hop.route_id
        JOIN merchant_product_stockout_episodes route_episode
          ON route_episode.id=route.stockout_episode_id
        WHERE route_hop.id=NEW.route_hop_id
          AND route.original_merchant_id=NEW.merchant_id
          AND route.canonical_product_id=NEW.canonical_product_id
          AND route_episode.merchant_id=NEW.merchant_id
          AND route_episode.canonical_product_id=NEW.canonical_product_id
      )
      AND NEW.stockout_episode_id IS (
        SELECT CASE WHEN route_episode.status='open' THEN route_episode.id ELSE NULL END
        FROM stockout_route_chain_hops route_hop
        JOIN stockout_referral_routes route ON route.id=route_hop.route_id
        JOIN merchant_product_stockout_episodes route_episode
          ON route_episode.id=route.stockout_episode_id
        WHERE route_hop.id=NEW.route_hop_id
          AND route.original_merchant_id=NEW.merchant_id
          AND route.canonical_product_id=NEW.canonical_product_id
          AND route_episode.merchant_id=NEW.merchant_id
          AND route_episode.canonical_product_id=NEW.canonical_product_id
      )
      AND NEW.entitlement_count_before=CASE
        WHEN NEW.stockout_episode_id IS NULL THEN 0
        ELSE
        (SELECT COUNT(*) FROM horizontal_referral_eligibility_decisions prior
          WHERE prior.stockout_episode_id=NEW.stockout_episode_id
            AND prior.eligible=1 AND prior.entitlement_sequence IS NOT NULL)
        +(SELECT COUNT(*) FROM commission_pending_horizontal_referral_eligibility_decisions prior
          WHERE prior.stockout_episode_id=NEW.stockout_episode_id
            AND prior.eligible=1 AND prior.entitlement_sequence IS NOT NULL)
      END
      AND NEW.eligible=CASE
        WHEN NEW.prior_fulfilled_sales<3 THEN 0
        WHEN NEW.stockout_episode_id IS NULL AND NEW.stock_at_decision>0 THEN 1
        WHEN NEW.stockout_episode_id IS NOT NULL AND NEW.entitlement_count_before<3 THEN 1
        ELSE 0 END
      AND NEW.reason=CASE
        WHEN NEW.prior_fulfilled_sales<3 THEN 'insufficient_sales'
        WHEN NEW.stockout_episode_id IS NULL AND NEW.stock_at_decision=0 THEN 'stockout_episode_missing'
        WHEN NEW.stockout_episode_id IS NULL AND NEW.stock_at_decision>0 THEN 'eligible_in_stock'
        WHEN NEW.entitlement_count_before>=3 THEN 'post_stockout_allowance_exhausted'
        WHEN NEW.stock_at_decision>0 THEN 'eligible_in_stock'
        ELSE 'eligible_within_post_stockout_allowance' END
      AND NEW.entitlement_sequence IS CASE
        WHEN NEW.eligible=1 AND NEW.stockout_episode_id IS NOT NULL
          THEN NEW.entitlement_count_before+1
        ELSE NULL END
      AND (NEW.entitlement_sequence IS NULL OR (
        NOT EXISTS (SELECT 1 FROM horizontal_referral_eligibility_decisions prior
          WHERE prior.stockout_episode_id=NEW.stockout_episode_id
            AND prior.entitlement_sequence=NEW.entitlement_sequence)
        AND NOT EXISTS (SELECT 1 FROM commission_pending_horizontal_referral_eligibility_decisions prior
          WHERE prior.stockout_episode_id=NEW.stockout_episode_id
            AND prior.entitlement_sequence=NEW.entitlement_sequence)
      ))
  )
BEGIN
  SELECT RAISE(ABORT,'horizontal referral eligibility decision does not match current order, route, stock, sales, or episode evidence');
END;



-- Restore terminal-origin restock guards after the route-table swap. A terminal
-- route blocks replenishment only while its own episode remains open. Legacy
-- unbound routes remain conservative and bind to any matching open episode.
CREATE TRIGGER trg_stockout_terminal_origin_restock_reject
BEFORE INSERT ON merchant_product_restock_events
WHEN NEW.event_kind<>'new_listing_stock'
  AND EXISTS (
    SELECT 1
    FROM stockout_referral_routes terminal
    JOIN merchant_product_stockout_episodes episode
      ON episode.merchant_id=terminal.original_merchant_id
     AND episode.canonical_product_id=terminal.canonical_product_id
     AND episode.status='open'
     AND (episode.id=terminal.stockout_episode_id OR terminal.stockout_episode_id IS NULL)
    WHERE terminal.original_product_id=NEW.product_id
      AND terminal.original_merchant_id=NEW.merchant_id
      AND terminal.canonical_product_id=NEW.canonical_product_id
      AND terminal.attempt_no=3
      AND terminal.route_status='listing_hidden'
  )
BEGIN
  SELECT RAISE(ABORT,'fresh sequenced replenishment event must use a distinct new listing after terminal hide');
END;

CREATE TRIGGER trg_stockout_terminal_new_listing_restock_guard
BEFORE INSERT ON merchant_product_restock_events
WHEN NEW.event_kind='new_listing_stock'
  AND EXISTS (
    SELECT 1
    FROM stockout_referral_routes terminal
    JOIN merchant_product_stockout_episodes episode
      ON episode.merchant_id=terminal.original_merchant_id
     AND episode.canonical_product_id=terminal.canonical_product_id
     AND episode.status='open'
     AND (episode.id=terminal.stockout_episode_id OR terminal.stockout_episode_id IS NULL)
    WHERE terminal.original_product_id=NEW.product_id
      AND terminal.original_merchant_id=NEW.merchant_id
      AND terminal.canonical_product_id=NEW.canonical_product_id
      AND terminal.attempt_no=3
      AND terminal.route_status='listing_hidden'
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout closure requires a distinct replacement listing');
END;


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


-- Restore external route-dependent guards with their latest episode-aware definitions.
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

CREATE TRIGGER trg_stockout_origin_listing_delete_lock_while_episode_open
BEFORE DELETE ON products
WHEN EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN merchant_product_stockout_episodes e
    ON e.merchant_id=r.original_merchant_id
   AND e.canonical_product_id=r.canonical_product_id
   AND e.status='open'
   AND (e.id=r.stockout_episode_id OR r.stockout_episode_id IS NULL)
  WHERE r.original_product_id=OLD.id
    AND r.original_merchant_id=OLD.owner_id
    AND r.canonical_product_id=OLD.canonical_product_id
    AND r.route_status IN ('created','restock_notified','listing_hidden')
)
BEGIN
  SELECT RAISE(ABORT,'original merchant listing cannot be deleted while a related stockout route episode is open or unresolved');
END;

CREATE TRIGGER trg_stockout_origin_listing_lock_while_episode_open
BEFORE UPDATE OF title,description,category,price_minor,currency,
  currency_minor_unit_precision,currency_definition_version_id,status,deleted_at,canonical_product_id
ON products
WHEN EXISTS (
  SELECT 1
  FROM stockout_referral_routes r
  JOIN merchant_product_stockout_episodes e
    ON e.merchant_id=r.original_merchant_id
   AND e.canonical_product_id=r.canonical_product_id
   AND e.status='open'
   AND (e.id=r.stockout_episode_id OR r.stockout_episode_id IS NULL)
  WHERE r.original_product_id=OLD.id
    AND r.original_merchant_id=OLD.owner_id
    AND r.canonical_product_id=OLD.canonical_product_id
    AND r.route_status IN ('created','restock_notified','listing_hidden')
)
AND (
  NEW.title IS NOT OLD.title
  OR NEW.description IS NOT OLD.description
  OR NEW.category IS NOT OLD.category
  OR NEW.price_minor IS NOT OLD.price_minor
  OR NEW.currency IS NOT OLD.currency
  OR NEW.currency_minor_unit_precision IS NOT OLD.currency_minor_unit_precision
  OR NEW.currency_definition_version_id IS NOT OLD.currency_definition_version_id
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
  OR (
    (NEW.status IS NOT OLD.status OR NEW.deleted_at IS NOT OLD.deleted_at)
    AND NOT (
      OLD.status='active'
      AND OLD.deleted_at IS NULL
      AND NEW.status='paused'
      AND NEW.deleted_at IS NOT NULL
      AND NEW.title IS OLD.title
      AND NEW.description IS OLD.description
      AND NEW.category IS OLD.category
      AND NEW.price_minor IS OLD.price_minor
      AND NEW.currency IS OLD.currency
      AND NEW.currency_minor_unit_precision IS OLD.currency_minor_unit_precision
      AND NEW.currency_definition_version_id IS OLD.currency_definition_version_id
      AND NEW.canonical_product_id IS OLD.canonical_product_id
      AND EXISTS (
        SELECT 1
        FROM stockout_referral_routes active_route
        JOIN merchant_product_stockout_episodes active_episode
          ON active_episode.id=active_route.stockout_episode_id
         AND active_episode.merchant_id=active_route.original_merchant_id
         AND active_episode.canonical_product_id=active_route.canonical_product_id
         AND active_episode.status='open'
        JOIN stockout_referral_routes terminal
          ON terminal.stockout_episode_id=active_episode.id
        WHERE active_route.original_product_id=OLD.id
          AND active_route.original_merchant_id=OLD.owner_id
          AND active_route.canonical_product_id=OLD.canonical_product_id
          AND active_route.route_status IN ('created','restock_notified','listing_hidden')
          AND terminal.original_product_id=OLD.id
          AND terminal.original_merchant_id=OLD.owner_id
          AND terminal.canonical_product_id=OLD.canonical_product_id
          AND terminal.attempt_no=3
          AND terminal.route_status='listing_hidden'
      )
      -- An unbound legacy route is deliberately fail-closed by the outer
      -- lock. A terminal route in this episode must not waive that legacy lock.
      AND NOT EXISTS (
        SELECT 1
        FROM stockout_referral_routes legacy_route
        WHERE legacy_route.original_product_id=OLD.id
          AND legacy_route.original_merchant_id=OLD.owner_id
          AND legacy_route.canonical_product_id=OLD.canonical_product_id
          AND legacy_route.stockout_episode_id IS NULL
          AND legacy_route.route_status IN ('created','restock_notified','listing_hidden')
      )
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'original merchant listing remains immutable until its stockout referral episode is closed or unresolved');
END;

CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_reopen
BEFORE UPDATE OF owner_id,title,description,category,price_minor,currency,
  currency_minor_unit_precision,currency_definition_version_id,stock,status,
  deleted_at,canonical_product_id
ON products
WHEN OLD.status='paused'
  AND OLD.deleted_at IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM stockout_referral_routes terminal
    WHERE terminal.original_product_id=OLD.id
      AND terminal.original_merchant_id=OLD.owner_id
      AND terminal.canonical_product_id=OLD.canonical_product_id
      AND terminal.attempt_no=3
      AND terminal.route_status='listing_hidden'
  )
AND (
  NEW.owner_id IS NOT OLD.owner_id
  OR NEW.title IS NOT OLD.title
  OR NEW.description IS NOT OLD.description
  OR NEW.category IS NOT OLD.category
  OR NEW.price_minor IS NOT OLD.price_minor
  OR NEW.currency IS NOT OLD.currency
  OR NEW.currency_minor_unit_precision IS NOT OLD.currency_minor_unit_precision
  OR NEW.currency_definition_version_id IS NOT OLD.currency_definition_version_id
  OR NEW.stock IS NOT OLD.stock
  OR NEW.status IS NOT OLD.status
  OR NEW.deleted_at IS NOT OLD.deleted_at
  OR NEW.canonical_product_id IS NOT OLD.canonical_product_id
)
BEGIN
  SELECT RAISE(ABORT,'terminal stockout listing is permanently retired; create a new listing instead');
END;

CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_delete
BEFORE DELETE ON products
WHEN OLD.status='paused'
  AND OLD.deleted_at IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM stockout_referral_routes terminal
    WHERE terminal.original_product_id=OLD.id
      AND terminal.original_merchant_id=OLD.owner_id
      AND terminal.canonical_product_id=OLD.canonical_product_id
      AND terminal.attempt_no=3
      AND terminal.route_status='listing_hidden'
  )
BEGIN
  SELECT RAISE(ABORT,'terminal stockout listing is permanently retired and cannot be deleted');
END;

CREATE TRIGGER trg_stockout_terminal_hidden_listing_no_replace
BEFORE INSERT ON products
WHEN EXISTS (
  SELECT 1 FROM products existing
  JOIN stockout_referral_routes terminal
    ON terminal.original_product_id=existing.id
   AND terminal.original_merchant_id=existing.owner_id
   AND terminal.canonical_product_id=existing.canonical_product_id
  WHERE existing.id=NEW.id
    AND existing.status='paused'
    AND existing.deleted_at IS NOT NULL
    AND terminal.attempt_no=3
    AND terminal.route_status='listing_hidden'
)
BEGIN
  SELECT RAISE(ABORT,'terminal stockout listing is permanently retired and cannot be replaced');
END;

CREATE TRIGGER trg_products_with_order_history_reject_delete
BEFORE DELETE ON products
WHEN EXISTS (
  SELECT 1 FROM orders historical
  WHERE historical.product_id=OLD.id
)
AND NOT EXISTS (
  SELECT 1
  FROM stockout_referral_routes terminal
  WHERE terminal.original_product_id=OLD.id
    AND terminal.original_merchant_id=OLD.owner_id
    AND terminal.canonical_product_id=OLD.canonical_product_id
    AND terminal.attempt_no=3
    AND terminal.route_status='listing_hidden'
    AND OLD.status='paused'
    AND OLD.deleted_at IS NOT NULL
)
BEGIN
  SELECT RAISE(ABORT,'product with order history cannot be deleted; use soft deletion');
END;

-- Validate that the rebuild retained every child-ledger reference.
PRAGMA foreign_key_check;
PRAGMA defer_foreign_keys = OFF;
