import { describe, expect, test } from "bun:test";
import { buildReferralSettlementPlan, buildVersionedReferralSettlementPlan } from "../src/lib/commerce/referral-settlement-plan";
import { buildVersionedVerifiedReferralAttributionPlan } from "../src/lib/commerce/verified-referral-attribution-plan";
import { buildReferralSettlementDestinations } from "../src/lib/commerce/referral-settlement-destinations";
import type { VerifiedReferralAncestry } from "../src/lib/commerce/referral-ancestry-resolver";
import type { StockoutJourneyHopAttributionInput } from "../src/lib/commerce/stockout-route-referral-attribution";

const digest = "a".repeat(64);
const ancestry: VerifiedReferralAncestry = {
  ok: true,
  rootToLeafUserIds: ["user-a", "user-b"],
  edgeIdsRootToLeaf: ["edge-a-b", "edge-b-c"],
  ruleVersions: ["referral-tree-v1-parent-half-child"],
};
const hops: StockoutJourneyHopAttributionInput[] = [
  {
    hopIndex: 1, originalProductId: "product-a", originalMerchantId: "merchant-a",
    receivingProductId: "product-b", receivingMerchantId: "merchant-b",
    canonicalProductId: "canonical-1", manufacturingYear: "2025", routeStatus: "restock_notified",
  },
  {
    hopIndex: 2, originalProductId: "product-b", originalMerchantId: "merchant-b",
    receivingProductId: "product-c", receivingMerchantId: "merchant-c",
    canonicalProductId: "canonical-1", manufacturingYear: "2025", routeStatus: "listing_hidden",
  },
];

