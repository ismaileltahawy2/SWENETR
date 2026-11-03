import { expect, test } from "bun:test";
import { buildReferralSettlementPlan } from "../src/lib/commerce/referral-settlement-plan";
import { buildReferralTreeTahawyPlan } from "../src/lib/commerce/referral-settlement-tahawy";
import { materializeReferralSettlementBatch } from "../src/lib/commerce/referral-settlement-materializer";
import type { ReferralSettlementAttributionSnapshot } from "../src/lib/commerce/referral-settlement-snapshot";

test("materializer prepares one complete held batch with exact pool conservation", () => {
  const snapshot: ReferralSettlementAttributionSnapshot = {
    schemaVersion: 2,
    allocationId: "allocation-1",
    orderId: "order-1",
    reserveId: "reserve-1",
    currency: "EGP",
    ancestry: {
      userIds: ["customer-referrer"],
      edgeIds: ["customer-edge"],
      ruleVersions: ["referral-tree-v1"],
    },
    sellerMerchantId: "merchant-seller",
    merchantAncestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    merchantAncestries: [{
      merchantId: "merchant-seller",
      userIds: [],
      edgeIds: [],
      ruleVersions: [],
    }],
    transactionReferral: {
      merchantIds: [],
      beneficiaryMerchantIds: [],
      routeIds: [],
      routeParticipants: [],
    },
  };

  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 20,
    referralTreeShareMinor: 10,
    transactionReferralShareMinor: 10,
    verifiedCustomerRootToLeafUserIds: ["customer-referrer"],
    verifiedMerchantAncestries: [{
      merchantId: "merchant-seller",
      rootToLeafUserIds: [],
    }],
    verifiedEligibleMerchantIds: [],
  });
  const treeTahawyPlan = buildReferralTreeTahawyPlan({
    poolTahawy: 1_000_000_000n,
    plan,
    snapshot,
  });

  const prepared: Array<{ sql: string; values: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          prepared.push({ sql, values });
          return {} as never;
        },
      };
    },
  };

  const materialized = materializeReferralSettlementBatch({
    db,
    snapshot,
    plan,
    treeTahawyPlan,
    referralTreeShareTahawy: "1000000000",
    customerUserId: "customer-account",
    actorUserId: "merchant-seller",
    committedAt: "2026-11-04 00:20:00",
  });

  expect(materialized.identity).toEqual({
    allocationId: "allocation-1",
    orderId: "order-1",
    settlementId: JSON.stringify(["referral-settlement", "allocation-1"]),
    idempotencyKey: "referral-settlement:v1:allocation-1",
  });
  expect(materialized.expected.reclassifications.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(20);
  expect(materialized.expected.treeRewards).toHaveLength(1);
  expect(materialized.expected.treeRewards[0]).toMatchObject({
    beneficiaryUserId: "customer-referrer",
    childUserId: "customer-account",
    amountMinor: 10,
    amountTahawy: "1000000000",
  });
  expect(materialized.expected.budgetSurplus).toMatchObject([
    { reason: "no_referral_attribution", amountMinor: 10, currency: "EGP" },
  ]);
  expect(materialized.expected.treePathRows).toHaveLength(1);
  expect(materialized.expected.routeRoleRows).toHaveLength(0);

  const phases = materialized.commands.map((command) => command.phase);
  expect(phases[0]).toBe("header");
  expect(phases.at(-2)).toBe("audit");
  expect(phases.at(-1)).toBe("commit");
  expect(phases.indexOf("reclassification")).toBeLessThan(phases.indexOf("destination"));
  expect(phases.indexOf("destination")).toBeLessThan(phases.indexOf("tree_path_evidence"));
  expect(phases.indexOf("tree_path_evidence")).toBeLessThan(phases.indexOf("audit"));
  expect(materialized.commands.every((command) => command.statement)).toBe(true);

  const treeInsert = prepared.find((item) => item.sql.includes("INSERT INTO referral_tree_rewards"));
  expect(treeInsert?.values).toContain("1000000000");
  expect(treeInsert?.sql).toContain("'held'");
  const commit = prepared.find((item) => item.sql.startsWith("UPDATE commission_referral_settlements"));
  expect(commit?.sql).toContain("status='committed'");
});

test("materializer rejects a TAHAWY pool that differs from the immutable source value", () => {
  const snapshot: ReferralSettlementAttributionSnapshot = {
    schemaVersion: 2,
    allocationId: "allocation-2",
    orderId: "order-2",
    reserveId: "reserve-2",
    currency: "EGP",
    ancestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    sellerMerchantId: "merchant-seller",
    merchantAncestry: { userIds: [], edgeIds: [], ruleVersions: [] },
    merchantAncestries: [{
      merchantId: "merchant-seller",
      userIds: [],
      edgeIds: [],
      ruleVersions: [],
    }],
    transactionReferral: {
      merchantIds: [],
      beneficiaryMerchantIds: [],
      routeIds: [],
      routeParticipants: [],
    },
  };
  const plan = buildReferralSettlementPlan({
    allocationReferralShareMinor: 0,
    referralTreeShareMinor: 0,
    transactionReferralShareMinor: 0,
    verifiedCustomerRootToLeafUserIds: [],
    verifiedMerchantAncestries: [{ merchantId: "merchant-seller", rootToLeafUserIds: [] }],
    verifiedEligibleMerchantIds: [],
  });
  const treeTahawyPlan = buildReferralTreeTahawyPlan({
    poolTahawy: 0n,
    plan,
    snapshot,
  });
  const db = { prepare: () => ({ bind: () => ({}) as never }) };

  expect(() => materializeReferralSettlementBatch({
    db,
    snapshot,
    plan,
    treeTahawyPlan,
    referralTreeShareTahawy: "1",
    customerUserId: null,
    actorUserId: "merchant-seller",
    committedAt: "2026-11-04 00:20:00",
  })).toThrow(/immutable allocation snapshot/);
});
