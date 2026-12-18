import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { digestHex } from "../src/lib/server/request-security.server";
import { REFERRAL_DISTRIBUTION_POLICY_V1 } from "../src/lib/commerce/referral-channel-allocation";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION } from "../src/lib/commerce/horizontal-referral-eligibility";
import { loadOrderReferralChannelAvailability } from "../src/lib/commerce/order-referral-channel-availability-loader";
import { resolveHorizontalReferralEligibilityEvidence } from "../src/lib/commerce/horizontal-referral-eligibility-evidence";

test("route availability does not interpret a failed intent read as a confirmed route-free order", async () => {
  const db = {
    prepare() {
      return {
        bind() {
          return {
            all: async () => ({ success: false, results: [] }),
            first: async () => ({ session_count: 0, evidence_count: 0 }),
          };
        },
      };
    },
  };

  const result = await loadOrderReferralChannelAvailability(
    db as never,
    {
      id: "order-read-failure",
      product_id: "product-read-failure",
      canonical_product_id: null,
      customer_user_id: null,
      referral_distribution_policy_version: REFERRAL_DISTRIBUTION_POLICY_V1,
    },
    "merchant-executor",
    "order_pending",
  );

  expect(result.routeValid).toBe(false);
  expect(result.evidenceVerified).toBe(false);
  expect(result.transactionAvailable).toBe(false);
});

test("fulfilled horizontal eligibility does not accept an unconfirmed empty ledger read", async () => {
  const snapshot = JSON.stringify({
    policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    canonicalProductId: null,
    executingMerchantId: "merchant-executor",
    decisions: [],
  });
  const snapshotSha256 = await digestHex(snapshot);
  const db = {
    prepare() {
      return {
        bind() {
          return {
            first: async () => ({
              horizontal_referral_rule_version: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
              horizontal_referral_eligibility_snapshot: snapshot,
              horizontal_referral_eligibility_snapshot_sha256: snapshotSha256,
            }),
            all: async () => ({ success: false, results: [] }),
          };
        },
      };
    },
  };

  const result = await resolveHorizontalReferralEligibilityEvidence({
    db: db as never,
    order: { id: "order-ledger-read-failure", canonical_product_id: null },
    executingMerchantId: "merchant-executor",
    expectedJourneyStatus: "fulfilled",
    allocationId: "allocation-read-failure",
    journeyHops: [],
    referrers: [],
  });

  expect(result.evidenceVerified).toBe(false);
  expect(result.transactionAvailable).toBe(false);
  expect(result.horizontalReferralEligibilityDecisions).toEqual([]);
});


test("horizontal eligibility retains the closed episode captured by an older route", async () => {
  const statements: Array<{sql:string;values:unknown[]}> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          statements.push({sql,values});
          return {
            first: async () => {
              if (sql.includes("verification_status")) return { verification_status: "verified" };
              if (sql.includes("route_episode.id AS route_episode_id")) {
                return {
                  prior_fulfilled_sales: 3,
                  stock_at_decision: 4,
                  route_episode_id: "episode-from-route",
                  stockout_episode_id: "episode-from-route",
                };
              }
              if (sql.includes("horizontal_referral_eligibility_decisions")) return {count:2};
              throw new Error("unexpected eligibility evidence read");
            },
            all: async () => ({ success: true, results: [] }),
          };
        },
      };
    },
  };
  const result = await resolveHorizontalReferralEligibilityEvidence({
    db: db as never,
    order: { id: "old-route-order", canonical_product_id: "canonical-product" },
    executingMerchantId: "merchant-executor",
    expectedJourneyStatus: "order_pending",
    journeyHops: [{
      id: "old-route-hop",
      hopIndex: 1,
      originalProductId: "old-origin",
      originalMerchantId: "merchant-referrer",
      receivingProductId: "next-listing",
      receivingMerchantId: "merchant-executor",
      canonicalProductId: "canonical-product",
      manufacturingYear: "2025",
      routeStatus: "restock_notified",
      stockoutEpisodeId: "episode-from-route",
    }],
    referrers: [{
      merchantId: "merchant-referrer",
      hopIndex: 1,
    }],
  });
  expect(result.evidenceVerified).toBe(true);
  expect(result.horizontalReferralEligibilityDecisions[0]).toMatchObject({
    stockoutEpisodeId: "episode-from-route",
    entitlementCountBefore: 2,
    entitlementSequence: 3,
    eligible: true,
    reason: "eligible_in_stock",
  });
  const cursorRead = statements.find((item) => item.sql.includes("horizontal_referral_eligibility_decisions"));
  expect(cursorRead?.values).toEqual(["episode-from-route","episode-from-route"]);
  const routeEpisodeRead = statements.find((item) => item.sql.includes("route_episode.id AS route_episode_id"));
  expect(routeEpisodeRead?.sql).not.toContain("status='open'");
});

