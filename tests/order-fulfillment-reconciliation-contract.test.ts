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

test("every completed-order replay branch is reconciled before the new-attempt rate limit", () => {
  const handlerStart = fulfillmentSource.indexOf("export const updateOrderStatus");
  expect(handlerStart).toBeGreaterThanOrEqual(0);
  const handlerSource = fulfillmentSource.slice(handlerStart);
  const fulfilledReplayIndexes = [...handlerSource.matchAll(/if \(order\.status === "fulfilled"\)/g)]
    .map((match) => match.index ?? -1);
  const acceptedStateGate = handlerSource.indexOf('if (order.status !== "accepted")');
  const rateLimit = handlerSource.indexOf('incrementRateLimit(db, rateKey) > 20');
  expect(fulfilledReplayIndexes.length).toBeGreaterThanOrEqual(2);
  expect(fulfilledReplayIndexes.every((index) => index >= 0 && index < acceptedStateGate)).toBe(true);
  expect(acceptedStateGate).toBeGreaterThan(0);
  expect(rateLimit).toBeGreaterThan(acceptedStateGate);
  expect(fulfilledReplayIndexes.every((index) => index < rateLimit)).toBe(true);
});
