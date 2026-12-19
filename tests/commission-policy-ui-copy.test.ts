import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("merchant dashboard does not present unresolved destination allocation as approved", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");

  expect(dashboard).toContain("المشتري 1.25% ويتحمل التاجر 1.25%");
  expect(dashboard).toContain("50% للمشروع");
  expect(dashboard).toContain("10% لجمعية التجار");
  expect(dashboard).toContain("20% للمسار الأفقي");
  expect(dashboard).toContain("20% للمسار الرأسي");
  expect(dashboard).toContain("تذهب حصته إلى فائض الميزانية ولا تنتقل إلى المسار الآخر");
  expect(dashboard).not.toContain("توزيع العمولة داخليًا بين المشروع والإحالات والجمعية قيد المراجعة النهائية");
  expect(dashboard).not.toContain("قاعدة 50/40/10");
});

test("checkout shows the buyer 1.25% contribution separately from merchant gross", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");
  const orderApi = readFileSync(join(import.meta.dir, "../src/lib/api/order.functions.ts"), "utf8");
  const payerResponse = readFileSync(join(import.meta.dir, "../src/lib/commerce/order-payer-response.ts"), "utf8");

  expect(storefront).toContain("إجمالي سعر التاجر");
  expect(storefront).toContain("عمولة المشتري 1.25%");
  expect(storefront).toContain("إجمالي ما سيدفعه المشتري");
  expect(storefront).toContain("buyerFeePreview.grossSaleMinor");
  expect(storefront).toContain("buyerFeePreview.buyerCommissionTahawy");
  expect(storefront).toContain("buyerFeePreview.sellerCommissionTahawy");
  expect(storefront).toContain("buyerFeePreview.buyerPayableTotalTahawy");
  expect(storefront).toContain("splitCommissionPayersTahawy(grossMinor)");
  expect(storefront).toContain("return null");
  expect(orderApi).toContain("buyerCommissionPrice?.buyerCommissionMinor");
  expect(orderApi).toContain("buyerCommissionPrice?.sellerCommissionMinor");
  expect(orderApi).toContain("buyerPayableTotalMinor: created.buyer_payable_total_minor");
  expect(payerResponse).toContain("buyerCommissionTahawy: row.buyer_commission_tahawy");
  expect(dashboard).toContain("حصة البائع 1.25%");
  expect(dashboard).toContain("حصة البائع المسجلة وفق السياسة التاريخية");
  expect(dashboard).toContain("commission-policy-v5-ordinary-250bp-shared-payers");
  expect(dashboard).toContain("صافي البائع التقديري");
});

test("customer order history labels buyer fees according to the immutable policy version", () => {
  const account = readFileSync(join(import.meta.dir, "../src/routes/account.tsx"), "utf8");

  expect(account).toContain("Recorded buyer commission 1.25%");
  expect(account).toContain("Recorded historical buyer commission 2.5%");
  expect(account).toContain("buyer_payable_total_minor");
});
