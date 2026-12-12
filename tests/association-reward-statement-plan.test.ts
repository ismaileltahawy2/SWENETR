import { expect, test } from "bun:test";
import { buildAssociationRewardStatementPlan } from "../src/lib/commerce/association-reward-statement-plan";

function buildPlan(input: {
  associationPoolMinor: number;
  associationPoolTahawy: bigint;
  eligibleMerchantIds: string[];
  customerId?: string;
  rewards?: Array<{ merchantId: string; amountMinor: number }>;
  identityNeedsReview?: boolean;
  identityVerificationStatus?: string | null;
  identityVerifiedAt?: string | null;
  missingProductMerchantIds?: string[];
}) {
  const prepared: Array<{ sql: string; values: unknown[] }> = [];
  let id = 0;
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const statement = { sql, values };
          prepared.push(statement);
          return statement;
        },
      };
    },
  };
  const missingProducts = new Set(input.missingProductMerchantIds ?? []);
  const matchedProductByMerchant = new Map(input.eligibleMerchantIds.filter((merchantId) => !missingProducts.has(merchantId)).map((merchantId) => [merchantId, "canonical-product-listing"]));
  const plan = buildAssociationRewardStatementPlan({
    db,
    allocationId: "allocation-association-plan",
    orderId: "order-association-plan",
    sellerMerchantId: "seller-association-plan",
    customerId: input.customerId ?? "customer-association-plan",
    canonicalProductId: "canonical-product",
    currency: "EGP",
    ruleVersion: "commission-split-v2-50-20-20-10",
    associationPoolMinor: input.associationPoolMinor,
    associationPoolTahawy: input.associationPoolTahawy,
    eligibleMerchantIds: input.eligibleMerchantIds,
    rewards: input.rewards ?? [],
    matchedProductByMerchant,
    identityNeedsReview: input.identityNeedsReview ?? false,
    identityVerificationStatus: input.identityVerificationStatus ?? (input.identityNeedsReview ? "unverified" : "verified"),
    identityVerifiedAt: input.identityVerifiedAt ?? (input.identityNeedsReview ? null : "2026-10-25T00:00:00Z"),
    createId: () => "generated-" + (++id),
  });
  return { plan, prepared };
}

test("excludes both transaction principals from Association shares", () => {
  const { plan, prepared } = buildPlan({
    associationPoolMinor: 30,
    associationPoolTahawy: 300n,
    eligibleMerchantIds: ["seller-association-plan", "customer-association-plan", "merchant-a"],
    rewards: [
      { merchantId: "seller-association-plan", amountMinor: 0 },
      { merchantId: "customer-association-plan", amountMinor: 0 },
      { merchantId: "merchant-a", amountMinor: 30 },
    ],
  });
  expect(prepared.filter(statement =>
    statement.sql.includes("INSERT INTO association_pool_rewards") || statement.sql.includes("INSERT INTO association_reward_tahawy")
  )).toHaveLength(2);
  expect(plan.expectedRewardCount).toBe(1);
  expect(plan.expectedTahawyRewardCount).toBe(1);
  expect(plan.associationBaseTahawy).toBe(300n);
  for (const statement of prepared) {
    expect((statement.sql.match(/\?/g) ?? []).length).toBe(statement.values.length);
  }
});

