import { expect, test } from "bun:test";

const source = await Bun.file(
  new URL("../src/routes/developer.tsx", import.meta.url),
).text();

test("developer owner workspace exposes the V3 settlement-plan endpoint", () => {
  expect(source).toContain('import { prepareOwnerReferralV3Settlement } from "@/lib/api/referral-settlement.functions"');
  expect(source).toContain("prepareOwnerReferralV3Settlement({ data: { orderId } })");
  expect(source).toContain('aria-labelledby="v3-referral-settlement-title"');
});

test("the V3 plan action requires an explicit order ID and typed confirmation", () => {
  expect(source).toContain('v3SettlementConfirmation.trim() !== "إعداد خطة إحالة V3"');
  expect(source).toContain('!v3SettlementOrderId.trim() || v3SettlementConfirmation.trim() !== "إعداد خطة إحالة V3"');
  expect(source).toContain('اكتب: إعداد خطة إحالة V3');
});

test("the owner UI labels the result as a held plan and never represents it as a payout", () => {
  expect(source).toContain("لا تستهلك احتياطي العمولة، ولا تصرف مكافآت");
  expect(source).toContain("الاحتياطي غير محرر · الصرف غير مفعّل");
  expect(source).toContain("v3SettlementResult.repeated");
  expect(source).not.toContain("releaseReferralReserve");
  expect(source).not.toContain("payReferralReward");
});
