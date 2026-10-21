/**
 * Exact internal-unit arithmetic for SWENETR's precision-aware ledger design.
 *
 * One currency minor unit = 100,000,000 internal units. Amounts crossing the D1
 * boundary are represented as canonical decimal strings because the D1 Workers
 * Binding API does not currently accept BigInt and Number cannot safely represent
 * every integer at this scale. Keep this helper isolated from legacy *_minor rows.
 */
export const INTERNAL_UNITS_PER_MINOR_UNIT = 100_000_000n;
export const INTERNAL_LEDGER_SCALE_VERSION = "internal-units-per-minor-v1";

export type IntegerInput = string | number | bigint;

function parseExactInteger(value: IntegerInput, label: string): bigint {
  if (typeof value === "bigint") return value;

  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`${label} number must be a safe integer; pass a decimal string for larger values`);
    }
    return BigInt(value);
  }

  if (!/^(0|[1-9][0-9]*|-[1-9][0-9]*)$/.test(value)) {
    throw new TypeError(`${label} must be a canonical base-10 integer string`);
  }
  return BigInt(value);
}

/** Convert signed whole minor currency units into exact internal units. */
export function minorToInternalUnits(amountMinor: IntegerInput): string {
  return (parseExactInteger(amountMinor, "amountMinor") * INTERNAL_UNITS_PER_MINOR_UNIT).toString();
}

/**
 * Convert a decimal major-currency amount to internal units using explicit currency
 * metadata. Input is a decimal string, never a floating-point Number. Exponent 2 means
 * 1 major unit = 100 minor units; exponent 0 means no fractional minor units.
 */
export function majorAmountToInternalUnits(
  amountMajor: string,
  currencyMinorExponent: number,
): string {
  if (!Number.isInteger(currencyMinorExponent) || currencyMinorExponent < 0 || currencyMinorExponent > 4) {
    throw new RangeError("currencyMinorExponent must be an integer from 0 through 4");
  }
  if (!/^-?(0|[1-9][0-9]*)(\\.[0-9]+)?$/.test(amountMajor) || amountMajor === "-0") {
    throw new TypeError("amountMajor must be a canonical decimal string");
  }

  const negative = amountMajor.startsWith("-");
  const unsigned = negative ? amountMajor.slice(1) : amountMajor;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  if (fraction.length > currencyMinorExponent) {
    throw new RangeError("amountMajor has more fractional digits than the currency allows");
  }

  const scale = 10n ** BigInt(currencyMinorExponent);
  const fractionPadded = (fraction + "0".repeat(currencyMinorExponent)).slice(0, currencyMinorExponent);
  const minor = BigInt(whole) * scale + BigInt(fractionPadded || "0");
  const internal = minor * INTERNAL_UNITS_PER_MINOR_UNIT;
  return (negative ? -internal : internal).toString();
}

/** Split a non-negative internal-unit amount evenly without losing a unit. */
export function splitInternalUnitsEqually(amountUnits: IntegerInput): {
  generationTreeUnits: string;
  merchantRerouteUnits: string;
  remainderUnits: string;
} {
  const total = parseExactInteger(amountUnits, "amountUnits");
  if (total < 0n) throw new RangeError("amountUnits must be non-negative");
  const merchantReroute = total / 2n;
  const generationTree = total - merchantReroute;
  return {
    generationTreeUnits: generationTree.toString(),
    merchantRerouteUnits: merchantReroute.toString(),
    remainderUnits: (generationTree - merchantReroute).toString(),
  };
}