test("does not fabricate a merchant principal for a guest buyer", () => {
  const prepared: Array<{ sql: string; values: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const statement = { sql, values };
          prepared.push(statement);
          return statement;
        },
      };
    },
  };
  const plan = buildAssociationRewardStatementPlan({
    db,
    allocationId: "guest-association-allocation",
    orderId: "guest-association-order",
    sellerMerchantId: "selling-merchant",
    customerId: "guest-order:guest-association-order",
    canonicalProductId: "canonical-product",
    currency: "EGP",
    ruleVersion: "commission-split-v2-50-20-20-10",
    associationPoolMinor: 10,
    associationPoolTahawy: 100n,
    eligibleMerchantIds: ["selling-merchant", "merchant-b", "other-merchant"],
    rewards: [
      { merchantId: "selling-merchant", amountMinor: 0 },
      { merchantId: "merchant-b", amountMinor: 5 },
      { merchantId: "other-merchant", amountMinor: 5 },
    ],
    matchedProductByMerchant: new Map([
      ["merchant-b", "buyer-product"],
      ["other-merchant", "other-product"],
    ]),
    identityNeedsReview: false,
    createId: () => "guest-association-generated",
  });

  expect(plan.expectedRewardCount).toBe(2);
  expect(plan.expectedTahawyRewardCount).toBe(2);
  const rewardStatements = prepared.filter(statement =>
    statement.sql.includes("INSERT INTO association_pool_rewards")
      || statement.sql.includes("INSERT INTO association_reward_tahawy"),
  );
  expect(rewardStatements).toHaveLength(4);
  for (const statement of rewardStatements) {
    expect((statement.sql.match(/\?/g) ?? []).length).toBe(statement.values.length);
    expect(statement.sql).not.toContain("guest-order:");
    expect(statement.values).toContain("guest-order:guest-association-order");
    expect(statement.values[3]).not.toBe("guest-order:guest-association-order");
  }
});

test("binds exactly one SQL value for every Association statement placeholder", () => {
  const { prepared } = buildPlan({
    associationPoolMinor: 25,
    associationPoolTahawy: 2500n,
    eligibleMerchantIds: ["merchant-a", "merchant-b"],
    rewards: [
      { merchantId: "merchant-a", amountMinor: 12 },
      { merchantId: "merchant-b", amountMinor: 13 },
    ],
  });
  for (const statement of prepared) {
    expect((statement.sql.match(/\?/g) ?? []).length).toBe(statement.values.length);
  }
  expect(prepared.some((statement) => statement.sql.includes("'priorFulfilledSales'"))).toBe(true);
  expect(prepared.filter((statement) => statement.sql.includes("INSERT INTO association_pool_rewards") || statement.sql.includes("INSERT INTO association_reward_tahawy")).every((statement) => statement.sql.includes("length(trim(c.verified_at))>0"))).toBe(true);
  expect(prepared.filter((statement) => statement.sql.includes("INSERT INTO association_pool_rewards") || statement.sql.includes("INSERT INTO association_reward_tahawy")).every((statement) => statement.sql.includes("'buyerExcluded',json('true')"))).toBe(true);
});

test("records the entire TAHAWY Association pool as confirmed unearned when no merchants qualify", () => {
  const { plan, prepared } = buildPlan({
    associationPoolMinor: 25,
    associationPoolTahawy: 2500n,
    eligibleMerchantIds: [],
  });
  const surplus = prepared.find((statement) => statement.sql.includes("INSERT INTO budget_surplus_tahawy_entries"));
  expect(surplus?.values).toContain("2500");
  expect(surplus?.values).toContain("confirmed_unearned");
  expect(surplus?.values).toContain("budget-surplus-tahawy:allocation-association-plan:association-no-eligible");
  expect(plan.associationRemainderTahawy).toBe(2500n);
  expect(plan.associationRemainderReason).toBe("confirmed_unearned");
  expect(plan.expectedTahawyRewardCount).toBe(0);
});

test("creates TAHAWY rewards for every eligible merchant when the minor-unit share rounds to zero", () => {
  const { prepared, plan } = buildPlan({
    associationPoolMinor: 1,
    associationPoolTahawy: 200n,
    eligibleMerchantIds: ["merchant-a", "merchant-b"],
    rewards: [
      { merchantId: "merchant-a", amountMinor: 0 },
      { merchantId: "merchant-b", amountMinor: 0 },
    ],
  });
  expect(prepared.filter((statement) => statement.sql.includes("INSERT INTO association_pool_rewards"))).toHaveLength(0);
  expect(prepared.filter((statement) => statement.sql.includes("INSERT INTO association_reward_tahawy"))).toHaveLength(2);
  expect(plan.expectedTahawyRewardCount).toBe(2);
});

