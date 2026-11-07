CREATE TRIGGER trg_commission_allocation_horizontal_snapshot_insert_guard
BEFORE INSERT ON commission_allocations
WHEN NEW.horizontal_referral_rule_version='horizontal-referral-eligibility-v1'
  AND (
    NEW.horizontal_referral_eligibility_snapshot IS NULL
    OR NEW.horizontal_referral_eligibility_snapshot_sha256 IS NULL
    OR json_valid(NEW.horizontal_referral_eligibility_snapshot)<>1
    OR json_extract(NEW.horizontal_referral_eligibility_snapshot,'$.policyVersion')<>'horizontal-referral-eligibility-v1'
    OR json_type(NEW.horizontal_referral_eligibility_snapshot,'$.decisions')<>'array'
  )
BEGIN
  SELECT RAISE(ABORT,'new commission allocation requires a versioned horizontal eligibility snapshot');
END;

CREATE TRIGGER trg_commission_allocation_horizontal_snapshot_immutable
BEFORE UPDATE OF horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256
ON commission_allocations
WHEN NEW.horizontal_referral_rule_version IS NOT OLD.horizontal_referral_rule_version
  OR NEW.horizontal_referral_eligibility_snapshot IS NOT OLD.horizontal_referral_eligibility_snapshot
  OR NEW.horizontal_referral_eligibility_snapshot_sha256 IS NOT OLD.horizontal_referral_eligibility_snapshot_sha256
BEGIN
  SELECT RAISE(ABORT,'horizontal referral eligibility snapshot is immutable');
END;

CREATE TRIGGER trg_horizontal_referral_eligibility_decision_insert_guard
BEFORE INSERT ON horizontal_referral_eligibility_decisions
WHEN NEW.idempotency_key<>'horizontal-referral-eligibility:' || NEW.order_id || ':' || NEW.merchant_id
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
      AND NEW.stockout_episode_id IS (
        SELECT episode.id FROM merchant_product_stockout_episodes episode
        WHERE episode.merchant_id=NEW.merchant_id
          AND episode.canonical_product_id=NEW.canonical_product_id
          AND episode.status='open' LIMIT 1
      )
      AND NEW.entitlement_count_before=CASE
        WHEN NEW.stockout_episode_id IS NULL THEN 0
        ELSE (SELECT COUNT(*) FROM horizontal_referral_eligibility_decisions prior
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
  )
BEGIN
  SELECT RAISE(ABORT,'horizontal referral eligibility decision does not match current order, route, stock, sales, or episode evidence');
END;

CREATE TRIGGER trg_horizontal_referral_eligibility_decision_no_update
BEFORE UPDATE ON horizontal_referral_eligibility_decisions
BEGIN SELECT RAISE(ABORT,'horizontal referral eligibility decisions are immutable'); END;

CREATE TRIGGER trg_horizontal_referral_eligibility_decision_no_delete
BEFORE DELETE ON horizontal_referral_eligibility_decisions
BEGIN SELECT RAISE(ABORT,'horizontal referral eligibility decisions are append-only'); END;
