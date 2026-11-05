import type { VerifiedReferralAttributionInput } from "./verified-referral-attribution-plan";

export type ReferralSettlementEvidenceBundle = {
  order: {
    id: string;
    status: string;
    customerUserId: string | null;
    executingMerchantId: string;
    currency: string;
  };
  allocation: {
    id: string;
    orderId: string;
    currency: string;
    referralShareMinor: number;
    referralTreeShareMinor: number;
    transactionReferralShareMinor: number;
    referralTreeShareTahawy: string;
    transactionReferralShareTahawy: string;
    ruleVersion: string;
  };
  componentAccruals: Array<{
    componentKey: "referral_tree" | "transaction_referral";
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
  attribution: VerifiedReferralAttributionInput;
};

export type ValidatedReferralSettlementEvidence =
  | { ok: true; orderId: string; allocationId: string; reserveId: string | null; journeySessionId: string | null; ruleVersion: string }
  | { ok: false; reason: "order_not_fulfilled" | "allocation_mismatch" | "currency_mismatch" | "component_accrual_mismatch" | "referral_pool_mismatch" | "reserve_mismatch" | "journey_mismatch" };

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

  const expectedComponents = new Map([
    ["referral_tree", allocation.referralTreeShareMinor],
    ["transaction_referral", allocation.transactionReferralShareMinor],
  ]);
  if (
    componentAccruals.length !== 2
    || componentAccruals.some((item) =>
      item.allocationId !== allocation.id
      || item.orderId !== order.id
      || item.currency !== allocation.currency
      || item.status !== "held"
      || item.idempotencyKey !== "commission:" + allocation.id + ":" + item.componentKey
      || item.ruleVersion !== allocation.ruleVersion
      || !expectedComponents.has(item.componentKey)
      || item.amountTahawy !== (item.componentKey === "referral_tree" ? allocation.referralTreeShareTahawy : allocation.transactionReferralShareTahawy)
    )
    || new Set(componentAccruals.map((item) => item.componentKey)).size !== 2
  ) return fail("component_accrual_mismatch");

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
  };
}
