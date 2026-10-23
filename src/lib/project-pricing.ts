/**
 * SWENETR project price uplift.
 *
 * The merchant-entered base price is preserved. The project amount is added
 * once to produce the channel/display price; never calculate from an already
 * uplifted price. All monetary values are integer minor units (piastres for EGP).
 */
export const PROJECT_UPLIFT_RATE_BPS = 100;
const BASIS_POINT_DENOMINATOR = 10_000n;

export type ProjectPriceBreakdown = {
  basePriceMinor: number;
  rateBps: number;
  projectUpliftMinor: number;
  displayedPriceMinor: number;
};

function assertMinorAmount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer in minor currency units`);
  }
}

/**
 * Calculates a 1% uplift from the merchant's original base price.
 * Positive half-piastre ties round up. Zero stays zero.
 */
export function calculateProjectPrice(basePriceMinor: number): ProjectPriceBreakdown {
  assertMinorAmount(basePriceMinor, "basePriceMinor");

  const numerator = BigInt(basePriceMinor) * BigInt(PROJECT_UPLIFT_RATE_BPS);
  const upliftBig = (numerator + BASIS_POINT_DENOMINATOR / 2n) / BASIS_POINT_DENOMINATOR;
  const displayedBig = BigInt(basePriceMinor) + upliftBig;

  if (upliftBig > BigInt(Number.MAX_SAFE_INTEGER) || displayedBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Calculated price exceeds the supported safe integer range");
  }

  return {
    basePriceMinor,
    rateBps: PROJECT_UPLIFT_RATE_BPS,
    projectUpliftMinor: Number(upliftBig),
    displayedPriceMinor: Number(displayedBig),
  };
}