test("records the full pool as fractional remainder when the per-merchant TAHAWY base is zero", () => {
  const { plan, prepared } = buildPlan({
    associationPoolMinor: 2,
    associationPoolTahawy: 1n,
    eligibleMerchantIds: ["merchant-a", "merchant-b"],
    rewards: [
      { merchantId: "merchant-a", amountMinor: 1 },
      { merchantId: "merchant-b", amountMinor: 1 },
    ],
  });
  const surplus = prepared.find((statement) => statement.sql.includes("INSERT INTO budget_surplus_tahawy_entries"));
  expect(surplus?.values).toContain("1");
  expect(surplus?.values).toContain("fractional_settlement_remainder");
  expect(surplus?.values).toContain("budget-surplus-tahawy:allocation-association-plan:association-floor-remainder");
  expect(plan.associationBaseTahawy).toBe(0n);
  expect(plan.associationRemainderTahawy).toBe(1n);
  expect(plan.associationRemainderReason).toBe("fractional_settlement_remainder");
  expect(plan.expectedTahawyRewardCount).toBe(0);
});

test("records only the exact floor-division remainder when each eligible merchant receives a TAHAWY reward", () => {
  const { plan, prepared } = buildPlan({
    associationPoolMinor: 2,
    associationPoolTahawy: 11n,
    eligibleMerchantIds: ["merchant-a", "merchant-b"],
    rewards: [
      { merchantId: "merchant-a", amountMinor: 1 },
      { merchantId: "merchant-b", amountMinor: 1 },
    ],
  });
  const surplus = prepared.find((statement) => statement.sql.includes("INSERT INTO budget_surplus_tahawy_entries"));
  expect(surplus?.values).toContain("1");
  expect(surplus?.values).toContain("fractional_settlement_remainder");
  expect(plan.associationBaseTahawy).toBe(5n);
  expect(plan.associationRemainderTahawy).toBe(1n);
  expect(plan.expectedTahawyRewardCount).toBe(2);
});


test("records an explicit TAHAWY identity review hold when the minor pool is zero", () => {
  const { plan, prepared } = buildPlan({
    associationPoolMinor: 0,
    associationPoolTahawy: 250000n,
    eligibleMerchantIds: [],
    identityNeedsReview: true,
  });
  const reviewHold = prepared.find((statement) => statement.sql.includes("INSERT INTO association_tahawy_review_holds"));
  expect(reviewHold?.values).toContain("unverified");
  expect(reviewHold?.values).toContain("allocation-association-plan");
  expect(prepared.some((statement) => statement.sql.includes("INSERT INTO commission_reserves"))).toBe(false);
  expect(prepared.some((statement) => statement.sql.includes("INSERT INTO budget_surplus_tahawy_entries"))).toBe(false);
  expect(prepared.some((statement) => statement.sql.includes("INSERT INTO association_tahawy_review_holds"))).toBe(true);
  expect(prepared.some((statement) => statement.sql.includes("INSERT INTO commission_reserves"))).toBe(false);
  expect(plan.associationRemainderTahawy).toBe(0n);
  expect(plan.expectedAssociationReviewHoldCount).toBe(1);
  for (const statement of prepared) {
    expect((statement.sql.match(/\?/g) ?? []).length).toBe(statement.values.length);
  }
  expect(prepared.some((statement) => statement.sql.includes("INSERT INTO association_tahawy_review_holds"))).toBe(true);
});

test("keeps the TAHAWY pool out of confirmed-unearned surplus while canonical identity needs review", () => {
  const { plan, prepared } = buildPlan({
    associationPoolMinor: 25,
    associationPoolTahawy: 2500n,
    eligibleMerchantIds: [],
    identityNeedsReview: true,
  });
  expect(prepared.some((statement) => statement.sql.includes("INSERT INTO budget_surplus_tahawy_entries"))).toBe(false);
  expect(plan.associationRemainderTahawy).toBe(0n);
  expect(plan.associationRemainderReason).toBeNull();
  expect(plan.expectedTahawyRewardCount).toBe(0);
  expect(plan.expectedAssociationReviewHoldCount).toBe(1);
});


test("fails closed when an eligible merchant lacks an exact-product listing mapping", () => {
  expect(() => buildPlan({
    associationPoolMinor: 2,
    associationPoolTahawy: 11n,
    eligibleMerchantIds: ["merchant-a", "merchant-b"],
    missingProductMerchantIds: ["merchant-b"],
  })).toThrow("Association eligible merchants require an exact-product listing mapping");
});
