import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
const route = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");
test("public listings display the merchant's listed price without adding commission to it", () => {
  expect(api).toContain("calculateProjectPrice(product.price_minor)");
  expect(api).toContain("display_price_minor: product.price_minor");
  expect(route).toContain("product.price_minor,");
  expect(route).not.toContain("product.display_price_minor ?? product.price_minor");
});
test("order snapshots store final price, base price, uplift amount and rate", () => {
  expect(api).toContain("product.price_minor,total,product.currency");
  expect(api).toContain("base_unit_price_minor,project_uplift_unit_minor,project_uplift_rate_bps,swenetr_commission_unit_minor,swenetr_commission_total_minor,swenetr_commission_rate_bps,external_platform_fee_total_minor,external_platform_id,external_platform_fee_policy_version");
  expect(api).toContain("product.price_minor,0,0,unitPricing.commissionMinor,orderPricing.commissionMinor,unitPricing.rateBps,0,null,null");
});
test("merchant sales statistics exclude SWENETR uplift from base sales", () => {
  expect(api).toContain("orders.unit_price_minor * orders.quantity");
});
test("public product cards keep merchant price and SWENETR commission as separate visible lines", () => {
  expect(route).toContain("product.price_minor");
  expect(route).toContain("Indicative SWENETR commission per unit (1%): ");
  expect(route).toContain("product.swenetr_commission_unit_minor ?? 0");
});
test("checkout shows merchant price and SWENETR commission separately and respects external platform policy", () => {
  expect(route).toContain("سعر المنتج الذي حدده التاجر:");
  expect(route).toContain("عمولة SWENETR التقديرية للوحدة (١٪):");
  expect(route).toContain("وفق سياستها وشروطها");
});
test("checkout recalculates subtotal, separate commission, and total when quantity changes", () => {
  expect(route).toContain("const [orderQuantity, setOrderQuantity] = useState(\"1\")");
  expect(route).toContain("selectedProduct.price_minor * parsedOrderQuantity");
  expect(route).toContain("calculateProjectPrice(selectedProduct.price_minor * parsedOrderQuantity).commissionMinor");
  expect(route).toContain("calculateProjectPrice(selectedProduct.price_minor * parsedOrderQuantity).customerUnitTotalMinor");
  expect(route).toContain("orderQuantityValid");
});
test("merchant product form explains base price and previews the final price", () => {
  expect(dashboard).toContain("سعر المنتج الذي تحدده أنت (جنيه)");
  expect(dashboard).toContain("عمولة SWENETR (١٪) — بند منفصل");
  expect(dashboard).toContain("إجمالي المنتج والعمولة");
  expect(dashboard).toContain("money(p.price_minor, p.currency)");
});

test("merchant order rows show the base amount, SWENETR share and customer total separately", () => {
  const dashboard = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");
  expect(dashboard).toContain("الإجمالي المعروض للعميل");
  expect(dashboard).toContain("سعر المنتجات للكمية");
  expect(dashboard).toContain("عمولة SWENETR منفصلة");
  expect(dashboard).toContain("(o.swenetr_commission_total_minor ?? ((o.swenetr_commission_unit_minor ?? o.project_uplift_unit_minor ?? 0) * o.quantity))");
});

test("order cancellation only restores stock after a valid pending/accepted transition", () => {
  const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start);
  const handler = api.slice(start, end);
  expect(handler).toContain("status IN ('pending','accepted')");
  expect(handler).toContain("AND changes()=1");
  expect(handler).toContain("INSERT INTO order_events");
  expect(handler).toContain("if (!result.meta.changes)");
  expect(handler).toContain('status === "cancelled"');
});

test("Association reserve classification distinguishes eligible merchants with zero-sized rewards", () => {
  expect(api).toContain("const eligibleMerchantCount = distribution.eligibleMerchantIds.length");
  expect(api).toContain("CASE WHEN ?=0 THEN ? WHEN (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id) < ? THEN ? ELSE 'fractional_minor_unit_remainder' END");
  expect(api).toContain(".bind(uuid(),allocationId,eligibleMerchantCount,reserveReason,expectedRewardCount,reserveReason,allocationId)");
});

test("referral commission follows the order lifecycle without changing non-referral orders", () => {
  const api = readFileSync(new URL("../src/lib/api/commerce.functions.ts", import.meta.url), "utf8");
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start);
  const handler = api.slice(start, end);
  expect(handler).toContain("commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END");
  expect(handler).toContain("no_verified_referral");
  expect(handler).not.toContain("commission_status='eligible'");
  expect(handler).toContain("status IN ('pending','accepted')");
});

test("order placement rejects totals outside JavaScript safe integer range", () => {
  expect(api).toContain("const total = orderPricing.customerUnitTotalMinor");
  expect(api).toContain("if (!Number.isSafeInteger(total) || total < 1)");
  expect(api).toContain("قيمة الطلب خارج النطاق المالي الآمن");
  expect(api).toContain("if (!created) return { ok: false as const");
});

test("order total safety check runs before the database batch", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const getMerchantDashboard", start);
  const handler = api.slice(start, end);
  expect(handler.indexOf("if (!Number.isSafeInteger(total) || total < 1)")).toBeGreaterThan(-1);
  expect(handler.indexOf("if (!Number.isSafeInteger(total) || total < 1)")).toBeLessThan(handler.indexOf("await db.batch(["));
});

test("commission cannot become eligible before the merchant fulfills the order", () => {
  const start = api.indexOf("export const updateOrderStatus");
  const end = api.indexOf("export const submitPublicMessage", start);
  const handler = api.slice(start, end);
  expect(handler).toContain('if (data.status === "fulfilled")');
  expect(handler).toContain('order.status !== "accepted"');
  expect(handler).toContain("no_verified_referral");
  expect(handler).not.toContain("commission_status='eligible'");
});

test("referral codes are rejected until they can be validated", () => {
  const start = api.indexOf("export const placeOrder");
  const end = api.indexOf("export const getMerchantDashboard", start);
  const handler = api.slice(start, end);
  expect(handler).toContain("if (data.referralCode) return { ok: false as const");
});

test("checkout does not invite referral codes while server validation is disabled", () => {
  expect(route).not.toContain('name="referralCode"');
  expect(route).toContain("نظام الإحالات قيد التحقق من الملكية والصلاحيات");
  expect(route).toContain("Referral codes are temporarily unavailable");
});

test("merchant dashboard uses the canonical pricing helper instead of a duplicate formula", () => {
  const dashboard = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");
  expect(dashboard).toContain('import { calculateProjectPrice } from "@/lib/project-pricing"');
  expect(dashboard).toContain("function commissionMinor(baseMinor: number) { return calculateProjectPrice(baseMinor).commissionMinor; }");
});

test("pricing migration snapshots legacy base prices without repricing old customer totals", () => {
  const migration = readFileSync(new URL("../migrations/0014_order_price_uplift_snapshot.sql", import.meta.url), "utf8");
  expect(migration).toContain("base_unit_price_minor = unit_price_minor");
  expect(migration).toContain("WHERE base_unit_price_minor = 0 AND unit_price_minor > 0");
  expect(migration).not.toMatch(/UPDATE\s+orders\s+SET\s+(?:unit_price_minor|total_minor)\s*=/i);
  expect(migration).toContain("project_uplift_unit_minor INTEGER NOT NULL DEFAULT 0");
  expect(migration).toContain("project_uplift_rate_bps INTEGER NOT NULL DEFAULT 0");
});
