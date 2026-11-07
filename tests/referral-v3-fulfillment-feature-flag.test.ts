import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { buildReferralV3FulfillmentBatchPlan, isReferralV3FulfillmentEnabled } from "../src/lib/commerce/referral-v3-fulfillment-batch-plan";
import { resolveReferralChannelMinorShares, resolveReferralChannelTahawyShares, resolveReferralMechanismPoolsV3Minor, resolveReferralMechanismPoolsV3Tahawy } from "../src/lib/commerce/referral-channel-allocation";
import { resolveReferralV3ReplaySourcePools } from "../src/lib/commerce/referral-v3-replay-allocation";

test("tracked non-test Wrangler configs do not opt into V3; only the isolated RPC config does", () => {
  const nonOptInConfigs = [
    "../wrangler.jsonc",
    "../wrangler.cloudflare.jsonc",
    "../wrangler.d1-test.jsonc",
    "../wrangler.http-rpc-test.jsonc",
  ];
  for (const relativePath of nonOptInConfigs) {
    const source = readFileSync(new URL(relativePath, import.meta.url), "utf8");
    expect(source).not.toContain("SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED");
  }

  const isolatedV3Config = readFileSync(
    new URL("../wrangler.http-rpc-v3-test.jsonc", import.meta.url),
    "utf8",
  );
  expect(isolatedV3Config).toContain('"name": "swenetr-http-rpc-v3-test"');
  expect(isolatedV3Config).toContain('"database_id": "00000000-0000-0000-0000-000000000001"');
  expect(isolatedV3Config).toContain('"SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED": "true"');
});

test("V3 fulfillment replay validates and preserves the original vertical and horizontal source pools", () => {
  const enrollment = {
    policy_version: "referral-channel-v3-sole-available-mechanism-transfer",
    currency: "EGP",
    vertical_source_pool_minor: 20,
    horizontal_source_pool_minor: 20,
    vertical_source_pool_tahawy: "20000000",
    horizontal_source_pool_tahawy: "20000000",
    tree_weighting_rule_version: "registration-tree-v2-parent-double-child",
    horizontal_referral_rule_version: "horizontal-referral-eligibility-v1",
    horizontal_eligibility_snapshot_sha256: "a".repeat(64),
  };
  const expected = {
    currency: "EGP",
    treeWeightingRuleVersion: "registration-tree-v2-parent-double-child",
    verticalSourcePoolMinor: 20,
    horizontalSourcePoolMinor: 20,
    verticalSourcePoolTahawy: "20000000",
    horizontalSourcePoolTahawy: "20000000",
    horizontalReferralRuleVersion: "horizontal-referral-eligibility-v1",
    horizontalEligibilitySnapshotSha256: "a".repeat(64),
  };
  const legacyV2Replay = resolveReferralChannelMinorShares(20, 20, {
    treeAvailable: false, transactionAvailable: true, evidenceVerified: true,
  });
  expect(legacyV2Replay).toEqual({ referralTreeShareMinor: 0, transactionReferralShareMinor: 40 });
  // V3 must retain the original 20/20 source pools; the later transfer belongs
  // in the V3 settlement ledger, not in the fulfillment replay calculation.
  expect(resolveReferralV3ReplaySourcePools(enrollment, expected)).toEqual({
    referralTreeShareMinor: 20,
    transactionReferralShareMinor: 20,
    referralTreeShareTahawy: "20000000",
    transactionReferralShareTahawy: "20000000",
  });
  expect(resolveReferralV3ReplaySourcePools({
    ...enrollment, vertical_source_pool_minor: 0, horizontal_source_pool_minor: 40,
  }, expected)).toBeNull();
  expect(resolveReferralV3ReplaySourcePools({
    ...enrollment, horizontal_eligibility_snapshot_sha256: "b".repeat(64),
  }, expected)).toBeNull();
  expect(resolveReferralV3ReplaySourcePools({
    ...enrollment, vertical_source_pool_tahawy: "020000000",
  }, expected)).toBeNull();
});

