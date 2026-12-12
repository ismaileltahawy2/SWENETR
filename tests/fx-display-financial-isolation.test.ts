import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const isolatedFinancialModules = [
  "../src/lib/commerce/currency-conversion-writer.ts",
  "../src/lib/commerce/currency-conversion.ts",
  "../src/lib/commerce/commission-restatement-preview.ts",
  "../src/lib/commerce/commission-restatement-batch-summary.ts",
  "../src/lib/commerce/budget-surplus-access.ts",
  "../src/lib/commerce/referral-distribution.ts",
  "../src/lib/commerce/referral-settlement-plan.ts",
  "../src/lib/commerce/referral-settlement-destinations.ts",
  "../src/lib/commerce/referral-settlement-evidence.ts",
  "../src/lib/commerce/tahawy-aggregation.ts",
  "../src/lib/commerce/fx-conversion-evidence.ts",
  "../src/lib/commerce/fx-trusted-conversion-evidence.ts",
  "../src/lib/commerce/gold-reference-conversion.ts",
  "../src/lib/commerce/fulfilled-order-reporting-conversion.ts",
  "../src/lib/commerce/commission-allocation.ts",
  "../src/lib/commerce/commission-tahawy.ts",
  "../src/lib/commerce/tahawy-fx-conversion.ts",
  "../src/lib/commerce/referral-v3-atomic-fulfillment-batch.ts",
  "../src/lib/commerce/referral-v3-enrollment-writer.ts",
  "../src/lib/commerce/referral-v3-evidence-snapshot-writer.ts",
  "../src/lib/commerce/referral-v3-tahawy-hold-writer.ts",
  "../src/lib/commerce/referral-v3-tahawy-only-settlement-writer.ts",
  "../src/lib/commerce/referral-v3-settlement-plan.ts",
  "../src/lib/commerce/referral-v3-settlement-persistence-payload.ts",
  "../src/lib/commerce/referral-v3-replay-allocation.ts",
  "../src/lib/commerce/referral-v3-fulfillment-batch-plan.ts",
  "../src/lib/commerce/referral-v3-fulfillment-settlement.ts",
  "../src/lib/commerce/referral-v3-settlement-writer.ts",
] as const;

describe("customer FX display / financial subsystem isolation", () => {

  test("keeps the optional CBE display fetch inside the customer product-list read path", () => {
    const api = readFileSync(new URL("../src/lib/api/product.functions.ts", import.meta.url), "utf8");
    const start = api.indexOf("export const listProducts =");
    const end = api.indexOf("export const createProduct", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const block = api.slice(start, end);
    expect(block.split("fetchCbeOfficialRates").length - 1).toBe(1);
    expect(block.split("addCbeIndicativeDisplayPrices").length - 1).toBe(1);
    expect(block.indexOf("actor.role !== \"customer\"")).toBeGreaterThan(block.indexOf("currentUser()"));
    expect(block.includes("isCustomerDisplayCurrency(targetCurrency)")).toBe(true);
    expect(block.includes("rows.some((product) =>")).toBe(true);
    expect(block.includes("Number.isSafeInteger(product.price_minor)")).toBe(true);
    expect(block.includes("product.price_minor > 0")).toBe(true);
    expect(block.includes("if (!hasEligibleEgpPrice) return { products: rows, readError:false as const };")).toBe(true);
    expect(block.includes("if (!targetCurrency || targetCurrency === \"EGP\"")).toBe(true);
    expect(block.includes("return { products: rows, readError:false as const };")).toBe(true);
    expect(block.includes("setPrivateNoStore()")).toBe(true);
    expect(block).not.toMatch(/\b(?:INSERT\s+INTO|UPDATE\s+\w+|DELETE\s+FROM)\b/i);
    expect(block.includes("caches.default")).toBe(false);
    expect(api.split("fetchCbeOfficialRates").length - 1).toBe(2);
    expect(api.split("addCbeIndicativeDisplayPrices").length - 1).toBe(2);
  });


  test("keeps the merchant-listed price primary and labels the CBE amount as secondary and indicative", () => {
    const home = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
    const priceStart = home.indexOf('<div className="sw-product-price-stack">');
    const priceEnd = home.indexOf("</div>", priceStart);
    expect(priceStart).toBeGreaterThanOrEqual(0);
    expect(priceEnd).toBeGreaterThan(priceStart);
    const priceBlock = home.slice(priceStart, priceEnd);
    expect(priceBlock.indexOf("listedPriceMinor(product.price_minor)"))
      .toBeGreaterThanOrEqual(0);
    expect(priceBlock.indexOf("display_price_minor"))
      .toBeGreaterThan(priceBlock.indexOf("listedPriceMinor(product.price_minor)"));
    expect(priceBlock.includes("CBE Sell-side indicative")).toBe(true);
    expect(priceBlock.includes("formatCbeIndicativeDisplayPrice(product.display_price_minor")).toBe(true);
    expect(priceBlock.includes("product.display_rate_date")).toBe(true);
    expect(priceBlock.includes("cbe-exchange-rates")).toBe(true);
  });


  test("keeps checkout preview and order payload bound to the original merchant price and product ID", () => {
    const home = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
    expect(home.includes("BigInt(selectedProduct.price_minor) * BigInt(orderQuantity)"))
      .toBe(true);
    expect(home.includes("splitCommissionPayersTahawy(grossMinor)")).toBe(true);
    const orderStart = home.indexOf("const result = await placeOrder({");
    const orderEnd = home.indexOf("if (result.ok)", orderStart);
    expect(orderStart).toBeGreaterThanOrEqual(0);
    expect(orderEnd).toBeGreaterThan(orderStart);
    const payload = home.slice(orderStart, orderEnd);
    expect(payload.includes("productId: selectedProduct.id")).toBe(true);
    expect(payload.includes("display_price_minor")).toBe(false);
    expect(payload.includes("display_currency")).toBe(false);
    const modalStart = home.indexOf('<div className="sw-modal-product">');
    const modalEnd = home.indexOf("</div>", modalStart);
    const modal = home.slice(modalStart, modalEnd);
    expect(modal.includes("selectedProduct.price_minor")).toBe(true);
    expect(modal.includes("display_price_minor")).toBe(false);
  });

  test("financial handlers, writers and settlement planners do not import display-only FX modules", () => {
    const forbidden = [
      "fx-display-provider-contract",
      "fx-display-decimal-rate",
      "fx-display-minor-amount",
      "fx-display-quote-freshness",
      "fx-display-source-policy",
      "customer-product-display-price",
      "cbe-egp-display-quote",
      "cbe-egp-display-result",
      "cbe-egp-display-amount",
      "cbe-official-rates-provider",
      "cbe-official-rates-parser",
      "cbe-official-rates-freshness",
      "cbe-display-rate-selection",
      "format-cbe-indicative-display-price",
    ];
    for (const relativePath of isolatedFinancialModules) {
      const source = readFileSync(new URL(relativePath, import.meta.url), "utf8");
      for (const moduleName of forbidden) {
        expect(source.includes(moduleName), relativePath + " must not import " + moduleName).toBe(false);
      }
    }
  });
});
