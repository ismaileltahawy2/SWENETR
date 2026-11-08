/**
 * Parse a positive base-10 rate token into an exact reduced rational.
 * Input must be the original decimal token/string, not a JS floating-point number.
 */
export type ExactDecimalRate = {
  numerator: bigint;
  denominator: bigint;
};

function gcd(left: bigint, right: bigint): bigint {
  let a = left;
  let b = right;
  while (b !== 0n) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return a;
}

export function parsePositiveDecimalRate(value: unknown): ExactDecimalRate | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 64) return null;
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value);
  if (!match) return null;
  const whole = match[1];
  const fraction = match[2] ?? "";
  if (fraction.length > 18) return null;
  const digits = (whole + fraction).replace(/^0+/, "") || "0";
  const numerator = BigInt(digits);
  if (numerator <= 0n || numerator.toString().length > 40) return null;
  const denominator = 10n ** BigInt(fraction.length);
  const divisor = gcd(numerator, denominator);
  return {
    numerator: numerator / divisor,
    denominator: denominator / divisor,
  };
}