test("V3 fulfillment stays disabled unless the protected binding is exactly true", () => {
  expect(isReferralV3FulfillmentEnabled(undefined)).toBe(false);
  expect(isReferralV3FulfillmentEnabled(null)).toBe(false);
  expect(isReferralV3FulfillmentEnabled(false)).toBe(false);
  expect(isReferralV3FulfillmentEnabled(true)).toBe(false);
  expect(isReferralV3FulfillmentEnabled("")).toBe(false);
  expect(isReferralV3FulfillmentEnabled("TRUE")).toBe(false);
  expect(isReferralV3FulfillmentEnabled("1")).toBe(false);
  expect(isReferralV3FulfillmentEnabled("yes")).toBe(false);
  expect(isReferralV3FulfillmentEnabled("true")).toBe(true);
});

test("V3 fulfillment batch planner fails closed when any authoritative preflight cannot be read", async () => {
  const db = {
    prepare() {
      return {
        bind() { return this; },
        async all() { throw new Error("simulated unavailable D1 evidence source"); },
      };
    },
  };
  const result = await buildReferralV3FulfillmentBatchPlan(db as never, {
    orderId: "order-a",
    merchantId: "merchant-a",
    customerId: "customer-a",
    productId: "product-a",
    canonicalProductId: null,
    allocationId: "allocation-a",
    currency: "EGP",
    treeWeightingRuleVersion: "registration-tree-v2-parent-double-child",
    verticalSourcePoolMinor: 100,
    horizontalSourcePoolMinor: 50,
    verticalSourcePoolTahawy: "1000",
    horizontalSourcePoolTahawy: "500",
    horizontalReferralRuleVersion: "horizontal-referral-eligibility-v1",
    horizontalEligibilitySnapshotJson: JSON.stringify({
      policyVersion: "horizontal-referral-eligibility-v1",
      canonicalProductId: null,
      executingMerchantId: "merchant-a",
      decisions: [],
    }),
    horizontalEligibilitySnapshotSha256: "a".repeat(64),
    eligibilityDecisions: [],
    allocationInsert: {
      sql: "INSERT INTO allocations VALUES (?,?)",
      values: ["allocation-a", "order-a"],
      expected: { id: "allocation-a", order_id: "order-a" },
    },
    preTransitionStatements: [],
    fulfillmentTransition: { bind() { return this; } },
    postTransitionStatements: [],
    fulfilledEventId: "fulfilled-event-a",
    fulfilledEvidenceId: "fulfilled-evidence-a",
    actorId: "merchant-a",
  });
  expect(result).toBeNull();
});

test("V3 settlement resolver keeps the merchant vertical subpath funded when the customer path is absent", () => {
  const evidence = {
    verticalMerchant: "verified_present" as const,
    verticalCustomer: "verified_absent" as const,
    horizontalMerchant: "verified_present" as const,
  };
  const v2Minor = resolveReferralChannelMinorShares(20, 20, {
    treeAvailable: false, transactionAvailable: true, evidenceVerified: true,
  });
  expect(v2Minor).toEqual({ referralTreeShareMinor: 0, transactionReferralShareMinor: 40 });

  const v3Minor = resolveReferralMechanismPoolsV3Minor(20, 20, evidence);
  expect(v3Minor.verticalPoolMinor).toBe(20);
  expect(v3Minor.horizontalPoolMinor).toBe(20);
  expect(v3Minor.transfer).toBeNull();

  const v2Tahawy = resolveReferralChannelTahawyShares(20n, 20n, {
    treeAvailable: false, transactionAvailable: true, evidenceVerified: true,
  });
  expect(v2Tahawy).toEqual({ referralTreeShareTahawy: 0n, transactionReferralShareTahawy: 40n });

  const v3Tahawy = resolveReferralMechanismPoolsV3Tahawy(20n, 20n, evidence);
  expect(v3Tahawy.verticalPoolTahawy).toBe(20n);
  expect(v3Tahawy.horizontalPoolTahawy).toBe(20n);
  expect(v3Tahawy.transfer).toBeNull();
});
