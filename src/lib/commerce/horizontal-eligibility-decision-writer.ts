export type HorizontalEligibilityDecisionDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): unknown;
  };
};

export type HorizontalEligibilityDecisionRow = {
  id: string;
  decision: {
    merchantId: string;
    canonicalProductId: string;
    routeHopId: string | null;
    priorFulfilledSales: number;
    stockAtDecision: number;
    stockoutEpisodeId: string | null;
    entitlementCountBefore: number;
    entitlementSequence: number | null;
    eligible: boolean;
    reason: string;
    snapshotJson: string;
  };
};

const INSERT_HORIZONTAL_ELIGIBILITY_DECISION_SQL = `INSERT INTO horizontal_referral_eligibility_decisions
  (id,order_id,allocation_id,merchant_id,canonical_product_id,route_hop_id,policy_version,
   prior_fulfilled_sales,stock_at_decision,stockout_episode_id,entitlement_count_before,
   entitlement_sequence,eligible,reason,snapshot_json,idempotency_key)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

/**
 * Prepare immutable per-participant eligibility evidence statements.
 * The caller owns evidence loading, statement ordering, and atomic execution.
 */
export function buildHorizontalEligibilityDecisionStatements(input: {
  db: HorizontalEligibilityDecisionDb;
  orderId: string;
  allocationId: string;
  policyVersion: string;
  rows: readonly HorizontalEligibilityDecisionRow[];
}): unknown[] {
  return input.rows.map(({ id, decision }) =>
    input.db.prepare(INSERT_HORIZONTAL_ELIGIBILITY_DECISION_SQL).bind(
      id,
      input.orderId,
      input.allocationId,
      decision.merchantId,
      decision.canonicalProductId,
      decision.routeHopId,
      input.policyVersion,
      decision.priorFulfilledSales,
      decision.stockAtDecision,
      decision.stockoutEpisodeId,
      decision.entitlementCountBefore,
      decision.entitlementSequence,
      decision.eligible ? 1 : 0,
      decision.reason,
      decision.snapshotJson,
      "horizontal-referral-eligibility:" + input.orderId + ":" + decision.merchantId,
    ),
  );
}
