/**
 * Current SWENETR order-pricing contract.
 *
 * The customer pays the merchant-listed price multiplied by quantity. SWENETR
 * commission is calculated separately from the immutable gross sale basis.
 * This module intentionally has no dependency on the legacy included-price helper.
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
