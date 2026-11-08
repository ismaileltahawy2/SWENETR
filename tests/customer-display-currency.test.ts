import { describe, expect, test } from "bun:test";
import {
  CUSTOMER_DISPLAY_CURRENCY_CODES,
  isCustomerDisplayCurrency,
  parseCustomerDisplayCurrencyPreference,
} from "../src/lib/commerce/customer-display-currency";

describe("customer display currency preference", () => {
  test("allows EGP plus exactly the 18 direct CBE display currencies", () => {
    expect([...CUSTOMER_DISPLAY_CURRENCY_CODES]).toEqual([
      "EGP", "USD", "EUR", "GBP", "CAD", "DKK", "NOK", "SEK", "CHF",
      "JPY", "SAR", "KWD", "AED", "AUD", "BHD", "OMR", "QAR", "JOD", "CNY",
    ]);
    expect(new Set(CUSTOMER_DISPLAY_CURRENCY_CODES).size).toBe(19);
  });

  test("accepts only exact uppercase allowlisted codes", () => {
    for (const code of CUSTOMER_DISPLAY_CURRENCY_CODES) {
      expect(isCustomerDisplayCurrency(code)).toBe(true);
      expect(parseCustomerDisplayCurrencyPreference(code)).toBe(code);
    }
    for (const value of [undefined, "", "usd", " USD ", "XXX", "XAU", 123, {}, false]) {
      expect(isCustomerDisplayCurrency(value)).toBe(false);
      expect(parseCustomerDisplayCurrencyPreference(value)).toBeUndefined();
    }
  });

  test("preserves NULL as no explicit customer choice", () => {
    expect(parseCustomerDisplayCurrencyPreference(null)).toBeNull();
  });
});
