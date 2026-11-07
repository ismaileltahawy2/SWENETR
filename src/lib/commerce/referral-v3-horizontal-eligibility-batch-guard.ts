import type { ReferralV3HorizontalMerchantPreflightResult } from "./referral-v3-horizontal-merchant-preflight";

type D1Statement = { bind(...values: unknown[]): D1Statement };
declare const referralV3HorizontalEligibilityGuardBrand: unique symbol;
export type ReferralV3HorizontalEligibilityGuardStatement = D1Statement & {
  readonly [referralV3HorizontalEligibilityGuardBrand]: "horizontal-eligibility-guard";
};
export type ReferralV3HorizontalEligibilityGuardDb = {
  prepare(sql: string): { bind(...values: unknown[]): unknown };
};

type EligibilityDecision = {
  id: string;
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

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

/**
 * Pure statement-plan builder. Revalidates that the allocation's canonical
 * eligibility snapshot and every persisted decision row are exactly the rows
 * derived for the accepted-order route participants. It is intended to be
 * appended to the same caller-owned fulfillment batch as allocation/decision
 * inserts and the terminal state transition.
 */
export function buildReferralV3HorizontalEligibilityBatchGuard(
  db: ReferralV3HorizontalEligibilityGuardDb,
  input: {
    orderId: string;
    allocationId: string;
    executingMerchantId: string;
    canonicalProductId: string | null;
    actorId: string;
    guardId: string;
    snapshotJson: string;
    snapshotSha256: string;
    policyVersion: string;
    preflight: ReferralV3HorizontalMerchantPreflightResult;
    decisions: readonly (EligibilityDecision & { idempotencyKey: string })[];
  },
): ReferralV3HorizontalEligibilityGuardStatement | null {
  const {
    orderId, allocationId, executingMerchantId, canonicalProductId,
    actorId, guardId, snapshotJson, snapshotSha256, policyVersion,
    preflight, decisions,
  } = input;
  if (![orderId, allocationId, executingMerchantId,
    actorId, guardId, snapshotJson, snapshotSha256, policyVersion].every(clean)
    || !/^[0-9a-f]{64}$/.test(snapshotSha256)
    || policyVersion !== "horizontal-referral-eligibility-v1"
    || preflight.evidence.state === "unverified"
    || !preflight.evidence.authoritativeComplete
    || preflight.evidence.orderId !== orderId
    || preflight.evidence.subjectId !== executingMerchantId
    || (preflight.evidence.state === "verified_present"
      && (!clean(canonicalProductId) || preflight.hops.some((hop) => hop.canonicalProductId !== canonicalProductId)))) return null;

  let snapshot: {
    policyVersion?: string;
    canonicalProductId?: string | null;
    executingMerchantId?: string;
    decisions?: Array<Record<string, unknown>>;
  };
  try { snapshot = JSON.parse(snapshotJson) as typeof snapshot; }
  catch { return null; }
  if (snapshot.policyVersion !== policyVersion
    || snapshot.canonicalProductId !== canonicalProductId
    || snapshot.executingMerchantId !== executingMerchantId
    || !Array.isArray(snapshot.decisions)
    || snapshot.decisions.length !== decisions.length
    || decisions.length !== preflight.hops.length) return null;

  const expectedRows: string[] = [];
  const values: unknown[] = [];
  for (let index = 0; index < decisions.length; index += 1) {
    const decision = decisions[index];
    const hop = preflight.hops[index];
    const snapshotDecision = snapshot.decisions[index];
    if (!decision || !hop || !snapshotDecision
      || ![decision.id, decision.merchantId, decision.routeHopId, decision.canonicalProductId,
        decision.reason, decision.snapshotJson, decision.idempotencyKey].every(clean)
      || decision.idempotencyKey !== `horizontal-referral-eligibility:${orderId}:${decision.merchantId}`
      || decision.merchantId !== hop.originalMerchantId
      || decision.hopIndex !== hop.hopIndex
      || decision.routeHopId !== hop.hopId
      || !clean(decision.canonicalProductId) || decision.canonicalProductId !== canonicalProductId
      || !Number.isSafeInteger(decision.priorFulfilledSales) || decision.priorFulfilledSales < 0
      || !Number.isSafeInteger(decision.stockAtDecision) || decision.stockAtDecision < 0
      || !(decision.stockoutEpisodeId === null || clean(decision.stockoutEpisodeId))
      || !Number.isSafeInteger(decision.entitlementCountBefore)
      || decision.entitlementCountBefore < 0 || decision.entitlementCountBefore > 3
      || !Number.isSafeInteger(decision.entitlementSequence ?? 0)
      || decision.entitlementSequence !== null
        && (decision.entitlementSequence < 1 || decision.entitlementSequence > 3)
      || typeof decision.eligible !== "boolean") return null;
    const expectedSnapshotDecision = {
      policyVersion, merchantId: decision.merchantId, hopIndex: decision.hopIndex,
      routeHopId: decision.routeHopId, canonicalProductId: decision.canonicalProductId,
      priorFulfilledSales: decision.priorFulfilledSales, stockAtDecision: decision.stockAtDecision,
      stockoutEpisodeId: decision.stockoutEpisodeId,
      entitlementCountBefore: decision.entitlementCountBefore,
      entitlementSequence: decision.entitlementSequence,
      eligible: decision.eligible, reason: decision.reason,
    };
    if (JSON.stringify(snapshotDecision) !== decision.snapshotJson
      || JSON.stringify(expectedSnapshotDecision) !== decision.snapshotJson) return null;
    expectedRows.push("SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?");
    values.push(
      decision.id, decision.merchantId, decision.routeHopId, decision.hopIndex,
      decision.canonicalProductId, policyVersion, decision.priorFulfilledSales,
      decision.stockAtDecision, decision.stockoutEpisodeId,
      decision.entitlementCountBefore, decision.entitlementSequence,
      decision.eligible ? 1 : 0, decision.reason, decision.snapshotJson,
      decision.idempotencyKey,
    );
  }

  const expectedCte = expectedRows.length
    ? expectedRows.join(" UNION ALL ")
    : "SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL WHERE 0";
  const sql = `
    WITH expected_decisions(
      id,merchant_id,route_hop_id,hop_index,canonical_product_id,policy_version,
      prior_fulfilled_sales,stock_at_decision,stockout_episode_id,
      entitlement_count_before,entitlement_sequence,eligible,reason,snapshot_json,idempotency_key
    ) AS (${expectedCte})
    INSERT INTO order_events(id,order_id,event_type,note,actor_user_id)
    SELECT ?,NULL,'horizontal_eligibility_guard','',?
    WHERE NOT EXISTS (
      SELECT 1 FROM commission_allocations a
      WHERE a.id=? AND a.order_id=?
        AND a.horizontal_referral_rule_version=?
        AND a.horizontal_referral_eligibility_snapshot=?
        AND a.horizontal_referral_eligibility_snapshot_sha256=?
        AND json_valid(a.horizontal_referral_eligibility_snapshot)=1
        AND json_array_length(json_extract(a.horizontal_referral_eligibility_snapshot,'$.decisions'))=?
    )
    OR (SELECT COUNT(*) FROM horizontal_referral_eligibility_decisions d
        WHERE d.order_id=? AND d.allocation_id=?) <> (SELECT COUNT(*) FROM expected_decisions)
    OR EXISTS (
      SELECT 1 FROM expected_decisions expected
      WHERE NOT EXISTS (
        SELECT 1 FROM horizontal_referral_eligibility_decisions actual
        WHERE actual.id=expected.id
          AND actual.order_id=? AND actual.allocation_id=?
          AND actual.merchant_id=expected.merchant_id
          AND actual.route_hop_id=expected.route_hop_id
          AND actual.canonical_product_id=expected.canonical_product_id
          AND actual.policy_version=expected.policy_version
          AND actual.prior_fulfilled_sales=expected.prior_fulfilled_sales
          AND actual.stock_at_decision=expected.stock_at_decision
          AND actual.stockout_episode_id IS expected.stockout_episode_id
          AND actual.entitlement_count_before=expected.entitlement_count_before
          AND actual.entitlement_sequence IS expected.entitlement_sequence
          AND actual.eligible=expected.eligible
          AND actual.reason=expected.reason
          AND actual.snapshot_json=expected.snapshot_json
          AND actual.idempotency_key=expected.idempotency_key
      )
    )
  `;
  values.push(
    guardId, actorId, allocationId, orderId, policyVersion,
    snapshotJson, snapshotSha256, decisions.length,
    orderId, allocationId, orderId, allocationId,
  );
  return db.prepare(sql).bind(...values) as ReferralV3HorizontalEligibilityGuardStatement;
}
