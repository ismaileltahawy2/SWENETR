import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const fulfillmentSource = readFileSync("src/lib/api/order-fulfillment.functions.ts", "utf8");

test("uncertain fulfillment acknowledgements reconcile the complete atomic vault and referral commit set", () => {
  expect(fulfillmentSource).toContain("async function hasCommittedVaultFulfillment");
  expect(fulfillmentSource).toContain("تعذر التحقق من جلسة التاجر");
  expect(fulfillmentSource).toContain("خدمة الطلبات غير متاحة حاليًا");
  expect(fulfillmentSource).toContain("تعذر التحقق من حد محاولات إتمام الطلبات");
  expect(fulfillmentSource).toContain("تعذر قراءة لقطة الطلب");
  expect(fulfillmentSource).toContain("v.payload_sha256=? AND v.state='policy_review'");
  expect(fulfillmentSource).toContain("e.event_type='fulfilled'");
  expect(fulfillmentSource).toContain("e.event_type='commission_vault_held'");
  expect(fulfillmentSource).toContain("commission_pending_destination_plan_commits");
  expect(fulfillmentSource).toContain("commission_pending_referral_v4_plan_commits");
  expect(fulfillmentSource).toContain("commission_pending_referral_v4_tahawy_plan_commits");
  expect(fulfillmentSource).toContain("commission_pending_horizontal_referral_eligibility_decisions");
  expect(fulfillmentSource).toContain("destinationPlanRequired:Boolean(destinationPlan)");
  expect(fulfillmentSource).toContain("v4CurrencyPlanRequired:v4CommitIndex>=0");
  expect(fulfillmentSource).toContain("v4TahawyPlanRequired:v4TahawyCommitIndex>=0");
  expect(fulfillmentSource).toContain("horizontalEligibilityCount");
  expect(fulfillmentSource).toContain("تم تأكيد إتمام الطلب من السجل الذري المحفوظ");
  expect(fulfillmentSource).toContain("لا تبدأ طلبًا بديلًا قبل مراجعة حالة الطلب الأصلي");
  expect(fulfillmentSource).toContain("تعذر التحقق من جميع أدلة إتمام الطلب أو تثبيت لقطة العمولة");
});

test("completed-order replay read quota precedes quantity, vault, route, and journal reconciliation reads", () => {
  const handlerStart = fulfillmentSource.indexOf("export const updateOrderStatus");
  expect(handlerStart).toBeGreaterThanOrEqual(0);
  const handlerSource = fulfillmentSource.slice(handlerStart);
  const customerIdentityGate = handlerSource.indexOf("const customerUserId = order.customer_user_id;");
  const replayGateIndex = handlerSource.indexOf('if (order.status === "fulfilled")');
  const replayReadLimit = handlerSource.indexOf('incrementRateLimit(db, replayRateKey) > 300');
  const adjustmentRead = handlerSource.indexOf("const adjustmentResult = await db.prepare");
  const firstVaultRead = handlerSource.indexOf("const heldVault = await db.prepare");
  const fulfilledReplayIndexes = [...handlerSource.matchAll(/if \(order\.status === "fulfilled"\)/g)]
    .map((match) => match.index ?? -1);
  const acceptedStateGate = handlerSource.indexOf('if (order.status === "accepted") {', replayReadLimit);
  const newAttemptLimit = handlerSource.indexOf('incrementRateLimit(db, rateKey) > 20', acceptedStateGate);
  expect(customerIdentityGate).toBeGreaterThanOrEqual(0);
  expect(replayGateIndex).toBeGreaterThan(customerIdentityGate);
  expect(replayReadLimit).toBeGreaterThan(replayGateIndex);
  expect(adjustmentRead).toBeGreaterThan(replayReadLimit);
  expect(firstVaultRead).toBeGreaterThan(replayReadLimit);
  expect(fulfilledReplayIndexes.length).toBeGreaterThanOrEqual(3);
  expect(fulfilledReplayIndexes.slice(1).every((index) => index > replayReadLimit)).toBe(true);
  expect(handlerSource).toContain('digestKey("merchant-order-fulfillment-replay:" + user.id + ":" + replayIp)');
  expect(acceptedStateGate).toBeGreaterThan(replayReadLimit);
  expect(newAttemptLimit).toBeGreaterThan(acceptedStateGate);
  expect(newAttemptLimit).toBeLessThan(adjustmentRead);
  expect(newAttemptLimit).toBeLessThan(firstVaultRead);
  expect(handlerSource).toContain('digestKey("merchant-order-fulfillment:" + user.id + ":" + ip)');
});
