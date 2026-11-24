/**
 * Merchant-listed gross calculation only.
 *
 * The merchant's listed unit price and gross order amount are preserved as
 * independent order facts. This module never includes or deducts commission.
 * Legacy payable* aliases remain temporarily for compatibility with callers.
 */
export type MerchantListedOrderPrice = {
  merchantUnitGrossMinor: number;
  merchantGrossTotalMinor: number;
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
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) {
    throw new RangeError("quantity must be a positive integer no greater than 100");
  }

  const gross = BigInt(listedUnitMinor) * BigInt(quantity);
  if (gross > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("merchant gross order amount exceeds the safe integer range");
  }

  const merchantGrossTotalMinor = Number(gross);
  return {
    merchantUnitGrossMinor: listedUnitMinor,
    merchantGrossTotalMinor,
    baseUnitMinor: listedUnitMinor,
    payableUnitMinor: listedUnitMinor,
    quantity,
    commissionBasisMinor: merchantGrossTotalMinor,
    payableTotalMinor: merchantGrossTotalMinor,
  };
}
