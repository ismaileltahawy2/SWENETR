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
  const routeEpisodeGuard = readFileSync(new URL("../migrations/0391_bind_horizontal_eligibility_to_route_episode.sql", import.meta.url), "utf8");
  expect(routeEpisodeGuard).toContain("route_episode.id=route.stockout_episode_id");
  expect(routeEpisodeGuard).toContain("CASE WHEN route_episode.status='open' THEN route_episode.id ELSE NULL END");
});
