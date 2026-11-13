import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/routes/ai.tsx", import.meta.url), "utf8");

test("AI workspace exposes owner-scoped order timelines for customers and merchants", () => {
  expect(source).toContain('id: "orders.customer.timeline.read-own"');
  expect(source).toContain('id: "orders.merchant.timeline.read-own"');
  expect(source).toContain('roles: ["customer"], needsOrderId: true');
  expect(source).toContain('roles: ["merchant"], needsOrderId: true');
  expect(source).toContain('orderId: timelineOrderId.trim()');
  expect(source).toContain('capability + ":" + timelineOrderId.trim()');
  expect(source).toContain("pendingRequestIds[requestKey]");
  expect(source).toContain("delete next[requestKey]");
  expect(source).toContain('disabled={busy || ("needsOrderId" in action && action.needsOrderId && !timelineOrderId.trim())}');
});

test("AI workspace renders the allow-listed customer-visible order events", () => {
  expect(source).toContain("Array.isArray(value.events) ? value.events");
  expect(source).toContain('created: "تم إنشاء الطلب"');
  expect(source).toContain('record.eventType ?? record.event_type');
  expect(source).toContain('eventType: "نوع الحدث"');
  expect(source).toContain('accepted: "تم قبول الطلب"');
  expect(source).toContain('fulfilled: "تم إتمام الطلب"');
  expect(source).toContain('cancelled: "تم إلغاء الطلب"');
});
