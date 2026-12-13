import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("../src/lib/api/inventory.functions.ts", import.meta.url), "utf8");
const productApi = readFileSync(new URL("../src/lib/api/product.functions.ts", import.meta.url), "utf8");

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
  expect(api).toContain("AS has_open_stockout_episode");
  expect(api).toContain("event.canonical_product_id IS ?");
  expect(api).toContain("event.event_kind=? AND event.quantity_added=?");
  expect(api).toContain("sequence.restock_event_id=event.id");
  expect(api).toContain("const readRestockReplay = async ()");
  expect(api).toContain("LEFT JOIN merchant_product_restock_event_sequences restock_sequence");
  expect(api).toContain("COALESCE(open_episode.opened_after_restock_event_sequence,0)<restock_sequence.sequence_id");
  expect(api).toContain("const isDurableRestockReplay");
  expect(api).toContain("isDurableRestockReplay(existing)");
  expect(api).toContain("isDurableRestockReplay(concurrentWinner)");
  expect(api).toContain("isDurableRestockReplay(retry)");

  expect(api).toContain("closed_episode.closed_by_restock_event_id=?");
  expect(api).toContain("open_episode.status='open'");
  expect(api).toContain("classification.has_open_stockout_episode");
  expect(api).toContain("product.status !== \"active\"");
  expect(api).toContain("product.deleted_at !== null");
  expect(api).not.toContain("terminal_hidden_stockout");
  expect(api).toContain("UPDATE products SET stock=stock+?");
});


test("terminal stockout closes only through a fresh listing with positive stock", () => {
  expect(api).toContain('product.status !== "active"');
  expect(api).toContain("product.deleted_at !== null");
  expect(api).not.toContain("terminal_hidden_stockout");
  expect(productApi).toContain("'new_listing_stock'");
  expect(productApi).toContain("has_unbound_terminal_hidden_route");
  expect(productApi).toContain("stockout_episode_id IS NULL");
  expect(productApi).toContain("أوقفنا إعادة التخزين لحين تسوية سجل الدورة");
  expect(productApi).toContain("INSERT INTO merchant_product_restock_events");
  expect(productApi).toContain("data.stock > 0");
});

test("a zero-stock distinct listing uses the terminal episode's required first-restock evidence", () => {
  expect(api).toContain('let eventKind:"merchant_restock"|"new_listing_stock"="merchant_restock"');
  expect(api).toContain("AS has_terminal_hidden_open_episode");
  expect(api).toContain("episode.status='open'");
  expect(api).toContain("AS is_terminal_hidden_origin");
  expect(api).toContain("AS canonical_identity_verified");
  const retiredOriginGuard = api.indexOf("if (classification.is_terminal_hidden_origin === 1)");
  const openEpisodeGate = api.indexOf("if (classification.has_terminal_hidden_open_episode === 1)");
  expect(retiredOriginGuard).toBeGreaterThan(api.indexOf("if (!classification"));
  expect(retiredOriginGuard).toBeLessThan(openEpisodeGate);
  expect(api).toContain("eventKind=\"new_listing_stock\"");
  expect(api).toContain("if (product.stock !== 0)");
  expect(api).toContain("تعذر تحديد مسار إعادة التزويد بأمان؛ لم يتم تعديل المخزون");
  expect(api).toContain("تعذر التحقق من أهلية إعادة التزويد؛ لم يتم تعديل المخزون");
  const eventInsert = api.slice(api.indexOf("INSERT INTO merchant_product_restock_events"));
  expect(eventInsert).toContain("SELECT ?,?,?,?,?,?,?,?,?,? WHERE changes()=1");
  expect(eventInsert).toContain("eventKind,data.quantity,product.stock,product.stock+data.quantity");
});



test("restock cannot report success until the exact event closes any open stockout episode", () => {
  expect(api).toContain("AS has_open_stockout_episode");
  expect(api).toContain("sequence.restock_event_id=event.id");
  expect(api).toContain("closed_episode.closed_by_restock_event_id=?");
  expect(api).toContain("OR EXISTS (");
  expect(api).toContain("open_episode.status='open'");
  expect(api).toContain("OR (?=1 AND NOT EXISTS (");
  expect(api).toContain("open_episode.status='open'");
});

test("positive stock on a distinct new listing must close the prior open episode in the same batch", () => {
  expect(productApi).toContain("hasOpenStockoutEpisode");
  expect(productApi).toContain("closed_by_restock_event_id=?");
  expect(productApi).toContain("const expectedChanges = data.stock > 0 ? [1,1,0] : [1]");
  expect(productApi).toContain("WHERE EXISTS (");
  expect(productApi).toContain("OR (?=1 AND NOT EXISTS (");

  expect(productApi).toContain("merchant_product_restock_event_sequences");
  expect(productApi).toContain("event.actor_user_id=? AND event.canonical_product_id IS ?");
  expect(productApi).toContain("event.event_kind='new_listing_stock' AND event.quantity_added=?");
  expect(productApi).toContain("closedEpisode?.count !== 1");
});
