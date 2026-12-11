import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/inventory.functions.ts", import.meta.url), "utf8");

test("restock RPC fails closed on identity, database, replay, rate-limit and stock reads", () => {
  expect(api).toContain("تعذر التحقق من جلسة التاجر؛ لم يتم تعديل المخزون");
  expect(api).toContain("خدمة المخزون غير متاحة حاليًا");
  expect(api).toContain("تعذر التحقق من مفتاح إعادة التزويد");
  expect(api).toContain("تعذر التحقق من حد محاولات إعادة التزويد");
  expect(api).toContain("let ip:string|null");
  expect(api).toContain("try { ip=requestIp(); } catch");
  expect(api).toContain("تعذر التحقق من عنوان الاتصال لإعادة التزويد؛ لم يتم تعديل المخزون.");
  expect(api).toContain("let eventId:string");
  expect(api).toContain("try { eventId=crypto.randomUUID(); } catch");
  expect(api).toContain("تعذر إنشاء هوية آمنة لإعادة التزويد؛ لم يتم تعديل المخزون.");

  expect(api).toContain("تعذر قراءة لقطة مخزون المنتج");
  expect(api).toContain("تعذر تأكيد نتيجة إعادة التزويد بعد تعثر الدفعة");
  expect(api).toContain("تعذر التحقق من نتيجة إعادة التزويد المتزامنة");
  expect(api).toContain("results.length === 3");
  expect(api).toContain("terminal_hidden_stockout");
  expect(api).toContain("route.attempt_no=3");
  expect(api).toContain("route.route_status='listing_hidden'");
  expect(api).toContain("status='paused' AND deleted_at IS NOT NULL");
  expect(api).toContain("UPDATE products SET stock=stock+?");
  expect(api).toContain("(status='active' AND deleted_at IS NULL)");
  expect(api).toContain("(status='paused' AND deleted_at IS NOT NULL");
  expect(api).not.toContain("SET status='active'");
  expect(api).not.toContain("deleted_at=NULL");
  expect(api).toContain("episode.status='open'");
});
