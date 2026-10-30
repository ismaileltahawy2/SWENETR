export type ReferralSettlementV2Status = "preparing" | "committed";

export type ReferralSettlementV2Identity = Readonly<{
  allocationId: string;
  orderId: string;
  reserveId: string;
  idempotencyKey: string;
  currency: string;
  attributionSnapshot: string;
}>;

export type ExistingReferralSettlementV2 = ReferralSettlementV2Identity & Readonly<{
  id: string;
  status: ReferralSettlementV2Status;
}>;

export type ReferralSettlementRetryDecisionV2 =
  | { kind: "create" }
  | { kind: "reuse"; settlementId: string; status: ReferralSettlementV2Status }
  | {
      kind: "conflict";
      reason:
        | "idempotency_key_reused"
        | "allocation_already_settled"
        | "existing_records_disagree";
    };

function sameIdentity(
  existing: ReferralSettlementV2Identity,
  requested: ReferralSettlementV2Identity,
): boolean {
  return existing.allocationId === requested.allocationId
    && existing.orderId === requested.orderId
    && existing.reserveId === requested.reserveId
    && existing.idempotencyKey === requested.idempotencyKey
    && existing.currency === requested.currency
    && existing.attributionSnapshot === requested.attributionSnapshot;
}

/**
 * Pure retry classifier for the future held-only settlement writer.
 * It performs no I/O and never changes settlement or payout state.
 */
export function classifyReferralSettlementRetryV2(input: {
  requested: ReferralSettlementV2Identity;
  existingByIdempotencyKey?: ExistingReferralSettlementV2 | null;
  existingByAllocation?: ExistingReferralSettlementV2 | null;
}): ReferralSettlementRetryDecisionV2 {
  const byKey = input.existingByIdempotencyKey ?? null;
  const byAllocation = input.existingByAllocation ?? null;

  if (byKey && byAllocation && (
    byKey.id !== byAllocation.id
    || byKey.status !== byAllocation.status
    || !sameIdentity(byKey, byAllocation)
  )) {
    return { kind: "conflict", reason: "existing_records_disagree" };
  }

  if (byKey) {
    return sameIdentity(byKey, input.requested)
      ? { kind: "reuse", settlementId: byKey.id, status: byKey.status }
      : { kind: "conflict", reason: "idempotency_key_reused" };
  }

  if (byAllocation) {
    return { kind: "conflict", reason: "allocation_already_settled" };
  }

  return { kind: "create" };
}
