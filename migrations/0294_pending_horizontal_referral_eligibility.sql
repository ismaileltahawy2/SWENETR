-- Pending-vault-native horizontal eligibility history.
-- The V2 fulfillment path has no commission_allocations row; eligibility decisions
-- must therefore be persisted against the pending vault, not the legacy allocation.
CREATE TABLE commission_pending_horizontal_referral_eligibility_decisions (
  id TEXT NOT NULL PRIMARY KEY,
  vault_id TEXT NOT NULL REFERENCES commission_pending_vault(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  route_hop_id TEXT NOT NULL REFERENCES stockout_route_chain_hops(id),
  policy_version TEXT NOT NULL CHECK (policy_version='horizontal-referral-eligibility-v1'),
  prior_fulfilled_sales INTEGER NOT NULL CHECK (typeof(prior_fulfilled_sales)='integer' AND prior_fulfilled_sales>=0),
  stock_at_decision INTEGER NOT NULL CHECK (typeof(stock_at_decision)='integer' AND stock_at_decision BETWEEN 0 AND 9007199254740991),
  stockout_episode_id TEXT REFERENCES merchant_product_stockout_episodes(id),
  entitlement_count_before INTEGER NOT NULL CHECK (typeof(entitlement_count_before)='integer' AND entitlement_count_before BETWEEN 0 AND 3),
  entitlement_sequence INTEGER CHECK (entitlement_sequence IS NULL OR entitlement_sequence BETWEEN 1 AND 3),
  eligible INTEGER NOT NULL CHECK (eligible IN (0,1)),
  reason TEXT NOT NULL CHECK (reason IN (
    'eligible_in_stock','eligible_within_post_stockout_allowance',
    'insufficient_sales','stockout_episode_missing','post_stockout_allowance_exhausted'
  )),
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(order_id,merchant_id),
  UNIQUE(stockout_episode_id,entitlement_sequence),
  CHECK (
    (eligible=1 AND stockout_episode_id IS NOT NULL AND entitlement_sequence IS NOT NULL)
    OR (eligible=1 AND stockout_episode_id IS NULL AND entitlement_sequence IS NULL)
    OR (eligible=0 AND entitlement_sequence IS NULL)
  )
);
CREATE INDEX idx_pending_horizontal_eligibility_episode
  ON commission_pending_horizontal_referral_eligibility_decisions(stockout_episode_id,eligible,entitlement_sequence);
CREATE INDEX idx_pending_horizontal_eligibility_vault
  ON commission_pending_horizontal_referral_eligibility_decisions(vault_id,order_id);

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
      AND NEW.stockout_episode_id IS (
        SELECT episode.id FROM merchant_product_stockout_episodes episode
        WHERE episode.merchant_id=NEW.merchant_id
          AND episode.canonical_product_id=NEW.canonical_product_id
          AND episode.status='open' LIMIT 1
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

CREATE TRIGGER trg_pending_horizontal_eligibility_no_update
BEFORE UPDATE ON commission_pending_horizontal_referral_eligibility_decisions
BEGIN SELECT RAISE(ABORT,'pending horizontal eligibility decisions are immutable'); END;
CREATE TRIGGER trg_pending_horizontal_eligibility_no_delete
BEFORE DELETE ON commission_pending_horizontal_referral_eligibility_decisions
BEGIN SELECT RAISE(ABORT,'pending horizontal eligibility decisions are append-only'); END;
