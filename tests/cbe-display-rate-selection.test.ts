import { describe, expect, test } from "bun:test";
import {
  selectCbeBankRateSide,
  selectCbeDisplayRate,
} from "../src/lib/commerce/cbe-display-rate-selection";
import type { CbeOfficialRate } from "../src/lib/commerce/cbe-official-rates-parser";

const usdRate: CbeOfficialRate = {
  currencyCode: "USD",
  currencyName: "US Dollar",
  buyEgpPerQuoteUnit: "48.1250",
  sellEgpPerQuoteUnit: "48.2750",
  quoteUnits: 1,
};

const jpyRate: CbeOfficialRate = {
  currencyCode: "JPY",
  currencyName: "Japanese Yen",
  buyEgpPerQuoteUnit: "0.3215",
  sellEgpPerQuoteUnit: "0.3225",
  quoteUnits: 100,
};

describe("CBE EGP display rate direction", () => {
  test("foreign currency to EGP selects the bank buy side", () => {
    expect(selectCbeBankRateSide("foreign_currency_to_egp")).toBe("buy");
    expect(selectCbeDisplayRate(usdRate, "foreign_currency_to_egp")).toBe("48.1250");
  });

  test("EGP to foreign currency selects the bank sell side", () => {
    expect(selectCbeBankRateSide("egp_to_foreign_currency")).toBe("sell");
    expect(selectCbeDisplayRate(usdRate, "egp_to_foreign_currency")).toBe("48.2750");
  });

  test("preserves CBE quote denomination for 100-unit currencies", () => {
    expect(selectCbeDisplayRate(jpyRate, "foreign_currency_to_egp")).toBe("0.3215");
    expect(jpyRate.quoteUnits).toBe(100);
  });
});
