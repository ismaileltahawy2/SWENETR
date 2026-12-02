export type PendingHorizontalEligibilityDb = {
  prepare(sql: string): { bind(...values: unknown[]): unknown };
};

export type PendingHorizontalEligibilityDecision = {
  merchantId: string;
  hopIndex: number;
  routeHopId: string;
  canonicalProductId: string;
  priorFulfilledSales: number;
  stockAtDecision: number;
  stockoutEpisodeId: string | null;
  entitlementCountBefore: number;
  entitlementSequence: number | null;
  eligible: boolean;
  reason: string;
  snapshotJson: string;
};

export function buildPendingHorizontalEligibilityStatements(input: {
  db: PendingHorizontalEligibilityDb;
  vaultId: string;
  orderId: string;
  decisions: readonly PendingHorizontalEligibilityDecision[];
}): unknown[] {
  return input.decisions.map((decision) => input.db.prepare(`INSERT INTO commission_pending_horizontal_referral_eligibility_decisions(
    id,vault_id,order_id,merchant_id,canonical_product_id,route_hop_id,policy_version,
    prior_fulfilled_sales,stock_at_decision,stockout_episode_id,entitlement_count_before,
    entitlement_sequence,eligible,reason,snapshot_json,idempotency_key
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
    "horizontal-referral-eligibility-preflight:" + input.orderId + ":" + decision.routeHopId,
    input.vaultId,input.orderId,decision.merchantId,decision.canonicalProductId,decision.routeHopId,
    "horizontal-referral-eligibility-v1",decision.priorFulfilledSales,decision.stockAtDecision,
    decision.stockoutEpisodeId,decision.entitlementCountBefore,decision.entitlementSequence,
    decision.eligible ? 1 : 0,decision.reason,decision.snapshotJson,
    "commission-pending-horizontal-eligibility:" + input.vaultId + ":" + decision.merchantId,
  ));
}
