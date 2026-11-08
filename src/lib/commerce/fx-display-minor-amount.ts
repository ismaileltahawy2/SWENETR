/**
 * Exact, presentation-only EGP-to-target amount arithmetic.
 *
 * The rate is target major units per one EGP. Inputs and output are minor units.
 * This helper deliberately knows nothing about providers, currency eligibility,
 * source rights, persistence, orders, or financial writers.
 */
export function calculateIndicativeFxDisplayMinorAmount(input: {
  sourceAmountMinor: bigint;
  targetMinorDigits: number;
  rateNumerator: bigint;
  rateDenominator: bigint;
}): bigint | null {
  if (!input || typeof input !== "object") return null;
  const { sourceAmountMinor, targetMinorDigits, rateNumerator, rateDenominator } = input;
  if (typeof sourceAmountMinor !== "bigint" || sourceAmountMinor < 0n) return null;
  if (!Number.isSafeInteger(targetMinorDigits) || targetMinorDigits < 0 || targetMinorDigits > 3) return null;
  if (typeof rateNumerator !== "bigint" || rateNumerator <= 0n
    || typeof rateDenominator !== "bigint" || rateDenominator <= 0n) return null;

  // EGP has 2 source minor digits. Round half-up only at the target display scale.
  const numerator = sourceAmountMinor * rateNumerator * (10n ** BigInt(targetMinorDigits));
  const denominator = rateDenominator * 100n;
  return (numerator + denominator / 2n) / denominator;
}
