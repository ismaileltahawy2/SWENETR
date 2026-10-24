const MAX_SQLITE_INTEGER = (1n << 63n) - 1n;

/** Calculate target minor units with exact integer arithmetic and half-up rounding. */
export function calculateTargetMinorUnits(input: {
  sourceAmountMinor: bigint;
  sourceMinorDigits: number;
  targetMinorDigits: number;
  rateScaled: bigint;
  rateScale: bigint;
}): bigint {
  const { sourceAmountMinor, sourceMinorDigits, targetMinorDigits, rateScaled, rateScale } = input;
  if (typeof sourceAmountMinor !== "bigint" || typeof rateScaled !== "bigint" || typeof rateScale !== "bigint") {
    throw new TypeError("Amounts and rate values must be bigint");
  }
  if (sourceAmountMinor < 0n || sourceAmountMinor > MAX_SQLITE_INTEGER) {
    throw new RangeError("Source amount is outside the supported non-negative integer range");
  }
  for (const [label, digits] of [["sourceMinorDigits", sourceMinorDigits], ["targetMinorDigits", targetMinorDigits]] as const) {
    if (!Number.isInteger(digits) || digits < 0 || digits > 4) {
      throw new RangeError(label + " must be an integer between 0 and 4");
    }
  }
  if (rateScaled <= 0n || rateScaled > MAX_SQLITE_INTEGER || rateScale !== 100_000_000n) {
    throw new RangeError("Rate snapshot has an invalid rate or scale");
  }
  const pow10 = (n: number) => 10n ** BigInt(n);
  const numerator = sourceAmountMinor * rateScaled * pow10(targetMinorDigits);
  const denominator = rateScale * pow10(sourceMinorDigits);
  let targetAmountMinor = numerator / denominator;
  if ((numerator % denominator) * 2n >= denominator) targetAmountMinor += 1n;
  if (targetAmountMinor < 0n || targetAmountMinor > MAX_SQLITE_INTEGER) {
    throw new RangeError("Target amount is outside the supported database integer range");
  }
  return targetAmountMinor;
}
