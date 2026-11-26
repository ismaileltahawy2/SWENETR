import {
  calculateCommissionTahawy,
  minorUnitsToTahawy,
  splitCommissionPayersTahawy,
} from "./commission-tahawy";

export const TAHAWY_ORDER_PAYER_SNAPSHOT_VERSION =
  "commission-order-payer-snapshot-v1-tahawy-equal" as const;

export type TahawyOrderPayerSnapshot = {
  currency: string;
  grossMinor: string;
  grossTahawy: string;
  commissionTahawy: string;
  buyerCommissionTahawy: string;
  sellerCommissionTahawy: string;
  budgetSurplusRemainderTahawy: string;
  buyerPayableTotalTahawy: string;
  sellerNetTahawy: string;
  ruleVersion: typeof TAHAWY_ORDER_PAYER_SNAPSHOT_VERSION;
};

/**
 * Build exact order-time payer facts without rounding to a whole minor unit.
 * Decimal strings are persistence-safe for SQLite/D1 and preserve BigInt range.
 * This helper does not collect, debit, credit, or settle money.
 */
export function buildTahawyOrderPayerSnapshot(
  grossMinor: bigint,
  currency: string,
): TahawyOrderPayerSnapshot {
  if (typeof grossMinor !== "bigint" || grossMinor <= 0n) {
    throw new RangeError("grossMinor must be a positive bigint");
  }
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    throw new TypeError("currency must be a three-letter uppercase ISO currency code");
  }

  const grossTahawy = minorUnitsToTahawy(grossMinor);
  const commissionTahawy = calculateCommissionTahawy(grossMinor);
  const payerSplit = splitCommissionPayersTahawy(commissionTahawy);
  const buyerPayableTotalTahawy = grossTahawy + payerSplit.buyerCommissionTahawy;
  const sellerNetTahawy = grossTahawy - payerSplit.sellerCommissionTahawy;

  if (
    payerSplit.buyerCommissionTahawy + payerSplit.sellerCommissionTahawy
      + payerSplit.budgetSurplusRemainderTahawy !== commissionTahawy
    || buyerPayableTotalTahawy - grossTahawy !== payerSplit.buyerCommissionTahawy
    || grossTahawy - sellerNetTahawy !== payerSplit.sellerCommissionTahawy
  ) {
    throw new Error("TAHAWY order payer snapshot conservation invariant failed");
  }

  return {
    currency,
    grossMinor: grossMinor.toString(),
    grossTahawy: grossTahawy.toString(),
    commissionTahawy: commissionTahawy.toString(),
    buyerCommissionTahawy: payerSplit.buyerCommissionTahawy.toString(),
    sellerCommissionTahawy: payerSplit.sellerCommissionTahawy.toString(),
    budgetSurplusRemainderTahawy: payerSplit.budgetSurplusRemainderTahawy.toString(),
    buyerPayableTotalTahawy: buyerPayableTotalTahawy.toString(),
    sellerNetTahawy: sellerNetTahawy.toString(),
    ruleVersion: TAHAWY_ORDER_PAYER_SNAPSHOT_VERSION,
  };
}

/** Validate canonical decimal strings without Number coercion. */
export function hasValidTahawyOrderPayerSnapshot(
  snapshot: TahawyOrderPayerSnapshot,
): boolean {
  try {
    if (!/^[A-Z]{3}$/.test(snapshot.currency)
      || snapshot.ruleVersion !== TAHAWY_ORDER_PAYER_SNAPSHOT_VERSION) return false;
    const fields = [
      snapshot.grossMinor, snapshot.grossTahawy, snapshot.commissionTahawy,
      snapshot.buyerCommissionTahawy, snapshot.sellerCommissionTahawy,
      snapshot.budgetSurplusRemainderTahawy, snapshot.buyerPayableTotalTahawy,
      snapshot.sellerNetTahawy,
    ];
    if (fields.some((value) => typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value))) return false;
    const grossMinor = BigInt(snapshot.grossMinor);
    const grossTahawy = BigInt(snapshot.grossTahawy);
    const commissionTahawy = BigInt(snapshot.commissionTahawy);
    const buyer = BigInt(snapshot.buyerCommissionTahawy);
    const seller = BigInt(snapshot.sellerCommissionTahawy);
    const surplus = BigInt(snapshot.budgetSurplusRemainderTahawy);
    const buyerPayable = BigInt(snapshot.buyerPayableTotalTahawy);
    const sellerNet = BigInt(snapshot.sellerNetTahawy);
    return grossMinor > 0n
      && grossTahawy === minorUnitsToTahawy(grossMinor)
      && commissionTahawy === calculateCommissionTahawy(grossMinor)
      && buyer === seller
      && buyer + seller + surplus === commissionTahawy
      && surplus === commissionTahawy % 2n
      && buyerPayable === grossTahawy + buyer
      && sellerNet === grossTahawy - seller;
  } catch {
    return false;
  }
}
