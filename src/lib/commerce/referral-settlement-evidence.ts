import type { VersionedVerifiedReferralAttributionInput } from "./verified-referral-attribution-plan";
import type { RegistrationTreeRuleVersion } from "./registration-referral-weighting";

export type ReferralSettlementEvidenceBundle = {
  order: {
    id: string;
    status: string;
    customerUserId: string | null;
    executingMerchantId: string;
    currency: string;
    referralTreeRuleVersion: string;
  };
  allocation: {
    id: string;
    orderId: string;
    currency: string;
    projectShareMinor: number;
    referralShareMinor: number;
    referralTreeShareMinor: number;
    transactionReferralShareMinor: number;
    associationShareMinor: number;
    projectShareTahawy: string;
    referralTreeShareTahawy: string;
    transactionReferralShareTahawy: string;
    associationShareTahawy: string;
    ruleVersion: string;
    referralTreeRuleVersion: string;
  };
  componentAccruals: Array<{
    componentKey: "project" | "referral_tree" | "transaction_referral" | "association";
    allocationId: string;
    orderId: string;
    currency: string;
    status: string;
    amountTahawy: string;
    idempotencyKey: string;
    ruleVersion: string;
  }>;
  referralReserve: {
    id: string;
    allocationId: string;
    bucketKey: string;
    reason: string;
    status: string;
    amountMinor: number;
  } | null;
  journey: {
    orderId: string;
    sessionId: string;
    status: string;
    terminalHopId: string;
    snapshotSha256: string;
    fulfilledEvidenceAllocationId: string;
    fulfilledEvidenceTerminalHopId: string;
    fulfilledEvidenceSnapshotSha256: string;
  } | null;
  attribution: VersionedVerifiedReferralAttributionInput;
};

export type ValidatedReferralSettlementEvidence =
  | { ok: true; orderId: string; allocationId: string; reserveId: string | null; journeySessionId: string | null; ruleVersion: string; treeWeightingRuleVersion: RegistrationTreeRuleVersion }
  | { ok: false; reason: "order_not_fulfilled" | "allocation_mismatch" | "currency_mismatch" | "component_accrual_mismatch" | "referral_pool_mismatch" | "reserve_mismatch" | "journey_mismatch" | "attribution_mismatch" };

const fail = (reason: Exclude<ValidatedReferralSettlementEvidence, { ok: true }>["reason"]): ValidatedReferralSettlementEvidence => ({ ok: false, reason });

/**
 * Validate a server-loaded evidence bundle before building any entitlement plan.
 * The caller must load all facts from trusted storage and bind them to one order.
 * This function writes nothing and rejects partial journey evidence rather than
 * silently treating a malformed route-aware order as an ordinary sale.
 */
