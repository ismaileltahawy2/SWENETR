import { expect, test } from "bun:test";
import { buildCommissionFulfillmentPlan } from "../src/lib/commerce/commission-fulfillment-plan";
import { REFERRAL_DISTRIBUTION_POLICY_V2 } from "../src/lib/commerce/referral-channel-allocation";

const channels = {
  treeAvailable: true,
  transactionAvailable: true,
  evidenceVerified: true,
};

test("carves the indivisible minor unit out before distributing the 50/20/20/10 commission pools", () => {
  const plan = buildCommissionFulfillmentPlan(20, REFERRAL_DISTRIBUTION_POLICY_V2, channels);
  expect(plan.commissionMinor).toBe(1);
  expect(plan.roundingSurplusMinor).toBe(1);
  expect(plan.distributableCommissionMinor).toBe(0);
  expect(plan.baseAllocation.commissionMinor).toBe(0);
  expect(plan.baseAllocation.projectShareMinor).toBe(0);
  expect(plan.baseAllocation.referralTreeShareMinor).toBe(0);
  expect(plan.baseAllocation.transactionReferralShareMinor).toBe(0);
  expect(plan.baseAllocation.associationPoolMinor).toBe(0);
  expect(
    plan.baseAllocation.projectShareMinor
      + plan.baseAllocation.referralTreeShareMinor
      + plan.baseAllocation.transactionReferralShareMinor
      + plan.baseAllocation.associationPoolMinor
      + plan.roundingSurplusMinor,
  ).toBe(plan.commissionMinor);
});

test("distributes the full commission when no indivisible remainder exists", () => {
  const plan = buildCommissionFulfillmentPlan(50_000, REFERRAL_DISTRIBUTION_POLICY_V2, channels);
  expect(plan.commissionMinor).toBe(1_250);
  expect(plan.roundingSurplusMinor).toBe(0);
  expect(plan.distributableCommissionMinor).toBe(1_250);
  expect(plan.baseAllocation.projectShareMinor).toBe(625);
  expect(plan.baseAllocation.referralTreeShareMinor).toBe(250);
  expect(plan.baseAllocation.transactionReferralShareMinor).toBe(250);
  expect(plan.baseAllocation.associationPoolMinor).toBe(125);
});
