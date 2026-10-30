import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("merchant dashboard describes the approved commission split", () => {
  const dashboard = readFileSync(join(import.meta.dir, "../src/routes/dashboard.tsx"), "utf8");

  expect(dashboard).toContain("عمولة البيع العادي الإجمالية 2.5% من قيمة البيع");
  expect(dashboard).toContain("1.25% على المشتري و1.25% على التاجر");
  expect(dashboard).toContain("50% للمشروع");
  expect(dashboard).toContain("20% لشجرة إحالات التسجيل");
  expect(dashboard).toContain("20% لإحالة البيع");
  expect(dashboard).toContain("10% لجمعية التجار");
  expect(dashboard).not.toContain("قاعدة 50/40/10");
  expect(dashboard).not.toContain("الإجمالية البالغة 1%");
});
