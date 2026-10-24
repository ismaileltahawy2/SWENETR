/**
 * TAHAWY (طحاوي): SWENETR's normalized internal subunit.
 *
 * One TAHAWY is 1 / 100,000,000 of the smallest configured minor unit
 * of its parent currency. It is an accounting unit, not a claim that external
 * banks, cash systems, or payment rails can settle one TAHAWY independently.
 *
 * Keep currency identity alongside the integer amount: TAHAWY amounts from
 * different currencies are NOT directly comparable or interchangeable.
 */
export const TAHAWY_PER_MINOR_UNIT = 100_000_000n;
export const TAHAWY_UNIT_NAME_AR = "طحاوي";
export const TAHAWY_UNIT_NAME_EN = "TAHAWY";
export const TAHAWY_UNIT_RULE_VERSION = "tahawy-subunit-v1";

export type CurrencyMinorAmount = {
  currency: string;
  /** Integer count of the currency's smallest configured conventional unit. */
  amountMinor: bigint;
};

function assertCurrencyCode(currency: string): void {
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    throw new TypeError("currency must be a three-letter uppercase currency code");
  }
}

export function minorToTahawy(input: CurrencyMinorAmount): bigint {
  assertCurrencyCode(input.currency);
  if (typeof input.amountMinor !== "bigint" || input.amountMinor < 0n) {
    throw new RangeError("amountMinor must be a non-negative bigint");
  }
  return input.amountMinor * TAHAWY_PER_MINOR_UNIT;
}

export function tahawyToMinor(amountTahawy: bigint): {
  amountMinor: bigint;
  remainderTahawy: bigint;
} {
  if (typeof amountTahawy !== "bigint" || amountTahawy < 0n) {
    throw new RangeError("amountTahawy must be a non-negative bigint");
  }
  return {
    amountMinor: amountTahawy / TAHAWY_PER_MINOR_UNIT,
    remainderTahawy: amountTahawy % TAHAWY_PER_MINOR_UNIT,
  };
}

/**
 * Returns an exact integer TAHAWY amount for one currency. Never use this
 * operation to convert between currencies; use a verified FX conversion path.
 */
export function majorToTahawy(input: {
  currency: string;
  amountMajorScaled: bigint;
  minorUnitsPerMajor: bigint;
}): bigint {
  assertCurrencyCode(input.currency);
  if (typeof input.amountMajorScaled !== "bigint" || input.amountMajorScaled < 0n) {
    throw new RangeError("amountMajorScaled must be a non-negative bigint");
  }
  if (typeof input.minorUnitsPerMajor !== "bigint" || input.minorUnitsPerMajor <= 0n) {
    throw new RangeError("minorUnitsPerMajor must be a positive bigint");
  }
  if (input.amountMajorScaled % input.minorUnitsPerMajor !== 0n) {
    throw new RangeError("amount must be expressed in whole minor units for this conversion");
  }
  return (input.amountMajorScaled / input.minorUnitsPerMajor) * TAHAWY_PER_MINOR_UNIT;
}