test("current horizontal eligibility refuses an unbound legacy route decision instead of inventing an episode", async () => {
  const decision = {
    policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    merchantId: "merchant-referrer",
    hopIndex: 1,
    routeHopId: "legacy-route-hop",
    canonicalProductId: "canonical-product",
    priorFulfilledSales: 3,
    stockAtDecision: 4,
    stockoutEpisodeId: null,
    entitlementCountBefore: 0,
    entitlementSequence: null,
    eligible: true,
    reason: "eligible_in_stock",
  };
  const snapshot = JSON.stringify({
    policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    canonicalProductId: "canonical-product",
    executingMerchantId: "merchant-executor",
    decisions: [decision],
  });
  const snapshotSha256 = await digestHex(snapshot);
  const db = {
    prepare() {
      return {
        bind() {
          return {
            first: async () => ({
              horizontal_referral_rule_version: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
              horizontal_referral_eligibility_snapshot: snapshot,
              horizontal_referral_eligibility_snapshot_sha256: snapshotSha256,
            }),
            all: async () => ({
              success: true,
              results: [{
                id: "legacy-decision",
                order_id: "legacy-order",
                allocation_id: "legacy-allocation",
                merchant_id: "merchant-referrer",
                canonical_product_id: "canonical-product",
                route_hop_id: "legacy-route-hop",
                policy_version: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
                prior_fulfilled_sales: 3,
                stock_at_decision: 4,
                stockout_episode_id: null,
                route_stockout_episode_id: null,
                entitlement_count_before: 0,
                entitlement_sequence: null,
                eligible: 1,
                reason: "eligible_in_stock",
                snapshot_json: JSON.stringify(decision),
                idempotency_key: "horizontal-referral-eligibility:legacy-order:merchant-referrer",
                hop_index: 1,
              }],
            }),
          };
        },
      };
    },
  };
  const result = await resolveHorizontalReferralEligibilityEvidence({
    db: db as never,
    order: { id: "legacy-order", canonical_product_id: "canonical-product" },
    executingMerchantId: "merchant-executor",
    expectedJourneyStatus: "fulfilled",
    allocationId: "legacy-allocation",
    journeyHops: [{
      id: "legacy-route-hop",
      hopIndex: 1,
      originalProductId: "legacy-origin",
      originalMerchantId: "merchant-referrer",
      receivingProductId: "executor-product",
      receivingMerchantId: "merchant-executor",
      canonicalProductId: "canonical-product",
      manufacturingYear: "2025",
      routeStatus: "restock_notified",
      stockoutEpisodeId: "unrelated-open-episode",
    }],
    referrers: [{ merchantId: "merchant-referrer", hopIndex: 1 }],
  });
  expect(result.evidenceVerified).toBe(false);
  expect(result.transactionAvailable).toBe(false);
  expect(result.horizontalReferralEligibilityDecisions).toEqual([]);
});

test("the route availability and horizontal eligibility loaders explicitly require successful D1 result envelopes", () => {
  const routeLoader = readFileSync(new URL("../src/lib/commerce/order-referral-channel-availability-loader.ts", import.meta.url), "utf8");
  const eligibilityLoader = readFileSync(new URL("../src/lib/commerce/horizontal-referral-eligibility-evidence.ts", import.meta.url), "utf8");

  expect(routeLoader).toContain("intentResult.success !== true || !Array.isArray(intentResult.results)");
  expect(routeLoader).toContain("hopResult.success !== true || !Array.isArray(hopResult.results)");
  expect(eligibilityLoader).toContain("rows.success !== true || !Array.isArray(rows.results)");
  expect(routeLoader).toContain("route.stockout_episode_id AS route_stockout_episode_id");
  expect(routeLoader).toContain("route.stockout_episode_id IS NOT NULL");
  expect(eligibilityLoader).toContain("routeHop.stockoutEpisodeId");
  expect(eligibilityLoader).toContain("route_episode.id=? AND route_episode.merchant_id=?");
  expect(eligibilityLoader).toContain("JOIN stockout_referral_routes route ON route.id=hop.route_id");
  expect(eligibilityLoader).toContain("row.stockout_episode_id!==row.route_stockout_episode_id");
  expect(eligibilityLoader).toContain("row.stockout_episode_id===null || row.route_stockout_episode_id===null");
  expect(eligibilityLoader).toContain("route.stockout_episode_id AS route_stockout_episode_id");
  expect(eligibilityLoader).toContain("row.stockout_episode_id!==row.route_stockout_episode_id");
  const routeEpisodeGuard = readFileSync(new URL("../migrations/0391_bind_horizontal_eligibility_to_route_episode.sql", import.meta.url), "utf8");
  expect(routeEpisodeGuard).toContain("route_episode.id=route.stockout_episode_id");
  expect(routeEpisodeGuard).toContain("NEW.stockout_episode_id IS (");
  expect(routeEpisodeGuard).not.toContain("CASE WHEN route_episode.status='open' THEN route_episode.id ELSE NULL END");
  expect(routeEpisodeGuard).not.toContain("route_episode.status='open'");
});
