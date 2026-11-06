import { expect, test } from "bun:test";
import { buildReferralSettlementPlan } from "../src/lib/commerce/referral-settlement-plan";
import { buildReferralTreeTahawyPlan } from "../src/lib/commerce/referral-settlement-tahawy";
import {
  buildReferralSettlementAttributionSnapshot,
  type VerifiedReferralSettlementAttribution,
} from "../src/lib/commerce/referral-settlement-snapshot";

function source(overrides: Partial<VerifiedReferralSettlementAttribution> = {}): VerifiedReferralSettlementAttribution {
  return {
    ok: true,
    allocationId: "allocation-1",
    orderId: "order-1",
    reserveId: "reserve-1",
    currency: "EGP",
    allocationReferralShareMinor: 40,
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    rootToLeafUserIds: [],
    ancestryEdgeIdsRootToLeaf: [],
    ancestryRuleVersions: [],
    sellerMerchantId: "merchant-a",
    merchantAncestries: [
      { merchantId: "merchant-a", rootToLeafUserIds: ["merchant-root", "merchant-leaf"], edgeIdsRootToLeaf: ["merchant-edge-1", "merchant-edge-2"], ruleVersions: ["tree-v1", "tree-v1"] },
    ],
    eligibleMerchantIds: [],
    routeIds: [],
    routeParticipants: [],
    hasRegistrationAttribution: false,
    hasMerchantRegistrationAttribution: true,
    hasTransactionAttribution: false,
    ...overrides,
  };
}

function planFor(attribution: VerifiedReferralSettlementAttribution) {
  return buildReferralSettlementPlan({
    allocationReferralShareMinor: attribution.allocationReferralShareMinor,
    referralTreeShareMinor: attribution.referralTreeShareMinor,
    transactionReferralShareMinor: attribution.transactionReferralShareMinor,
    verifiedMerchantAncestries: attribution.merchantAncestries.map((item) => ({
      merchantId: item.merchantId,
      rootToLeafUserIds: item.rootToLeafUserIds,
    })),
    verifiedEligibleMerchantIds: attribution.eligibleMerchantIds,
  });
}

test("exact TAHAWY tree distribution is merchant-only and preserves the full vertical pool", () => {
  const attribution = source({ referralTreeShareMinor: 101, allocationReferralShareMinor: 101, transactionReferralShareMinor: 0 });
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution);
  const plan = planFor(attribution);
  const result = buildReferralTreeTahawyPlan({ poolTahawy: 101n, plan, snapshot });

  expect(result.customerSideTahawy).toBe(0n);
  expect(result.merchantSideTahawy).toBe(101n);
  expect(result.fractionalRemainderTahawy).toBe(0n);
  expect(result.unearnedTahawy).toBe(0n);
  expect(result.surplusReason).toBe("fractional_settlement_remainder");
  expect(result.beneficiaries.reduce((sum, item) => sum + item.amountTahawy, 0n)).toBe(101n);
  expect(result.beneficiaries.map((item) => item.userId)).toEqual(["merchant-leaf", "merchant-root"]);
});

test("verified merchant ancestry receives the complete exact TAHAWY pool", () => {
  const attribution = source({
    referralTreeShareMinor: 80,
    allocationReferralShareMinor: 80,
    transactionReferralShareMinor: 0,
    rootToLeafUserIds: [],
    ancestryEdgeIdsRootToLeaf: [],
    ancestryRuleVersions: [],
    hasRegistrationAttribution: false,
  });
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution);
  const plan = planFor(attribution);
  const result = buildReferralTreeTahawyPlan({ poolTahawy: 1000n, plan, snapshot });
  expect(result.customerSideTahawy).toBe(0n);
  expect(result.merchantSideTahawy).toBe(1000n);
  expect(result.beneficiaries.reduce((sum, item) => sum + item.amountTahawy, 0n)).toBe(1000n);
  expect(result.fractionalRemainderTahawy).toBe(0n);
  expect(result.unearnedTahawy).toBe(0n);
});

test("no verified ancestry preserves the entire exact TAHAWY amount as unearned", () => {
  const attribution = source({
    referralTreeShareMinor: 80,
    allocationReferralShareMinor: 80,
    transactionReferralShareMinor: 0,
    rootToLeafUserIds: [],
    ancestryEdgeIdsRootToLeaf: [],
    ancestryRuleVersions: [],
    merchantAncestries: [],
    sellerMerchantId: null,
    hasRegistrationAttribution: false,
    hasMerchantRegistrationAttribution: false,
  });
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution);
  const plan = planFor(attribution);
  const result = buildReferralTreeTahawyPlan({ poolTahawy: 777n, plan, snapshot });
  expect(result.beneficiaries).toEqual([]);
  expect(result.unearnedTahawy).toBe(777n);
  expect(result.surplusReason).toBe("confirmed_unearned");
});

test("positive minor-unit beneficiary cannot receive a zero TAHAWY entitlement", () => {
  const attribution = source({ referralTreeShareMinor: 20, allocationReferralShareMinor: 20, transactionReferralShareMinor: 0 });
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution);
  const plan = planFor(attribution);
  expect(() => buildReferralTreeTahawyPlan({ poolTahawy: 0n, plan, snapshot }))
    .toThrow(/zero TAHAWY/);
});


test("TAHAWY planner rejects injected customer ancestry or customer entitlement", () => {
  const attribution = source({ referralTreeShareMinor: 80, allocationReferralShareMinor: 80, transactionReferralShareMinor: 0 });
  const snapshot = buildReferralSettlementAttributionSnapshot(attribution);
  const plan = planFor(attribution);
  const forgedCustomerSnapshot = {
    ...snapshot,
    ancestry: {
      userIds: ["customer-referrer"],
      edgeIds: ["customer-edge"],
      ruleVersions: ["tree-v1"],
    },
  };
  expect(() => buildReferralTreeTahawyPlan({
    poolTahawy: 1000n,
    plan,
    snapshot: forgedCustomerSnapshot,
  })).toThrow(/customer referral ancestry and TAHAWY entitlements are not eligible/);

  const forgedCustomerPlan = {
    ...plan,
    customerTreeShareMinor: 1,
  };
  expect(() => buildReferralTreeTahawyPlan({
    poolTahawy: 1000n,
    plan: forgedCustomerPlan,
    snapshot,
  })).toThrow(/customer referral ancestry and TAHAWY entitlements are not eligible/);
});
