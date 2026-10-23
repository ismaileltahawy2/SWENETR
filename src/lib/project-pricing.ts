/** SWENETR price uplift: always calculate from the merchant-entered base price. */
export const PROJECT_UPLIFT_RATE_BPS = 100;
const BASIS_POINT_DENOMINATOR = 10_000n;
export type ProjectPriceBreakdown = { basePriceMinor: number; rateBps: number; projectUpliftMinor: number; displayedPriceMinor: number };
export function calculateProjectPrice(basePriceMinor: number): ProjectPriceBreakdown {
  if (!Number.isSafeInteger(basePriceMinor) || basePriceMinor < 0) throw new RangeError('basePriceMinor must be a non-negative safe integer');
  const numerator = BigInt(basePriceMinor) * BigInt(PROJECT_UPLIFT_RATE_BPS);
  const uplift = (numerator + BASIS_POINT_DENOMINATOR / 2n) / BASIS_POINT_DENOMINATOR;
  const displayed = BigInt(basePriceMinor) + uplift;
  if (displayed > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Calculated price exceeds safe integer range');
  return { basePriceMinor, rateBps: PROJECT_UPLIFT_RATE_BPS, projectUpliftMinor: Number(uplift), displayedPriceMinor: Number(displayed) };
}