describe("referral settlement destination projection", () => {
  test("binds tree beneficiaries to their immediate child and excludes the horizontal executor", () => {
    const plan = buildReferralSettlementPlan({
      allocationReferralShareMinor: 40,
      referralTreeShareMinor: 20,
      transactionReferralShareMinor: 20,
      verifiedRootToLeafUserIds: ["user-a", "user-b"],
      verifiedEligibleMerchantIds: ["merchant-a", "merchant-b"],
    });
    const result = buildReferralSettlementDestinations({
      orderId: "order-c", allocationId: "allocation-c", currency: "EGP",
      ruleVersion: "commission-split-v2-50-20-20-10",
      customerUserId: "user-c", executingMerchantId: "merchant-c",
      evidenceSha256: digest, journeySessionId: "journey-c", journeySnapshotSha256: digest,
      ancestry, fulfilledJourneyHops: hops, plan,
    });
    expect(result.treeRewards.map((item) => [item.beneficiaryUserId,item.childUserId,item.depthFromRoot]))
      .toEqual([["user-a","user-b",0],["user-b","user-c",1]]);
    expect(result.transactionRewards.map((item) => [item.beneficiaryMerchantId,item.referredToMerchantId]))
      .toEqual([["merchant-a","merchant-b"],["merchant-b","merchant-c"]]);
    expect(result.transactionRewards.some((item) => item.beneficiaryMerchantId === "merchant-c")).toBe(false);
    expect(result.totalReclassifiedMinor).toBe(40);
  });

  test("coalesces same-reason surplus while retaining per-component amounts", () => {
    const plan = buildReferralSettlementPlan({
      allocationReferralShareMinor: 2,
      referralTreeShareMinor: 1,
      transactionReferralShareMinor: 1,
      verifiedRootToLeafUserIds: [],
      verifiedEligibleMerchantIds: [],
    });
    const result = buildReferralSettlementDestinations({
      orderId: "order-none", allocationId: "allocation-none", currency: "EGP",
      ruleVersion: "commission-split-v2-50-20-20-10",
      customerUserId: "user-none", executingMerchantId: "merchant-executor",
      evidenceSha256: digest, journeySessionId: null, journeySnapshotSha256: null,
      ancestry: { ok: false, reason: "no_referral_attribution", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
      fulfilledJourneyHops: [], plan,
    });
    expect(result.budgetSurplusDestinations).toEqual([{
      reason: "no_referral_attribution",
      amountMinor: 2,
      componentAmounts: [
        { componentKey: "referral_tree", amountMinor: 1 },
        { componentKey: "transaction_referral", amountMinor: 1 },
      ],
    }]);
  });

  test("routes the complete referral pool to the only verified horizontal path", () => {
    const plan = buildReferralSettlementPlan({
      allocationReferralShareMinor: 8,
      referralTreeShareMinor: 0,
      transactionReferralShareMinor: 8,
      verifiedRootToLeafUserIds: [],
      verifiedEligibleMerchantIds: ["merchant-a","merchant-b"],
    });
    const result = buildReferralSettlementDestinations({
      orderId: "order-horizontal-only", allocationId: "allocation-horizontal-only", currency: "EGP",
      ruleVersion: "commission-split-v2-50-20-20-10",
      customerUserId: "user-horizontal-only", executingMerchantId: "merchant-c",
      evidenceSha256: digest, journeySessionId: "journey-horizontal-only", journeySnapshotSha256: digest,
      ancestry: { ok: false, reason: "no_referral_attribution", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
      fulfilledJourneyHops: hops, plan,
    });
    expect(result.transactionRewards.map(item=>[item.beneficiaryMerchantId,item.amountMinor]))
      .toEqual([["merchant-a",4],["merchant-b",4]]);
    expect(result.budgetSurplusDestinations).toEqual([]);
    expect(result.totalReclassifiedMinor).toBe(8);
  });

  test("rejects unverified ancestry and mismatched journey executor", () => {
    const plan = buildReferralSettlementPlan({
      allocationReferralShareMinor: 1,
      referralTreeShareMinor: 1,
      transactionReferralShareMinor: 0,
      verifiedRootToLeafUserIds: [],
      verifiedEligibleMerchantIds: [],
    });
    const base = {
      orderId: "order-invalid", allocationId: "allocation-invalid", currency: "EGP",
      ruleVersion: "commission-split-v2-50-20-20-10",
      customerUserId: "user-invalid", executingMerchantId: "merchant-executor",
      evidenceSha256: digest, journeySessionId: null, journeySnapshotSha256: null,
      fulfilledJourneyHops: [] as StockoutJourneyHopAttributionInput[], plan,
    };
    expect(() => buildReferralSettlementDestinations({
      ...base,
      ancestry: { ok: false, reason: "unverified_ancestry", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
    })).toThrow(/invalid ancestry|unverified ancestry/);
    expect(() => buildReferralSettlementDestinations({
      ...base,
      ancestry: { ok: false, reason: "no_referral_attribution", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
      fulfilledJourneyHops: hops,
    })).toThrow(/executing merchant/);
  });

  test("persists merchant/customer path provenance in existing reward snapshots", () => {
    const plan = buildVersionedReferralSettlementPlan({
      allocationReferralShareMinor: 70,
      referralTreeShareMinor: 70,
      transactionReferralShareMinor: 0,
      verifiedMerchantRootToLeafUserIds: ["merchant-root", "merchant-nearest"],
      verifiedCustomerRootToLeafUserIds: ["customer-root", "customer-nearest"],
      verifiedEligibleMerchantIds: [],
      treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
    });
    const merchantAncestry: VerifiedReferralAncestry = {
      ok: true,
      rootToLeafUserIds: ["merchant-root", "merchant-nearest"],
      edgeIdsRootToLeaf: ["merchant-edge-root", "merchant-edge-nearest"],
      ruleVersions: ["referral-tree-v1-parent-half-child"],
    };
    const customerAncestry: VerifiedReferralAncestry = {
      ok: true,
      rootToLeafUserIds: ["customer-root", "customer-nearest"],
      edgeIdsRootToLeaf: ["customer-edge-root", "customer-edge-nearest"],
      ruleVersions: ["referral-tree-v1-parent-half-child"],
    };
    const result = buildReferralSettlementDestinations({
      orderId: "order-dual", allocationId: "allocation-dual", currency: "EGP",
      ruleVersion: "commission-split-v2-50-20-20-10",
      customerUserId: "customer-executor", executingMerchantId: "merchant-executor",
      evidenceSha256: digest, journeySessionId: null, journeySnapshotSha256: null,
      ancestry: customerAncestry, merchantAncestry,
      fulfilledJourneyHops: [], plan,
    });
    expect(result.treeRewards.map((item) => JSON.parse(item.ancestrySnapshot).treePath))
      .toEqual(["merchant", "merchant", "customer", "customer"]);
    expect(result.treeRewards.map((item) => JSON.parse(item.attributionEvidence).treePath))
      .toEqual(["merchant", "merchant", "customer", "customer"]);
    expect(result.totalReclassifiedMinor).toBe(70);
  });


test("composes both vertical role paths and the independent horizontal route in one destination projection", () => {
  const merchantAncestry: VerifiedReferralAncestry = {
    ok: true,
    rootToLeafUserIds: ["merchant-root", "merchant-nearest"],
    edgeIdsRootToLeaf: ["merchant-edge-root", "merchant-edge-nearest"],
    ruleVersions: ["referral-tree-v1-parent-half-child"],
  };
  const customerAncestry: VerifiedReferralAncestry = {
    ok: true,
    rootToLeafUserIds: ["customer-root", "customer-nearest"],
    edgeIdsRootToLeaf: ["customer-edge-root", "customer-edge-nearest"],
    ruleVersions: ["referral-tree-v1-parent-half-child"],
  };
  const plan = buildVersionedVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 100,
    referralTreeShareMinor: 70,
    transactionReferralShareMinor: 30,
    ancestry: customerAncestry,
    merchantAncestry,
    fulfilledJourneyHops: hops,
    eligibleHorizontalMerchantIds: ["merchant-a", "merchant-b"],
    excludedPrincipalUserIds: ["merchant-c", "customer-c"],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  });
  const result = buildReferralSettlementDestinations({
    orderId: "order-dual-plus-horizontal",
    allocationId: "allocation-dual-plus-horizontal",
    currency: "EGP",
    ruleVersion: "commission-split-v2-50-20-20-10",
    customerUserId: "customer-c",
    executingMerchantId: "merchant-c",
    evidenceSha256: digest,
    journeySessionId: "journey-c",
    journeySnapshotSha256: digest,
    ancestry: customerAncestry,
    merchantAncestry,
    fulfilledJourneyHops: hops,
    plan,
  });

  expect(result.treeRewards.map((item) => [item.beneficiaryUserId, item.amountMinor,
    JSON.parse(item.ancestrySnapshot).treePath]))
    .toEqual([
      ["merchant-root", 12, "merchant"],
      ["merchant-nearest", 23, "merchant"],
      ["customer-root", 12, "customer"],
      ["customer-nearest", 23, "customer"],
    ]);
  expect(result.transactionRewards.map((item) => [item.beneficiaryMerchantId, item.amountMinor]))
    .toEqual([["merchant-a", 15], ["merchant-b", 15]]);
  expect(result.treeRewards.some((item) => ["merchant-c", "customer-c"].includes(item.beneficiaryUserId))).toBe(false);
  expect(result.transactionRewards.some((item) => item.beneficiaryMerchantId === "merchant-c")).toBe(false);
  expect(result.referralTreeShareMinor).toBe(70);
  expect(result.transactionReferralShareMinor).toBe(30);
  expect(result.totalReclassifiedMinor).toBe(100);
});


test("keeps the V2 vertical pool in Budget Surplus when both vertical role paths are absent even if horizontal merchants qualify", () => {
  const absentAncestry: VerifiedReferralAncestry = {
    ok: false,
    reason: "no_referral_attribution",
    rootToLeafUserIds: [],
    edgeIdsRootToLeaf: [],
    ruleVersions: [],
  };
  const plan = buildVersionedVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 100,
    referralTreeShareMinor: 70,
    transactionReferralShareMinor: 30,
    ancestry: absentAncestry,
    merchantAncestry: absentAncestry,
    fulfilledJourneyHops: hops,
    eligibleHorizontalMerchantIds: ["merchant-a", "merchant-b"],
    excludedPrincipalUserIds: ["merchant-c", "customer-c"],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  });
  const result = buildReferralSettlementDestinations({
    orderId: "order-v2-vertical-absent",
    allocationId: "allocation-v2-vertical-absent",
    currency: "EGP",
    ruleVersion: "commission-split-v2-50-20-20-10",
    customerUserId: "customer-c",
    executingMerchantId: "merchant-c",
    evidenceSha256: digest,
    journeySessionId: "journey-v2-vertical-absent",
    journeySnapshotSha256: digest,
    ancestry: absentAncestry,
    merchantAncestry: absentAncestry,
    fulfilledJourneyHops: hops,
    plan,
  });

  expect(result.treeRewards).toEqual([]);
  expect(result.transactionRewards.map((item) => [item.beneficiaryMerchantId, item.amountMinor]))
    .toEqual([["merchant-a", 15], ["merchant-b", 15]]);
  expect(result.budgetSurplusDestinations).toEqual([{
    reason: "no_referral_attribution",
    amountMinor: 70,
    componentAmounts: [{ componentKey: "referral_tree", amountMinor: 70 }],
  }]);
  expect(result.referralTreeShareMinor).toBe(70);
  expect(result.transactionReferralShareMinor).toBe(30);
  expect(result.totalReclassifiedMinor).toBe(100);
});


  test("keeps historical customer-only destination attribution when merchant ancestry is also available", () => {
    const customerAncestry: VerifiedReferralAncestry = {
      ok: true,
      rootToLeafUserIds: ["legacy-customer-root", "legacy-customer-nearest"],
      edgeIdsRootToLeaf: ["legacy-customer-edge-1", "legacy-customer-edge-2"],
      ruleVersions: ["referral-tree-v1-parent-half-child"],
    };
    const merchantAncestry: VerifiedReferralAncestry = {
      ok: true,
      rootToLeafUserIds: ["merchant-root", "merchant-nearest"],
      edgeIdsRootToLeaf: ["merchant-edge-1", "merchant-edge-2"],
      ruleVersions: ["referral-tree-v1-parent-half-child"],
    };
    const plan = buildReferralSettlementPlan({
      allocationReferralShareMinor: 40,
      referralTreeShareMinor: 40,
      transactionReferralShareMinor: 0,
      verifiedRootToLeafUserIds: customerAncestry.rootToLeafUserIds,
      verifiedEligibleMerchantIds: [],
    });
    const legacyInput = {
      orderId: "legacy-v1-order",
      allocationId: "legacy-v1-allocation",
      currency: "EGP",
      ruleVersion: "commission-split-v2-50-20-20-10",
      customerUserId: "legacy-customer-executor",
      executingMerchantId: "merchant-executor",
      evidenceSha256: digest,
      journeySessionId: null,
      journeySnapshotSha256: null,
      ancestry: customerAncestry,
      fulfilledJourneyHops: [],
      plan,
    } as const;
    const historicalResult = buildReferralSettlementDestinations(legacyInput);
    const resultWithAdditionalMerchantEvidence = buildReferralSettlementDestinations({
      ...legacyInput,
      merchantAncestry,
    });

    expect(resultWithAdditionalMerchantEvidence.treeRewards).toEqual(historicalResult.treeRewards);
    expect(resultWithAdditionalMerchantEvidence.transactionRewards).toEqual(historicalResult.transactionRewards);
    expect(resultWithAdditionalMerchantEvidence.budgetSurplusDestinations).toEqual(historicalResult.budgetSurplusDestinations);
    expect(resultWithAdditionalMerchantEvidence.totalReclassifiedMinor).toBe(historicalResult.totalReclassifiedMinor);
    expect(resultWithAdditionalMerchantEvidence.treeRewards.map((item) => [
      item.beneficiaryUserId,
      JSON.parse(item.ancestrySnapshot).treePath,
      JSON.parse(item.attributionEvidence).treePath,
    ])).toEqual([
      ["legacy-customer-root", "customer", "customer"],
      ["legacy-customer-nearest", "customer", "customer"],
    ]);
    expect(resultWithAdditionalMerchantEvidence.totalReclassifiedMinor).toBe(40);
  });

});


