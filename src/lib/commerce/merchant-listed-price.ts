/**
 * Merchant-listed gross/basis calculation only.
 *
 * This helper preserves the merchant's unit price and calculates the immutable
 * gross sale basis. It does NOT calculate the buyer's final fee-inclusive
 * payable total. The buyer-paid 2.50% commission is a separate amount and must
 * be added through the versioned buyer-commission snapshot contract.
 *
 * The legacy payable* property names below are retained for compatibility;
 * they represent merchant gross only, not the final buyer payable total.
 */
export type MerchantListedOrderPrice = {
  baseUnitMinor: number;
  payableUnitMinor: number;
  quantity: number;
  commissionBasisMinor: number;
  payableTotalMinor: number;
};

export function calculateMerchantListedOrderPrice(
  listedUnitMinor: number,
  quantity: number,
): MerchantListedOrderPrice {
  if (!Number.isSafeInteger(listedUnitMinor) || listedUnitMinor < 1) {
    throw new RangeError("listedUnitMinor must be a positive safe integer in minor units");
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new RangeError("quantity must be a positive safe integer");
  }

  const total = BigInt(listedUnitMinor) * BigInt(quantity);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("listed order total exceeds the safe integer range");
  }

  return {
    baseUnitMinor: listedUnitMinor,
    payableUnitMinor: listedUnitMinor,
    quantity,
    commissionBasisMinor: Number(total),
    payableTotalMinor: Number(total),
  };
}
