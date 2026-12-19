import { expect, test } from "bun:test";
import {
  buildCommissionDestinationPlanV2,
  COMMISSION_DESTINATION_POLICY_V2,
} from "../src/lib/commerce/commission-destination-allocation-v2";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";

const base = (): Parameters<typeof buildCommissionDestinationPlanV2>[0] => ({
  commissionMinor: 1000,
  sellerMerchantId: "merchant-executor",
  customerId: "customer-executor",
  associationMerchantIds: ["association-a"],
  associationState: "verified_present" as const,
  verticalMerchant: {
    state: "verified_present" as const,
    recipients: [{ id: "merchant-root", depthFromRoot: 0 }, { id: "merchant-near", depthFromRoot: 1 }],
  },
  verticalCustomer: {
    state: "verified_present" as const,
    recipients: [{ id: "customer-root", depthFromRoot: 0 }, { id: "customer-near", depthFromRoot: 1 }],
  },
  horizontalMerchant: {
    state: "verified_present" as const,
    recipients: [{ id: "route-merchant-a" }, { id: "route-merchant-b" }],
  },
  treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
});

test("uses the owner-approved 50/10/20/20 destination split and conserves every unit", () => {
  const plan = buildCommissionDestinationPlanV2(base());
  expect(plan.policyVersion).toBe(COMMISSION_DESTINATION_POLICY_V2);
  expect(plan).toMatchObject({
    projectShareMinor: 500,
    associationPoolMinor: 100,
    verticalPoolMinor: 200,
    horizontalPoolMinor: 200,
    totalAccountedMinor: 1000,
  });
  expect(plan.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(1000);
});

test("reallocates the absent vertical side to the only eligible vertical tree, never to horizontal", () => {
  const input = base();
  input.verticalMerchant = { state: "verified_absent", recipients: [] };
  const plan = buildCommissionDestinationPlanV2(input);
  expect(plan.lines.filter(line => line.destination === "vertical_customer" && line.disposition === "reward")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(200);
  expect(plan.lines.filter(line => line.destination === "horizontal_merchant" && line.disposition === "reward")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(200);
  expect(plan.lines.filter(line => line.destination === "budget_surplus")).toHaveLength(0);
});

test("routes the entire vertical pool to Budget Surplus when both vertical trees are authoritatively absent", () => {
  const input = base();
  input.verticalMerchant = { state: "verified_absent", recipients: [] };
  input.verticalCustomer = { state: "verified_absent", recipients: [] };
  const plan = buildCommissionDestinationPlanV2(input);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    destination: "budget_surplus", reason: "verified_absent", amountMinor: 200,
  }));
  expect(plan.lines.filter(line => line.destination === "horizontal_merchant" && line.disposition === "reward")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(200);
});

test("keeps horizontal and vertical pools independent when horizontal merchants are absent", () => {
  const input = base();
  input.horizontalMerchant = { state: "verified_absent", recipients: [] };
  const plan = buildCommissionDestinationPlanV2(input);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    destination: "budget_surplus", reason: "verified_absent", amountMinor: 200,
  }));
  expect(plan.lines.filter(line => line.destination.startsWith("vertical_") && line.disposition === "reward")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(200);
});

test("holds unverified evidence instead of misclassifying it as confirmed surplus", () => {
  const input = base();
  input.verticalCustomer = { state: "unverified", recipients: [] };
  const plan = buildCommissionDestinationPlanV2(input);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    destination: "vertical_merchant", disposition: "held", reason: "evidence_unverified", amountMinor: 200,
  }));
});

test("routes missing Association eligibility and equal-share remainder immediately to Budget Surplus", () => {
  const input = base();
  input.associationMerchantIds = [];
  input.associationState = "verified_absent";
  const plan = buildCommissionDestinationPlanV2(input);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    destination: "budget_surplus", reason: "verified_absent", amountMinor: 100,
  }));
  const odd = base();
  odd.associationMerchantIds = ["association-a", "association-b", "association-c"];
  const oddPlan = buildCommissionDestinationPlanV2(odd);
  expect(oddPlan.lines.filter(line => line.destination === "association" && line.disposition === "reward")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(99);
  expect(oddPlan.lines).toContainEqual(expect.objectContaining({
    destination: "budget_surplus", reason: "fractional_remainder", amountMinor: 1,
  }));
});

