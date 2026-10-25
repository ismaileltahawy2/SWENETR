/**
 * Legacy arithmetic for the superseded included-price experiment.
 *
 * Retained for historical compatibility and explicit tests only. Current order
 * placement must use calculateMerchantListedOrderPrice so a merchant's listed
 * price remains the customer's payable price and commission is accounted for
 * separately. Do not use this legacy helper in live order-placement paths.
 */
export const INCLUDED_SHARE_BASIS_POINTS = 100;
export const INCLUDED_SHARE_DENOMINATOR = 10_000;

export type IncludedPrice = {
  baseMinor: number;
  includedShareMinor: number;
  payableMinor: number;
};

/** Legacy included-share calculation; not used by current order placement. */
export function calculateIncludedPrice(baseMinor: number): IncludedPrice {
  if (!Number.isSafeInteger(baseMinor) || baseMinor < 1) {
    throw new RangeError("baseMinor must be a positive safe integer in minor units");
  }

  const base = BigInt(baseMinor);
  const share =
    (base * BigInt(INCLUDED_SHARE_BASIS_POINTS) +
      BigInt(INCLUDED_SHARE_DENOMINATOR / 2)) /
    BigInt(INCLUDED_SHARE_DENOMINATOR);
  const payable = base + share;

  if (share > BigInt(Number.MAX_SAFE_INTEGER) || payable > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("included price exceeds the safe integer range");
  }

  return {
    baseMinor,
    includedShareMinor: Number(share),
    payableMinor: Number(payable),
  };
}


export type IncludedOrderPrice = {
  baseUnitMinor: number;
  payableUnitMinor: number;
  quantity: number;
  commissionBasisMinor: number;
  payableTotalMinor: number;
};

/** Legacy included-price order snapshot; retained for compatibility tests only. */
export function calculateIncludedOrderPrice(
  baseUnitMinor: number,
  quantity: number,
): IncludedOrderPrice {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new RangeError("quantity must be a positive safe integer");
  }

  const unit = calculateIncludedPrice(baseUnitMinor);
  const baseTotal = BigInt(unit.baseMinor) * BigInt(quantity);
  const payableTotal = BigInt(unit.payableMinor) * BigInt(quantity);
  if (
    baseTotal > BigInt(Number.MAX_SAFE_INTEGER) ||
    payableTotal > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    throw new RangeError("included order total exceeds the safe integer range");
  }

  return {
    baseUnitMinor: unit.baseMinor,
    payableUnitMinor: unit.payableMinor,
    quantity,
    commissionBasisMinor: Number(baseTotal),
    payableTotalMinor: Number(payableTotal),
  };
}

