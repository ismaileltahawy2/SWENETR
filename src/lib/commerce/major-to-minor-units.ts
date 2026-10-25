/**
 * Convert a non-negative major-unit amount to integer minor units using the
 * decimal representation of the input number, avoiding binary-float rounding
 * errors such as Math.round(1.005 * 100) producing 100 instead of 101.
 * Positive midpoint ties round half-up.
 */
export function majorToMinorUnits(amount: number, minorDigits: number): number {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError("amount must be a finite non-negative number");
  }
  if (!Number.isInteger(minorDigits) || minorDigits < 0 || minorDigits > 4) {
    throw new RangeError("minorDigits must be an integer between 0 and 4");
  }

  const [coefficient, exponentPart] = String(amount).toLowerCase().split("e");
  const exponent = exponentPart === undefined ? 0 : Number(exponentPart);
  const [whole, fraction = ""] = coefficient.split(".");
  const digits = BigInt((whole + fraction).replace(/^0+(?=\\d)/, ""));
  let numerator = digits * 10n ** BigInt(minorDigits);
  const decimalPlaces = fraction.length - exponent;
  let denominator = 1n;

  if (decimalPlaces > 0) {
    denominator = 10n ** BigInt(decimalPlaces);
  } else if (decimalPlaces < 0) {
    numerator *= 10n ** BigInt(-decimalPlaces);
  }

  let minor = numerator / denominator;
  if ((numerator % denominator) * 2n >= denominator) minor += 1n;
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("converted minor-unit amount exceeds the safe integer range");
  }
  return Number(minor);
}
