import { COMMISSION_RATE_BASIS_POINTS } from "./commerce/commission-allocation";

/** SWENETR commission is calculated separately from the merchant's listed product price. */
export const PROJECT_COMMISSION_RATE_BPS = COMMISSION_RATE_BASIS_POINTS;
const BASIS_POINT_DENOMINATOR = 10_000n;

export type ProjectPriceBreakdown = {
  basePriceMinor: number;
  rateBps: number;
  commissionMinor: number;
  customerUnitTotalMinor: number;
};

/** Calculate the separate 1% commission from the merchant's price, never from the customer total. */
export function calculateProjectPrice(basePriceMinor: number): ProjectPriceBreakdown {
  if (!Number.isSafeInteger(basePriceMinor) || basePriceMinor < 0) {
    throw new RangeError("basePriceMinor must be a non-negative safe integer");
  }

  const numerator = BigInt(basePriceMinor) * BigInt(PROJECT_COMMISSION_RATE_BPS);
  const commission = (numerator + BASIS_POINT_DENOMINATOR / 2n) / BASIS_POINT_DENOMINATOR;
  const customerTotal = BigInt(basePriceMinor) + commission;

  if (customerTotal > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Calculated customer total exceeds safe integer range");
  }

  return {
    basePriceMinor,
    rateBps: PROJECT_COMMISSION_RATE_BPS,
    commissionMinor: Number(commission),
    customerUnitTotalMinor: Number(customerTotal),
  };
}
