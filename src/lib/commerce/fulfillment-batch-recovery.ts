export type FulfillmentBatchRecoveryOutcome<TBatch, TSettlement> =
  | { kind: "batch"; value: TBatch }
  | { kind: "recovered"; settlementPending: boolean; settlement: TSettlement | null }
  | { kind: "unverified" }
  | { kind: "unavailable" };

/**
 * A rejected fulfillment D1 batch has an ambiguous outcome: it may have committed
 * before its acknowledgement was lost. Reconcile the complete immutable evidence
 * on the primary, then retry only the held referral settlement for that allocation.
 */
export async function executeFulfillmentBatchWithRecovery<
  TBatch,
  TReadback,
  TSettlement extends { ok: boolean },
>(
  executeBatch: () => Promise<TBatch>,
  readBack: () => Promise<TReadback | null>,
  isComplete: (value: TReadback) => boolean,
  needsSettlement: (value: TReadback) => boolean,
  settle: (value: TReadback) => Promise<TSettlement>,
): Promise<FulfillmentBatchRecoveryOutcome<TBatch, TSettlement>> {
  try {
    return { kind: "batch", value: await executeBatch() };
  } catch {
    let evidence: TReadback | null;
    try {
      evidence = await readBack();
      if (!evidence) return { kind: "unverified" };
      if (!isComplete(evidence)) return { kind: "unverified" };
    } catch {
      return { kind: "unavailable" };
    }

    let settlementRequired: boolean;
    try {
      settlementRequired = needsSettlement(evidence);
    } catch {
      // A failed policy/readback predicate is not proof that no settlement is due.
      return { kind: "unverified" };
    }

    if (!settlementRequired) {
      return { kind: "recovered", settlementPending: false, settlement: null };
    }

    try {
      const settlement = await settle(evidence);
      return {
        kind: "recovered",
        settlementPending: !settlement.ok,
        settlement,
      };
    } catch {
      return { kind: "recovered", settlementPending: true, settlement: null };
    }
  }
}
