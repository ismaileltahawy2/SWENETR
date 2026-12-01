/**
 * Current SWENETR order-pricing contract.
 *
 * The request subtotal is the merchant-listed price multiplied by quantity.
 * The approved buyer-paid commission is a separate fee, calculated from this
 * immutable gross sale basis; this helper does not quote or collect that fee.
 * The current request-only flow is unpaid, so payableTotalMinor is the
 * merchant-listed subtotal, not a final post-commission customer payable total.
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
