import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("merchant dashboard describes the approved buyer-paid commission policy and split", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");

  expect(dashboard).toContain("بنسبة 2.5%");
  expect(dashboard).toContain("يتحملها المشتري");
  expect(dashboard).toContain("50% للمشروع");
  expect(dashboard).toContain("20% لشجرة إحالات التسجيل");
  expect(dashboard).toContain("20% لإحالة البيع");
  expect(dashboard).toContain("10% لجمعية التجار");
  expect(dashboard).not.toContain("عمولة الشبكة الإجمالية البالغة 1%");
  expect(dashboard).not.toContain("قاعدة 50/40/10");
});

test("unpaid storefront order explains the buyer-paid fee without claiming payment is enabled", () => {
  const storefront = readFileSync(join(import.meta.dir, "../src/routes/index.tsx"), "utf8");

  expect(storefront).toContain("تُحسب عمولة SWENETR بنسبة 2.5%");
  expect(storefront).toContain("يتحملها المشتري");
  expect(storefront).toContain("لن يُحصّل أي مبلغ إلكتروني الآن");
  expect(storefront).toContain("A 2.5% SWENETR commission");
  expect(storefront).toContain("The buyer bears it");
  expect(storefront).toContain("no online payment is collected now");
});
