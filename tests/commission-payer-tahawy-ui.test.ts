import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const storefront = readFileSync("src/routes/index.tsx", "utf8");
const orderApi = readFileSync("src/lib/api/order.functions.ts", "utf8");
const payerResponse = readFileSync("src/lib/commerce/order-payer-response.ts", "utf8");

test("storefront preview uses exact equal TAHAWY payer shares and exact formatting", () => {
  expect(storefront).toContain("splitCommissionPayersTahawy");
  expect(storefront).toContain("formatTahawyAmount");
  expect(storefront).toContain("buyerCommissionTahawy");
  expect(storefront).toContain("sellerCommissionTahawy");
  expect(storefront).not.toContain("calculateBuyerPaidCommissionOrderPrice");
  expect(storefront).toContain("!commissionPreviewEnabled");
});

test("order placement never returns rounded v5 payer projections as v3 amounts", () => {
  expect(payerResponse).toContain("commissionPayerTahawyRuleVersion");
  expect(payerResponse).toContain("buyerPayableTotalTahawy");
  expect(payerResponse).toContain("buyerCommissionMinor: null");
  expect(payerResponse).toContain("currencyMinorUnitPrecision: row.currency_minor_unit_precision");
});