test("excludes transaction principals from all referral paths", () => {
  const input = base();
  input.horizontalMerchant = { state: "verified_present", recipients: [{ id: "customer-executor" }] };
  expect(() => buildCommissionDestinationPlanV2(input)).toThrow("transaction executors cannot receive referral rewards");
});

test("rejects malformed ancestry instead of truncating or reshaping it", () => {
  const input = base();
  input.verticalMerchant = {
    state: "verified_present",
    recipients: [{ id: "merchant-root", depthFromRoot: 1 }],
  };
  expect(() => buildCommissionDestinationPlanV2(input)).toThrow("contiguous root-to-leaf");
});

test("uses the approved root-to-leaf geometric weights with the nearest referrer receiving the larger share", () => {
  const plan = buildCommissionDestinationPlanV2(base());
  const shares = plan.lines.filter(line => line.destination === "vertical_merchant" && line.disposition === "reward");
  expect(shares.map(line => line.amountMinor)).toEqual([33, 67]);
});

test("routes an indivisible minor unit from an equal two-sided vertical split to Budget Surplus", () => {
  const input = base();
  input.commissionMinor = 1003;
  const plan = buildCommissionDestinationPlanV2(input);
  expect(plan.verticalPoolMinor).toBe(201);
  expect(plan.lines.filter(line => line.sourceComponent === "vertical" && line.disposition === "reward")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(200);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    sourceComponent: "vertical", destination: "budget_surplus",
    reason: "fractional_remainder", amountMinor: 1,
  }));
  expect(plan.totalAccountedMinor).toBe(1003);
});

test("omits zero-value weighted vertical recipient lines for a one-minor-unit pool", () => {
  const input = base();
  input.commissionMinor = 5;
  input.verticalCustomer = { state: "verified_absent", recipients: [] };
  const plan = buildCommissionDestinationPlanV2(input);
  const verticalRewards = plan.lines.filter(line =>
    line.sourceComponent === "vertical" && line.disposition === "reward"
  );
  expect(verticalRewards).toEqual([expect.objectContaining({
    destination: "vertical_merchant",
    recipientId: "merchant-near",
    amountMinor: 1,
  })]);
  expect(plan.lines.every(line => line.amountMinor > 0)).toBe(true);
  expect(plan.totalAccountedMinor).toBe(input.commissionMinor);
});

test("new destination policy rejects the historical reverse 4:2:1 weighting rule", () => {
  const input = base();
  input.treeWeightingRuleVersion = "registration-tree-v2-parent-double-child" as never;
  expect(() => buildCommissionDestinationPlanV2(input))
    .toThrow("new destination policy requires the approved root-to-leaf 1:2:4:8 geometric weighting version");
});

test("excludes both transaction principals from Association rewards while preserving other eligible merchants", () => {
  const input = base();
  input.associationMerchantIds = ["merchant-executor", "customer-executor", "association-eligible"];
  const plan = buildCommissionDestinationPlanV2(input);
  expect(plan.lines.filter(line => line.destination === "association" && line.disposition === "reward")
    .map(line => line.recipientId)).toEqual(["association-eligible"]);
});

test("rejects transaction-principal candidates when Association evidence is non-present", () => {
  const unverified = base();
  unverified.associationState = "unverified";
  unverified.associationMerchantIds = [unverified.sellerMerchantId, unverified.customerId];
  expect(() => buildCommissionDestinationPlanV2(unverified))
    .toThrow("unverified Association evidence cannot carry beneficiary candidates");

  const absent = base();
  absent.associationState = "verified_absent";
  absent.associationMerchantIds = [absent.sellerMerchantId, absent.customerId];
  expect(() => buildCommissionDestinationPlanV2(absent))
    .toThrow("verified-absent Association evidence cannot carry beneficiary candidates");
});

