/**
 * Exact integer arithmetic for SWENETR's approved included-price rule.
 *
 * The merchant's base price remains distinct from the customer's payable price:
 * the included 1% share is added to the base price, not charged as a checkout fee.
 * This helper is groundwork only; callers must not switch production price paths
 * until order snapshots and commission basis are migrated together.
 */
export const INCLUDED_SHARE_BASIS_POINTS = 100;
export const INCLUDED_SHARE_DENOMINATOR = 10_000;

export type IncludedPrice = {
  baseMinor: number;
  includedShareMinor: number;
  payableMinor: number;
};

/** Calculate the included 1% share in minor currency units, rounding half up. */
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