test("creates a distinct vertical held component and does not absorb or reclassify the horizontal pool", () => {
  const unverifiedCustomer: VerifiedReferralAncestry = {
    ok: false, reason: "unverified_ancestry",
    rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
  };
  const absentMerchant: VerifiedReferralAncestry = {
    ok: false, reason: "no_referral_attribution",
    rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
  };
  const customerEvidence = {
    state: "unverified" as const, orderId: "order-held-dest", subjectId: "customer-c",
    source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["partial-customer-edge"], beneficiaryIds: [],
    snapshotDigest: null, authoritativeComplete: false as const,
  };
  const merchantEvidence = {
    state: "verified_absent" as const, orderId: "order-held-dest", subjectId: "merchant-c",
    source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["query:referral_tree_edges:child=merchant-c"], beneficiaryIds: [],
    snapshotDigest: "b".repeat(64), authoritativeComplete: true as const,
  };
  const plan = buildVersionedVerifiedReferralAttributionPlan({
    allocationReferralShareMinor: 100,
    referralTreeShareMinor: 70,
    transactionReferralShareMinor: 30,
    ancestry: unverifiedCustomer,
    merchantAncestry: absentMerchant,
    customerAncestryEvidence: customerEvidence,
    merchantAncestryEvidence: merchantEvidence,
    fulfilledJourneyHops: hops,
    eligibleHorizontalMerchantIds: ["merchant-a", "merchant-b"],
    excludedPrincipalUserIds: ["merchant-c", "customer-c"],
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
  });
  const result = buildReferralSettlementDestinations({
    orderId: "order-held-dest", allocationId: "allocation-held-dest", currency: "EGP",
    ruleVersion: "commission-split-v2-50-20-20-10",
    customerUserId: "customer-c", executingMerchantId: "merchant-c",
    evidenceSha256: digest, journeySessionId: "journey-held-dest", journeySnapshotSha256: digest,
    ancestry: unverifiedCustomer, merchantAncestry: absentMerchant,
    customerAncestryEvidence: customerEvidence, merchantAncestryEvidence: merchantEvidence,
    fulfilledJourneyHops: hops, plan,
  });
  expect(result.treeRewards).toEqual([]);
  expect(result.heldComponents).toEqual([{
    componentKey: "referral_tree", amountMinor: 70,
    reason: "unverified_ancestry", evidenceSha256: digest,
  }]);
  expect(result.totalHeldMinor).toBe(70);
  expect(result.transactionRewards.map((item) => [item.beneficiaryMerchantId, item.amountMinor]))
    .toEqual([["merchant-a", 15], ["merchant-b", 15]]);
  expect(result.totalReclassifiedMinor).toBe(30);
  expect(result.totalReclassifiedMinor + result.totalHeldMinor).toBe(100);
  expect(result.budgetSurplusDestinations).toEqual([]);
});

