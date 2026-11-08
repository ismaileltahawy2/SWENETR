/**
 * Exact, presentation-only EGP-to-target amount arithmetic.
 * Rates are target major units per one EGP; amounts are minor units.
 * This helper has no provider, rights, persistence, order, or financial-writer dependency.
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
  const numerator = sourceAmountMinor * rateNumerator * (10n ** BigInt(targetMinorDigits));
  const denominator = rateDenominator * 100n;
  return (numerator + denominator / 2n) / denominator;
}
