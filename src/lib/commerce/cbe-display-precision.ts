import type { CbeCurrencyCode } from "./cbe-official-rates-parser";

/**
 * Narrow CLDR 49 currency-fraction metadata for the exact 18-currency CBE
 * Official Exchange Rates allowlist. Presentation formatting only.
 *
 * This table is not ISO 4217/accounting authority and must never be used by
 * product/order/commission/ledger/reserve/wallet/settlement/payout writers.
 * The source values were audited against the pinned CLDR JSON file blob
 * 3f66e0733c578ddea370fdcd2829263f31b40dfc (CLDR JSON 49.0.0).
 */
export const CBE_DISPLAY_PRECISION_RELEASE = "CLDR-49" as const;
export const CBE_DISPLAY_PRECISION_SOURCE_BLOB_SHA =
  "3f66e0733c578ddea370fdcd2829263f31b40dfc" as const;

const CBE_DISPLAY_MINOR_DIGITS: Readonly<Record<CbeCurrencyCode, number>> = {
  USD: 2,
  EUR: 2,
  GBP: 2,
  CAD: 2,
  DKK: 2,
  NOK: 2,
  SEK: 2,
  CHF: 2,
  JPY: 0,
  SAR: 2,
  KWD: 3,
  AED: 2,
  AUD: 2,
  BHD: 3,
  OMR: 3,
  QAR: 2,
  JOD: 3,
  CNY: 2,
};

export type CbeDisplayPrecision = {
  currencyCode: CbeCurrencyCode;
  minorDigits: number;
  release: typeof CBE_DISPLAY_PRECISION_RELEASE;
  sourceBlobSha: typeof CBE_DISPLAY_PRECISION_SOURCE_BLOB_SHA;
  purpose: "indicative_product_display_only";
};

/** Returns presentation digits only for the direct CBE 18-currency allowlist. */
export function resolveCbeDisplayPrecision(
  currencyCode: string,
): CbeDisplayPrecision | null {
  if (typeof currencyCode !== "string"
    || !Object.prototype.hasOwnProperty.call(CBE_DISPLAY_MINOR_DIGITS, currencyCode)) {
    return null;
  }

  const code = currencyCode as CbeCurrencyCode;
  return {
    currencyCode: code,
    minorDigits: CBE_DISPLAY_MINOR_DIGITS[code],
    release: CBE_DISPLAY_PRECISION_RELEASE,
    sourceBlobSha: CBE_DISPLAY_PRECISION_SOURCE_BLOB_SHA,
    purpose: "indicative_product_display_only",
  };
}

/** Exposes the fixed, reviewed allowlist without exposing a mutable registry. */
export function getCbeDisplayPrecisionCurrencyCodes(): readonly CbeCurrencyCode[] {
  return Object.freeze(Object.keys(CBE_DISPLAY_MINOR_DIGITS) as CbeCurrencyCode[]);
}
