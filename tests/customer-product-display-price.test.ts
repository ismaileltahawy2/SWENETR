import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { addCbeIndicativeDisplayPrices } from "../src/lib/commerce/customer-product-display-price";
import { CBE_OFFICIAL_RATES_URL, fetchCbeOfficialRates } from "../src/lib/commerce/cbe-official-rates-provider";

const fixture = readFileSync(
  new URL("./fixtures/cbe-official-rates-normalized-20261107.html", import.meta.url),
  "utf8",
);

async function observation(now = "2026-11-07T12:00:00.000Z") {
  return fetchCbeOfficialRates({
    now: () => new Date(now),
    fetcher: async () => {
      const response = new Response(fixture, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
      Object.defineProperty(response, "url", { value: CBE_OFFICIAL_RATES_URL });
      return response;
    },
  });
}

describe("customer product display price enrichment", () => {
  test("adds a CBE Sell-side secondary amount while preserving merchant price fields", async () => {
    const product = { id: "p1", price_minor: 10_000, currency: "EGP", title: "Test" };
    const [result] = addCbeIndicativeDisplayPrices([product], "USD", await observation());
    expect(result).toMatchObject({
      id: "p1",
      price_minor: 10_000,
      currency: "EGP",
      display_currency: "USD",
      display_rate_side: "sell",
      display_rate_date: "2026-11-05",
    });
    expect(result.display_price_minor).toBeGreaterThan(0);
    expect(product).toEqual({ id: "p1", price_minor: 10_000, currency: "EGP", title: "Test" });
  });

  test("leaves non-EGP merchant prices unchanged", async () => {
    const product = { id: "p2", price_minor: 5_000, currency: "USD" };
    const [result] = addCbeIndicativeDisplayPrices([product], "EUR", await observation());
    expect(result).toEqual(product);
  });

  test("leaves original price only for EGP identity and unsupported target currencies", async () => {
    const products = [
      { id: "p3", price_minor: 5_000, currency: "EGP" },
      { id: "p4", price_minor: 5_000, currency: "EGP" },
    ];
    const [identity] = addCbeIndicativeDisplayPrices([products[0]], "EGP", await observation());
    const [unsupported] = addCbeIndicativeDisplayPrices([products[1]], "XXX", await observation());
    expect(identity).toEqual(products[0]);
    expect(unsupported).toEqual(products[1]);
  });

  test("omits display amount for zero-value source products", async () => {
    const product = { id: "p-zero", price_minor: 0, currency: "EGP" };
    const [result] = addCbeIndicativeDisplayPrices([product], "USD", await observation());
    expect(result).toEqual(product);
  });

  test("omits display amount for unsafe source amounts", async () => {
    const product = { id: "p5", price_minor: Number.MAX_SAFE_INTEGER + 1, currency: "EGP" };
    const [result] = addCbeIndicativeDisplayPrices([product], "USD", await observation());
    expect(result).toEqual(product);
  });

  test("omits display amount when the CBE publication is stale", async () => {
    const stale = { ...(await observation()), todayEgyptLocalDate: "2026-11-10" };
    const product = { id: "p6", price_minor: 10_000, currency: "EGP" };
    const [result] = addCbeIndicativeDisplayPrices([product], "USD", stale);
    expect(result).toEqual(product);
  });
});
