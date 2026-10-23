import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
const route = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
test("public listings calculate display prices from stored merchant base prices", () => {
  expect(api).toContain("calculateProjectPrice(product.price_minor)");
  expect(api).toContain("display_price_minor: pricing.displayedPriceMinor");
  expect(route).toContain("product.display_price_minor ?? product.price_minor");
});
test("order snapshots store final price, base price, uplift amount and rate", () => {
  expect(api).toContain("pricing.displayedPriceMinor,total,product.currency");
  expect(api).toContain("base_unit_price_minor,project_uplift_unit_minor,project_uplift_rate_bps");
  expect(api).toContain("product.price_minor,pricing.projectUpliftMinor,pricing.rateBps");
});
test("merchant sales statistics exclude SWENETR uplift from base sales", () => {
  expect(api).toContain("COALESCE(orders.base_unit_price_minor, orders.unit_price_minor) * orders.quantity");
});
test("checkout discloses the included uplift and no separate SWENETR admin fee", () => {
  expect(route).toContain("لا تُضاف رسوم إدارية من SWENETR عند الدفع.");
  expect(route).toContain("SWENETR adds no separate administrative fee at checkout.");
});