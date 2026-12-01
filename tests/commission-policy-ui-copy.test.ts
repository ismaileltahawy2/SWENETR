import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("merchant dashboard describes the shared 1.25% payer split and independent referral pools", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");

  expect(dashboard).toContain("العمولة الإجمالية 2.5%");
  expect(dashboard).toContain("يتحمل المشتري 1.25% ويتحمل التاجر 1.25%");
  expect(dashboard).toContain("50% للمشروع");
  expect(dashboard).toContain("20% للإحالة الرأسية لتسجيل التجار");
  expect(dashboard).toContain("20% للإحالة الأفقية لمسار البيع");
  expect(dashboard).toContain("10% لجمعية التجار");
  expect(dashboard).toContain("حصة المسار الغائب تذهب إلى فائض الميزانية");
  expect(dashboard).not.toContain("يتحملها المشتري");
  expect(dashboard).not.toContain("قاعدة 50/40/10");
});

test("storefront explains the shared payer split and default-closed same-order commission gate", () => {
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");

  expect(storefront).toContain("1.25% على المشتري و1.25% على التاجر");
  expect(storefront).toContain("يبقى الطلب معلّقًا في المتجر");
  expect(storefront).toContain("على الطلب نفسه");
  expect(storefront).toContain("لا يصدر إيصال للعميل قبل إثبات السداد");
  expect(storefront).toContain("1.25% buyer-paid and 1.25% merchant-paid");
  expect(storefront).toContain("the order remains pending in the store");
  expect(storefront).toContain("the same order proceeds");
  expect(storefront).toContain("No customer receipt is issued before payment evidence exists");
  expect(storefront).toContain("does not collect online payments");
  expect(storefront).not.toContain("The buyer bears it");
  expect(storefront).not.toContain("يتحملها المشتري");
});
