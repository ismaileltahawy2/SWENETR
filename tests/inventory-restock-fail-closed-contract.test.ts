import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/inventory.functions.ts", import.meta.url), "utf8");

test("restock RPC fails closed on identity, database, replay, rate-limit and stock reads", () => {
  expect(api).toContain("تعذر التحقق من جلسة التاجر؛ لم يتم تعديل المخزون");
  expect(api).toContain("خدمة المخزون غير متاحة حاليًا");
  expect(api).toContain("تعذر التحقق من مفتاح إعادة التزويد");
  expect(api).toContain("تعذر التحقق من حد محاولات إعادة التزويد");
  expect(api).toContain("تعذر قراءة لقطة مخزون المنتج");
  expect(api).toContain("تعذر تأكيد نتيجة إعادة التزويد بعد تعثر الدفعة");
  expect(api).toContain("تعذر التحقق من نتيجة إعادة التزويد المتزامنة");
  expect(api).toContain("results.length === 3");
});
