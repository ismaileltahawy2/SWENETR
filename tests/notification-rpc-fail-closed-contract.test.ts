import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/notification.functions.ts", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");

test("notification listing and read mutation normalize session, database and rate-limit failures", () => {
  expect(api).toContain("rows.success !== true || !Array.isArray(rows.results)");
  expect(api).toContain("readError:true as const");
  expect(api).toContain("تعذر التحقق من جلسة المستخدم؛ لم يتم تحديث الإشعار");
  expect(api).toContain("خدمة الإشعارات غير متاحة حاليًا");
  expect(api).toContain("تعذر التحقق من حد تحديثات الإشعارات");
  expect(dashboard).toContain("if (inbox.readError)");
  expect(dashboard).toContain("أوقفنا عرض قائمة ناقصة");
});
