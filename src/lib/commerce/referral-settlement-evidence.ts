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
    status: string;
    referralShareMinor: number;
    referralTreeShareMinor: number;
    transactionReferralShareMinor: number;
    ruleVersion: string;
  };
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
  referralReserve: {
    allocationId: string;
    amountMinor: number;
    status: string;
  };
  attribution: VerifiedReferralAttributionInput;
};

export type ValidatedReferralSettlementEvidence =
  | { ok: true; orderId: string; allocationId: string; journeySessionId: string | null; ruleVersion: string }
  | { ok: false; reason: "order_not_fulfilled" | "allocation_mismatch" | "currency_mismatch" | "allocation_not_held" | "referral_pool_mismatch" | "reserve_mismatch" | "journey_mismatch" };

const fail = (reason: Exclude<ValidatedReferralSettlementEvidence, { ok: true }>["reason"]): ValidatedReferralSettlementEvidence => ({ ok: false, reason });

/**
 * Validate a server-loaded evidence bundle before building any entitlement plan.
 * The caller must query every field from trusted storage in a consistent D1
 * read boundary. This function writes nothing and deliberately rejects partial
 * journey evidence instead of silently treating it as an ordinary sale.
 */
export function validateReferralSettlementEvidence(
  evidence: ReferralSettlementEvidenceBundle,
): ValidatedReferralSettlementEvidence {
  const { order, allocation, journey, referralReserve, attribution } = evidence;
  if (!order || order.status !== "fulfilled") return fail("order_not_fulfilled");
  if (!allocation || allocation.orderId !== order.id || !allocation.id) return fail("allocation_mismatch");
  if (allocation.currency !== order.currency || referralReserve?.allocationId !== allocation.id) {
    return fail("currency_mismatch");
  }
  if (allocation.status !== "held") return fail("allocation_not_held");
  if (
    !Number.isSafeInteger(allocation.referralShareMinor) || allocation.referralShareMinor < 0
    || !Number.isSafeInteger(allocation.referralTreeShareMinor) || allocation.referralTreeShareMinor < 0
    || !Number.isSafeInteger(allocation.transactionReferralShareMinor) || allocation.transactionReferralShareMinor < 0
    || allocation.referralTreeShareMinor + allocation.transactionReferralShareMinor !== allocation.referralShareMinor
    || attribution.allocationReferralShareMinor !== allocation.referralShareMinor
    || attribution.referralTreeShareMinor !== allocation.referralTreeShareMinor
    || attribution.transactionReferralShareMinor !== allocation.transactionReferralShareMinor
  ) return fail("referral_pool_mismatch");
  if (
    referralReserve.status !== "held"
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
    journeySessionId: journey?.sessionId ?? null,
    ruleVersion: allocation.ruleVersion,
  };
}
