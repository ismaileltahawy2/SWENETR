-- Eligibility decisions are scoped to the immutable stockout episode
-- captured by their route, not whichever episode happens to be open later.
DROP TRIGGER IF EXISTS trg_pending_horizontal_eligibility_insert_guard;
DROP TRIGGER IF EXISTS trg_horizontal_referral_eligibility_decision_insert_guard;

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
