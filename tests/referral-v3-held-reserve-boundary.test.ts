import { expect, test } from "bun:test";

const coordinator = await Bun.file(
  new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url),
).text();
const batchPlan = await Bun.file(
  new URL("../src/lib/commerce/referral-v3-atomic-fulfillment-batch.ts", import.meta.url),
).text();
const terminalGuard = await Bun.file(
  new URL("../src/lib/commerce/referral-v3-terminal-invariant-batch-guard.ts", import.meta.url),
).text();

test("V3 fulfillment preserves the combined referral reserve as held and untouched", () => {
  expect(terminalGuard).toContain("r.amount_minor=a.referral_share_minor");
  expect(terminalGuard).toContain("r.reason='held_for_review' AND r.status='reserved'");
  expect(terminalGuard).toContain("commission_referral_v3_settlements");
  expect(terminalGuard).toContain("commission_referral_settlements");
  expect(terminalGuard).toContain("commission_reserve_reclassifications");
  expect(terminalGuard).toContain("referral_tree_rewards");
  expect(terminalGuard).toContain("transaction_referral_rewards");
  expect(terminalGuard).toContain("legacy.bucket_key='referral'");
});

test("the V3 fulfillment batch creates evidence but does not settle, reclassify, or pay the reserve", () => {
  expect(batchPlan).toContain("allocationInsert");
  expect(batchPlan).toContain("enrollmentStatement");
  expect(batchPlan).toContain("evidenceStatement");
  expect(batchPlan).toContain("batchGuards.terminalInvariant");
  expect(batchPlan).not.toContain("commission_referral_v3_settlements");
  expect(batchPlan).not.toContain("commission_referral_settlements");
  expect(batchPlan).not.toContain("commission_reserve_reclassifications");
  expect(batchPlan).not.toContain("referral_tree_rewards");
  expect(batchPlan).not.toContain("transaction_referral_rewards");
  expect(batchPlan).not.toContain("payout");
});

test("the fulfillment coordinator reads V3 enrollments only for historical fulfilled-order replay", () => {
  expect(coordinator).toContain("loadReferralV3ReplayEnrollmentIds");
  expect(coordinator).toContain("loadReferralV3ReplayEnrollment");
  expect(coordinator).toContain("REFERRAL_DISTRIBUTION_POLICY_V2");
  expect(coordinator).not.toContain("writeReferralSettlementMaterialization");
  expect(coordinator).not.toContain("settleHeldReferralReserve");
  expect(coordinator).not.toContain("commission_referral_v3_settlements");
});
