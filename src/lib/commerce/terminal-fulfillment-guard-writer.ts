export type FulfillmentGuardDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

const TERMINAL_FULFILLMENT_GUARD_SQL = "INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'fulfillment_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='commission_allocated' WHERE (SELECT COUNT(*) FROM order_events audit WHERE audit.order_id=o.id AND audit.event_type='commission_allocated')=1 AND o.id=? AND o.merchant_id=? AND o.status='fulfilled' AND a.id=? AND a.horizontal_referral_rule_version='horizontal-referral-eligibility-v1' AND a.horizontal_referral_eligibility_snapshot IS NOT NULL AND a.horizontal_referral_eligibility_snapshot_sha256 IS NOT NULL AND (SELECT COUNT(*) FROM horizontal_referral_eligibility_decisions d WHERE d.order_id=o.id AND d.allocation_id=a.id)=json_array_length(json_extract(a.horizontal_referral_eligibility_snapshot,'$.decisions')) AND COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='referral'),0)+COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='referral'),0)=a.referral_share_minor AND (SELECT COUNT(*) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association')<=1 AND NOT EXISTS (SELECT 1 FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association' AND (r.reason<>'held_for_review' OR r.status<>'reserved' OR r.amount_minor<=0)) AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar WHERE ar.allocation_id=a.id),0)+COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)+COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)=a.association_pool_minor AND (SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4 AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id) OR EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.allocation_id=a.id AND fe.route_intent_id=(SELECT i.id FROM stockout_route_order_intents i WHERE i.order_id=o.id))) AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL) OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_events je ON je.journey_id=s.id WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='fulfilled' AND je.to_status='fulfilled' AND je.order_id=o.id AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.journey_id=s.id AND fe.terminal_hop_id=s.terminal_hop_id AND fe.path_snapshot_sha256=s.path_snapshot_sha256 AND fe.allocation_id=a.id))) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='project' AND ca.amount_tahawy=a.project_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='referral_tree' AND ca.amount_tahawy=a.referral_tree_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='transaction_referral' AND ca.amount_tahawy=a.transaction_referral_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='association' AND ca.amount_tahawy=a.association_share_tahawy) AND (SELECT COUNT(*) FROM association_tahawy_review_holds h WHERE h.allocation_id=a.id)=? AND NOT EXISTS (SELECT 1 FROM association_tahawy_review_holds h WHERE h.allocation_id=a.id AND (h.order_id<>o.id OR h.amount_tahawy<>a.association_share_tahawy OR h.currency<>a.currency OR h.rule_version<>a.rule_version OR h.reason<>'canonical_identity_needs_review' OR h.status<>'held' OR h.idempotency_key<>'association-tahawy-review-hold:' || a.id)) AND (SELECT COUNT(*) FROM association_reward_tahawy ar WHERE ar.allocation_id=a.id)=? AND NOT EXISTS (SELECT 1 FROM association_reward_tahawy ar WHERE ar.allocation_id=a.id AND (ar.amount_tahawy<>? OR ar.currency<>a.currency OR ar.rule_version<>a.rule_version OR ar.status<>'held' OR ar.order_id<>o.id)) AND (SELECT COUNT(*) FROM budget_surplus_tahawy_entries bs WHERE bs.allocation_id=a.id AND bs.component_key='association')=? AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries bs WHERE bs.allocation_id=a.id AND bs.component_key='association' AND (bs.amount_tahawy<>? OR bs.currency<>a.currency OR bs.reason<>? OR bs.idempotency_key<>?)))";

/**
 * Prepare the terminal financial and fulfillment conservation guard.
 * The command coordinator supplies the exact evidence-derived values and
 * appends this statement at the original position in the same atomic batch.
 */
export function buildTerminalFulfillmentGuardStatement(input: {
  db: FulfillmentGuardDb;
  createId: () => string;
  actorUserId: string;
  commissionEventId: string;
  orderId: string;
  merchantId: string;
  allocationId: string;
  expectedTahawyRewardCount: number;
  expectedAssociationReviewHoldCount: number;
  associationBaseTahawy: bigint;
  associationRemainderTahawy: bigint;
  associationRemainderReason: "confirmed_unearned" | "fractional_settlement_remainder" | null;
}): unknown {
  return input.db.prepare(TERMINAL_FULFILLMENT_GUARD_SQL).bind(
    input.createId(),
    input.actorUserId,
    input.commissionEventId,
    input.orderId,
    input.merchantId,
    input.allocationId,
    input.expectedAssociationReviewHoldCount,
    input.expectedTahawyRewardCount,
    input.associationBaseTahawy.toString(),
    input.associationRemainderTahawy > 0n ? 1 : 0,
    input.associationRemainderTahawy.toString(),
    input.associationRemainderReason ?? "",
    input.associationRemainderReason === "confirmed_unearned"
      ? "budget-surplus-tahawy:" + input.allocationId + ":association-no-eligible"
      : input.associationRemainderReason === "fractional_settlement_remainder"
        ? "budget-surplus-tahawy:" + input.allocationId + ":association-floor-remainder"
        : "",
  );
}