test("rejects buyer or seller principals from legacy vertical and horizontal destination rows", () => {
  const verticalPlan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 10,
    referralTreeShareMinor: 10,
    transactionReferralShareMinor: 0,
    verifiedRootToLeafUserIds: ["customer-principal"],
    verifiedEligibleMerchantIds: [],
  });
  const verticalAncestry: VerifiedReferralAncestry = {
    ok: true,
    rootToLeafUserIds: ["customer-principal"],
    edgeIdsRootToLeaf: ["edge-customer-principal"],
    ruleVersions: ["referral-tree-v1-parent-half-child"],
  };
  expect(() => buildReferralSettlementDestinations({
    orderId: "order-principal-vertical",
    allocationId: "allocation-principal-vertical",
    currency: "EGP",
    ruleVersion: "commission-split-v2-50-20-20-10",
    customerUserId: "customer-principal",
    executingMerchantId: "merchant-executor",
    evidenceSha256: digest,
    journeySessionId: null,
    journeySnapshotSha256: null,
    ancestry: verticalAncestry,
    fulfilledJourneyHops: [],
    plan: verticalPlan,
  })).toThrow(/transaction principal/);

  const sellerVerticalPlan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 10,
    referralTreeShareMinor: 10,
    transactionReferralShareMinor: 0,
    verifiedRootToLeafUserIds: ["merchant-executor"],
    verifiedEligibleMerchantIds: [],
  });
  expect(() => buildReferralSettlementDestinations({
    orderId: "order-seller-principal-vertical",
    allocationId: "allocation-seller-principal-vertical",
    currency: "EGP",
    ruleVersion: "commission-split-v2-50-20-20-10",
    customerUserId: "customer-other",
    executingMerchantId: "merchant-executor",
    evidenceSha256: digest,
    journeySessionId: null,
    journeySnapshotSha256: null,
    ancestry: {
      ok: true,
      rootToLeafUserIds: ["merchant-executor"],
      edgeIdsRootToLeaf: ["edge-seller-principal"],
      ruleVersions: ["referral-tree-v1-parent-half-child"],
    },
    fulfilledJourneyHops: [],
    plan: sellerVerticalPlan,
  })).toThrow(/transaction principal/);

  const horizontalPlan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 10,
    referralTreeShareMinor: 0,
    transactionReferralShareMinor: 10,
    verifiedRootToLeafUserIds: [],
    verifiedEligibleMerchantIds: ["merchant-a"],
  });
  expect(() => buildReferralSettlementDestinations({
    orderId: "order-principal-horizontal",
    allocationId: "allocation-principal-horizontal",
    currency: "EGP",
    ruleVersion: "commission-split-v2-50-20-20-10",
    customerUserId: "merchant-a",
    executingMerchantId: "merchant-c",
    evidenceSha256: digest,
    journeySessionId: "journey-principal-horizontal",
    journeySnapshotSha256: digest,
    ancestry: { ok: false, reason: "no_referral_attribution", rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [] },
    fulfilledJourneyHops: hops,
    plan: horizontalPlan,
  })).toThrow(/transaction referral beneficiary/);
});