export function validateReferralSettlementEvidence(
  evidence: ReferralSettlementEvidenceBundle,
): ValidatedReferralSettlementEvidence {
  const { order, allocation, componentAccruals, referralReserve, journey, attribution } = evidence;
  if (!order || order.status !== "fulfilled") return fail("order_not_fulfilled");
  if (!allocation || allocation.orderId !== order.id || !allocation.id) return fail("allocation_mismatch");
  if (allocation.currency !== order.currency) return fail("currency_mismatch");
  if (!["registration-tree-v1-child-double-parent","registration-tree-v2-parent-double-child"].includes(order.referralTreeRuleVersion)
    || allocation.referralTreeRuleVersion !== order.referralTreeRuleVersion
    || attribution.treeWeightingRuleVersion !== order.referralTreeRuleVersion) return fail("allocation_mismatch");

  // Principal exclusion is part of the evidence contract, not merely a planner
  // convenience. A missing or altered exclusion list must never permit either
  // order principal to re-enter a beneficiary path during replay or audit.
  const expectedExcludedPrincipals = [
    order.executingMerchantId,
    ...(order.customerUserId ? [order.customerUserId] : []),
  ];
  const excludedPrincipals = attribution.excludedPrincipalUserIds;
  if (!Array.isArray(excludedPrincipals)
    || excludedPrincipals.length !== expectedExcludedPrincipals.length
    || new Set(excludedPrincipals).size !== excludedPrincipals.length
    || excludedPrincipals.some((id, index) => id !== expectedExcludedPrincipals[index])) {
    return fail("attribution_mismatch");
  }
  const ancestryPaths = [
    { path: attribution.ancestry, evidence: attribution.customerAncestryEvidence },
    ...(attribution.merchantAncestry === undefined
      ? []
      : [{ path: attribution.merchantAncestry, evidence: attribution.merchantAncestryEvidence }]),
  ];
  for (const { path, evidence } of ancestryPaths) {
    if (!path || typeof path !== "object" || typeof path.ok !== "boolean"
      || !Array.isArray(path.rootToLeafUserIds) || !Array.isArray(path.edgeIdsRootToLeaf)
      || !Array.isArray(path.ruleVersions)) {
      return fail("attribution_mismatch");
    }
    if (evidence?.state === "unverified") {
      if (path.ok || path.reason !== "unverified_ancestry"
        || path.rootToLeafUserIds.length !== 0
        || path.edgeIdsRootToLeaf.length !== 0
        || path.ruleVersions.length !== 0
        || evidence.authoritativeComplete !== false || evidence.snapshotDigest !== null
        || !Array.isArray(evidence.beneficiaryIds) || evidence.beneficiaryIds.length !== 0) {
        return fail("attribution_mismatch");
      }
      continue;
    }
    if (path.ok) {
      if ((evidence && evidence.state !== "verified_present")
        || !Array.isArray(path.rootToLeafUserIds) || !Array.isArray(path.edgeIdsRootToLeaf)
        || path.rootToLeafUserIds.length === 0
        || path.rootToLeafUserIds.length !== path.edgeIdsRootToLeaf.length
        || path.rootToLeafUserIds.some((id) => typeof id !== "string" || !id.trim() || id !== id.trim())
        || path.edgeIdsRootToLeaf.some((id) => typeof id !== "string" || !id.trim() || id !== id.trim())
        || new Set(path.rootToLeafUserIds).size !== path.rootToLeafUserIds.length
        || new Set(path.edgeIdsRootToLeaf).size !== path.edgeIdsRootToLeaf.length
        || path.rootToLeafUserIds.some((id) => excludedPrincipals.includes(id))) {
        return fail("attribution_mismatch");
      }
    } else if (path.reason !== "no_referral_attribution"
      || (evidence && evidence.state !== "verified_absent")
      || path.rootToLeafUserIds.length !== 0
      || path.edgeIdsRootToLeaf.length !== 0
      || path.ruleVersions.length !== 0) {
      return fail("attribution_mismatch");
    }
  }

  if (
    !/^\d+$/.test(allocation.referralTreeShareTahawy)
    || !/^\d+$/.test(allocation.transactionReferralShareTahawy)
    || !Number.isSafeInteger(allocation.referralShareMinor) || allocation.referralShareMinor < 0
    || !Number.isSafeInteger(allocation.referralTreeShareMinor) || allocation.referralTreeShareMinor < 0
    || !Number.isSafeInteger(allocation.transactionReferralShareMinor) || allocation.transactionReferralShareMinor < 0
    || allocation.referralTreeShareMinor + allocation.transactionReferralShareMinor !== allocation.referralShareMinor
    || BigInt(allocation.referralTreeShareTahawy) !== BigInt(allocation.referralTreeShareMinor) * 100_000_000n
    || BigInt(allocation.transactionReferralShareTahawy) !== BigInt(allocation.transactionReferralShareMinor) * 100_000_000n
    || attribution.allocationReferralShareMinor !== allocation.referralShareMinor
    || attribution.referralTreeShareMinor !== allocation.referralTreeShareMinor
    || attribution.transactionReferralShareMinor !== allocation.transactionReferralShareMinor
  ) return fail("referral_pool_mismatch");


  const expectedComponents = new Map([
    ["project", { minor: allocation.projectShareMinor, tahawy: allocation.projectShareTahawy }],
    ["referral_tree", { minor: allocation.referralTreeShareMinor, tahawy: allocation.referralTreeShareTahawy }],
    ["transaction_referral", { minor: allocation.transactionReferralShareMinor, tahawy: allocation.transactionReferralShareTahawy }],
    ["association", { minor: allocation.associationShareMinor, tahawy: allocation.associationShareTahawy }],
  ]);
  if (
    componentAccruals.length !== 4
    || componentAccruals.some((item) => {
      const expected = expectedComponents.get(item.componentKey);
      return item.allocationId !== allocation.id
        || item.orderId !== order.id
        || item.currency !== allocation.currency
        || item.status !== "held"
        || item.idempotencyKey !== "commission:" + allocation.id + ":" + item.componentKey
        || item.ruleVersion !== allocation.ruleVersion
        || !expected
        || !Number.isSafeInteger(expected.minor)
        || expected.minor < 0
        || !/^(0|[1-9][0-9]*)$/.test(expected.tahawy)
        || item.amountTahawy !== expected.tahawy
        || BigInt(item.amountTahawy) !== BigInt(expected.minor) * 100_000_000n;
    })
    || new Set(componentAccruals.map((item) => item.componentKey)).size !== 4
  ) return fail("component_accrual_mismatch");

  if (allocation.referralShareMinor === 0) {
    if (referralReserve !== null) return fail("reserve_mismatch");
  } else if (
    !referralReserve
    || !referralReserve.id
    || referralReserve.allocationId !== allocation.id
    || referralReserve.bucketKey !== "referral"
    || referralReserve.reason !== "held_for_review"
    || referralReserve.status !== "reserved"
    || !Number.isSafeInteger(referralReserve.amountMinor)
    || referralReserve.amountMinor !== allocation.referralShareMinor
  ) return fail("reserve_mismatch");

  if (journey) {
    if (
      journey.orderId !== order.id
      || journey.status !== "fulfilled"
      || !journey.sessionId
      || !journey.terminalHopId
      || !/^[0-9a-f]{64}$/.test(journey.snapshotSha256)
      || journey.fulfilledEvidenceAllocationId !== allocation.id
      || journey.fulfilledEvidenceTerminalHopId !== journey.terminalHopId
      || journey.fulfilledEvidenceSnapshotSha256 !== journey.snapshotSha256
    ) return fail("journey_mismatch");
  } else if (attribution.fulfilledJourneyHops.length > 0) {
    return fail("journey_mismatch");
  }

  return {
    ok: true,
    orderId: order.id,
    allocationId: allocation.id,
    reserveId: referralReserve?.id ?? null,
    journeySessionId: journey?.sessionId ?? null,
    ruleVersion: allocation.ruleVersion,
    treeWeightingRuleVersion: order.referralTreeRuleVersion as RegistrationTreeRuleVersion,
  };
}
