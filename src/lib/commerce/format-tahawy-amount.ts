const TAHAWY_PER_MINOR_UNIT = 100_000_000n;

function canonicalAmount(value: string | bigint): bigint {
  if (typeof value === "bigint") {
    if (value < 0n) throw new RangeError("TAHAWY amount must be non-negative");
    return value;
  }
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new TypeError("TAHAWY amount must be a canonical unsigned decimal string");
  }
  return BigInt(value);
}

/**
 * Formats an exact TAHAWY amount in the original live currency without
 * converting through Number or rounding to an integer minor unit.
 *
 * One minor unit = 100,000,000 TAHAWY. Therefore the major-unit scale is
 * 100,000,000 * 10^minorUnitPrecision.
 */
export function formatTahawyAmount(
  value: string | bigint,
  currency: string,
  minorUnitPrecision: number,
  locale: string,
): string {
  const amount = canonicalAmount(value);
  if (!/^[A-Z]{3}$/.test(currency)) throw new TypeError("currency must be an ISO-style code");
  if (!Number.isSafeInteger(minorUnitPrecision) || minorUnitPrecision < 0 || minorUnitPrecision > 6) {
    throw new RangeError("minorUnitPrecision must be between zero and six");
  }
  if (typeof locale !== "string" || locale.trim() === "") throw new TypeError("locale is required");

  const fractionDigits = minorUnitPrecision + 8;
  const majorScale = TAHAWY_PER_MINOR_UNIT * (10n ** BigInt(minorUnitPrecision));
  const whole = amount / majorScale;
  const fraction = amount % majorScale;
  const integerText = new Intl.NumberFormat(locale, {
    useGrouping: true,
    maximumFractionDigits: 0,
  }).format(whole);
  const fractionAscii = fraction.toString().padStart(fractionDigits, "0").replace(/0+$/, "");
  const decimalSeparator = new Intl.NumberFormat(locale)
    .formatToParts(1.1)
    .find((part) => part.type === "decimal")?.value ?? ".";
  const digitFormatter = new Intl.NumberFormat(locale, {
    useGrouping: false,
    maximumFractionDigits: 0,
  });
  const fractionText = [...fractionAscii]
    .map((digit) => digitFormatter.format(BigInt(digit)))
    .join("");
  const numberText = fractionText ? integerText + decimalSeparator + fractionText : integerText;
  return numberText + " " + currency;
}