test("rejects verified-present Association evidence with no source candidates", () => {
  const input = base();
  input.associationMerchantIds = [];
  input.associationState = "verified_present";
  expect(() => buildCommissionDestinationPlanV2(input))
    .toThrow("verified-present Association evidence requires candidates");
});

test("routes Association pool to Budget Surplus when verified candidates are only transaction principals", () => {
  const input = base();
  input.associationMerchantIds = ["merchant-executor", "customer-executor"];
  const plan = buildCommissionDestinationPlanV2(input);
  expect(plan.lines.filter(line => line.destination === "association" && line.disposition === "reward"))
    .toEqual([]);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    sourceComponent: "association", destination: "budget_surplus", disposition: "budget_surplus",
    reason: "verified_absent", amountMinor: 100,
  }));
  expect(plan.totalAccountedMinor).toBe(input.commissionMinor);
});

test("holds the Association component when canonical identity or eligibility evidence is unverified", () => {
  const input = base();
  input.associationMerchantIds = [];
  input.associationState = "unverified";
  const plan = buildCommissionDestinationPlanV2(input);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    sourceComponent: "association", destination: "association", disposition: "held",
    reason: "evidence_unverified", amountMinor: 100,
  }));
});


test("routes every horizontal equal-share remainder to its own Budget Surplus line", () => {
  const input = base();
  input.horizontalMerchant = {
    state: "verified_present",
    recipients: [{ id: "route-a" }, { id: "route-b" }, { id: "route-c" }],
  };
  const plan = buildCommissionDestinationPlanV2(input);
  const rewards = plan.lines.filter(line => line.destination === "horizontal_merchant" && line.disposition === "reward");
  expect(rewards.map(line => line.amountMinor)).toEqual([66, 66, 66]);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    sourceComponent: "horizontal", destination: "budget_surplus", disposition: "budget_surplus",
    reason: "fractional_remainder", amountMinor: 2,
  }));
  expect(plan.totalAccountedMinor).toBe(input.commissionMinor);
});

test("rejects an unknown Association evidence state instead of treating it as verified presence", () => {
  const input = base();
  input.associationState = "unreviewed" as never;
  expect(() => buildCommissionDestinationPlanV2(input)).toThrow("Association evidence state is invalid");
});

test("keeps the independent 20% horizontal and 20% vertical pools separate and excludes both transaction principals", () => {
  const input = base();
  const plan = buildCommissionDestinationPlanV2(input);
  const referralRewards = plan.lines.filter(line =>
    (line.sourceComponent === "horizontal" || line.sourceComponent === "vertical")
      && line.disposition === "reward"
  );
  expect(referralRewards.filter(line => line.sourceComponent === "horizontal")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(200);
  expect(referralRewards.filter(line => line.destination === "vertical_merchant")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(100);
  expect(referralRewards.filter(line => line.destination === "vertical_customer")
    .reduce((sum, line) => sum + line.amountMinor, 0)).toBe(100);
  expect(referralRewards.every(line =>
    line.recipientId !== input.sellerMerchantId && line.recipientId !== input.customerId
  )).toBe(true);

  const invalidPaths = [
    (candidate: typeof input) => { candidate.horizontalMerchant = {
      state: "verified_present", recipients: [{ id: input.sellerMerchantId }],
    }; },
    (candidate: typeof input) => { candidate.horizontalMerchant = {
      state: "verified_present", recipients: [{ id: input.customerId }],
    }; },
    (candidate: typeof input) => { candidate.verticalMerchant = {
      state: "verified_present", recipients: [{ id: input.customerId, depthFromRoot: 0 }],
    }; },
    (candidate: typeof input) => { candidate.verticalCustomer = {
      state: "verified_present", recipients: [{ id: input.sellerMerchantId, depthFromRoot: 0 }],
    }; },
  ];
  for (const configureInvalidPath of invalidPaths) {
    const invalid = base();
    configureInvalidPath(invalid);
    expect(() => buildCommissionDestinationPlanV2(invalid)).toThrow();
  }
});
