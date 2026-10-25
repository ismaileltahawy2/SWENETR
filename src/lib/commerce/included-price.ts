/**
 * Exact integer arithmetic for SWENETR's approved included total-commission pricing rule.
 *
 * The merchant's base price remains distinct from the customer's payable price:
 * the total 1% commission amount is included in the customer price, not charged as a separate checkout fee.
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


export type IncludedOrderPrice = {
  baseUnitMinor: number;
  payableUnitMinor: number;
  quantity: number;
  commissionBasisMinor: number;
  payableTotalMinor: number;
};

/** Calculate payable and commission snapshots together for a quantity-based order. */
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


/**
 * Current merchant-listed pricing contract: preserve the merchant's exact listed
 * price for the customer and calculate commission independently from that base.
 * No commission share is added to the payable amount by this helper.
 */
export function calculateMerchantListedOrderPrice(
  listedUnitMinor: number,
  quantity: number,
): IncludedOrderPrice {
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
