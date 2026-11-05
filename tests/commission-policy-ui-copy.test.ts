import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("merchant dashboard describes the approved commission split", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");

  expect(dashboard).toContain("50% للمشروع");
  expect(dashboard).toContain("20% لشجرة إحالات التسجيل");
  expect(dashboard).toContain("20% لإحالة البيع");
  expect(dashboard).toContain("10% لجمعية التجار");
  expect(dashboard).not.toContain("قاعدة 50/40/10");
});

test("checkout shows the full buyer-paid commission separately from merchant gross", () => {
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");
  const commerceApi = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");

  expect(storefront).toContain("إجمالي سعر التاجر");
  expect(storefront).toContain("عمولة SWENETR 2.5% — يتحملها المشتري");
  expect(storefront).toContain("إجمالي ما سيدفعه المشتري");
  expect(storefront).toContain("buyerFeePreview.grossSaleMinor");
  expect(storefront).toContain("buyerFeePreview.buyerCommissionMinor");
  expect(storefront).toContain("buyerFeePreview.buyerPayableTotalMinor");
  expect(storefront).toContain("calculateBuyerPaidCommissionOrderPrice");
  expect(storefront).toContain("return priceMinor");
  expect(commerceApi).toContain('buyerCommissionPrice.sellerCommissionMinor');
  expect(commerceApi).toContain("buyerPayableTotalMinor: created.buyer_payable_total_minor");
  expect(commerceApi).toContain("الدفع الإلكتروني غير مفعّل في هذه النسخة");
});
