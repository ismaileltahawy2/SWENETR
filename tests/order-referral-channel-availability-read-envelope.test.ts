import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { digestHex } from "../src/lib/server/request-security.server";
import { REFERRAL_DISTRIBUTION_POLICY_V1, REFERRAL_DISTRIBUTION_POLICY_V2 } from "../src/lib/commerce/referral-channel-allocation";
import {
  HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
  LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
} from "../src/lib/commerce/horizontal-referral-eligibility";
import { loadOrderReferralChannelAvailability } from "../src/lib/commerce/order-referral-channel-availability-loader";
import { loadReferralV3HorizontalMerchantPreflight } from "../src/lib/commerce/referral-v3-horizontal-merchant-preflight";
import { resolveHorizontalReferralEligibilityEvidence } from "../src/lib/commerce/horizontal-referral-eligibility-evidence";
import { buildStockoutRouteJourneySnapshot } from "../src/lib/commerce/stockout-route-journey-snapshot";

const verifiedAbsentRouteRow = {
  orderId: "verified-absent-route-order",
  orderStatus: "accepted",
  orderMerchantId: "merchant-executor",
  orderProductId: "product-1",
  orderCanonicalProductId: null,
  routeIntentCount: 0,
  journeyCount: 0,
  fulfilledEvidenceCount: 0,
  resolvedEventCount: 0,
  orderPendingEventCount: 0,
  journeyEventCount: 0,
  resolvedEventId: null,
  orderPendingEventId: null,
  orderPendingEventJourneyId: null,
  journeyId: null,
  sessionOrderId: null,
  sessionStatus: null,
  resolutionPolicyVersion: null,
  startingRouteId: null,
  terminalHopId: null,
  pathSnapshotJson: null,
  pathSnapshotSha256: null,
  intentId: null,
  intentOrderId: null,
  intentRouteId: null,
  intentJourneyId: null,
  intentTerminalHopId: null,
  intentSnapshotSha256: null,
  hopId: null,
  hopIndex: null,
  routeId: null,
  persistedRouteId: null,
  stockoutEpisodeId: null,
  predecessorHopId: null,
  originalProductId: null,
  originalMerchantId: null,
  originalMerchantRole: null,
  receivingProductId: null,
  receivingMerchantId: null,
  receivingMerchantRole: null,
  canonicalProductId: null,
  manufacturingYear: null,
  routeStatus: null,
};

function verifiedAbsentRouteDb(row: Record<string, unknown>) {
  return {
    prepare() {
      return {
        bind() {
          return {
            all: async () => ({ success: true, results: [row] }),
          };
        },
      };
    },
  };
}

test("verified-absent route preflight explicitly returns null intent bindings", async () => {
  const result = await loadReferralV3HorizontalMerchantPreflight(
    verifiedAbsentRouteDb(verifiedAbsentRouteRow) as never,
    "verified-absent-route-order",
    "merchant-executor",
  );
  expect(result.evidence.state).toBe("verified_absent");
  expect(result.intentId).toBeNull();
  expect(result.intentRouteId).toBeNull();
  expect(result.intentTerminalHopId).toBeNull();
  expect(result.terminalHopId).toBeNull();
});

test("verified-absent route preflight rejects every residual session, intent, event, or hop binding", async () => {
  const fields = [
    "sessionOrderId", "sessionStatus", "resolutionPolicyVersion", "startingRouteId",
    "terminalHopId", "pathSnapshotJson", "pathSnapshotSha256",
    "intentId", "intentOrderId", "intentRouteId", "intentJourneyId",
    "intentTerminalHopId", "intentSnapshotSha256",
    "resolvedEventId", "orderPendingEventId", "orderPendingEventJourneyId",
    "hopId", "hopIndex", "routeId", "persistedRouteId", "stockoutEpisodeId",
    "predecessorHopId", "originalProductId", "originalMerchantId", "originalMerchantRole",
    "receivingProductId", "receivingMerchantId", "receivingMerchantRole",
    "canonicalProductId", "manufacturingYear", "routeStatus",
  ];
  for (const field of fields) {
    const result = await loadReferralV3HorizontalMerchantPreflight(
      verifiedAbsentRouteDb({ ...verifiedAbsentRouteRow, [field]: "unexpected-material" }) as never,
      "verified-absent-route-order",
      "merchant-executor",
    );
    expect(result.evidence.state).toBe("unverified");
  }
});

test("verified-absent route preflight rejects missing or malformed order product identity", async () => {
  for (const orderProductId of [null, "", " product-1"]) {
    const result = await loadReferralV3HorizontalMerchantPreflight(
      verifiedAbsentRouteDb({ ...verifiedAbsentRouteRow, orderProductId }) as never,
      "verified-absent-route-order",
      "merchant-executor",
    );
    expect(result.evidence.state).toBe("unverified");
  }
});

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

test("vertical ancestry failure does not downgrade independently verified horizontal absence", async () => {
  const db = {
    prepare() {
      return {
        bind() {
          return {
            all: async () => ({ success: true, results: [] }),
            first: async () => ({ session_count: 0, evidence_count: 0 }),
          };
        },
      };
    },
  };
  const orderId = "independent-channel-order";
  const merchantPath = {
    evidence: {
      state: "unverified", orderId, subjectId: "merchant-executor",
      source: "referral_tree_edges.role_bound.merchant.accepted_preflight",
      evidenceIds: ["merchant-read-unverified"], beneficiaryIds: [],
      snapshotDigest: null, authoritativeComplete: false,
    },
    beneficiaryIdsRootToLeaf: [], edgeIdsRootToLeaf: [], ruleVersions: [],
  };
  const customerPath = {
    evidence: {
      state: "verified_absent", orderId, subjectId: "customer-1",
      source: "referral_tree_edges.role_bound.customer.accepted_preflight",
      evidenceIds: ["customer-absence"], beneficiaryIds: [],
      snapshotDigest: "a".repeat(64), authoritativeComplete: true,
    },
    beneficiaryIdsRootToLeaf: [], edgeIdsRootToLeaf: [], ruleVersions: [],
  };
  const result = await loadOrderReferralChannelAvailability(
    db as never,
    {
      id: orderId, product_id: "product-1", canonical_product_id: null,
      customer_user_id: "customer-1", referral_distribution_policy_version: REFERRAL_DISTRIBUTION_POLICY_V2,
    },
    "merchant-executor",
    "order_pending",
    undefined,
    { merchant: merchantPath, customer: customerPath } as never,
  );
  expect(result.routeValid).toBe(true);
  expect(result.evidenceVerified).toBe(false);
  expect(result.horizontalReferralEvidenceVerified).toBe(true);
  expect(result.horizontalReferralEligibilitySnapshotSha256).toMatch(/^[0-9a-f]{64}$/);
  expect(result.horizontalReferralEligibilityDecisions).toEqual([]);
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

test("legacy fulfillment keeps an unbound historical route on route-presence semantics", async () => {
  const hop = {
    hopIndex: 1,
    routeId: "legacy-route",
    originalProductId: "product-origin",
    originalMerchantId: "merchant-referrer",
    receivingProductId: "product-executor",
    receivingMerchantId: "merchant-executor",
    canonicalProductId: "canonical-a",
    manufacturingYear: "2025",
    routeStatus: "restock_notified" as const,
  };
  const pathSnapshotJson = buildStockoutRouteJourneySnapshot("route-policy-v1", [hop]);
  const pathSnapshotSha256 = await digestHex(pathSnapshotJson);
  const intent = {
    intent_id: "intent-legacy",
    intent_route_id: "legacy-route",
    order_id: "order-legacy",
    journey_id: "journey-legacy",
    intent_terminal_hop_id: "hop-legacy",
    intent_snapshot_sha256: pathSnapshotSha256,
    intent_canonical_product_id: "canonical-a",
    intent_receiving_product_id: "product-executor",
    intent_receiving_merchant_id: "merchant-executor",
    session_status: "fulfilled",
    session_id: "journey-legacy",
    starting_route_id: "legacy-route",
    resolution_policy_version: "route-policy-v1",
    session_order_id: "order-legacy",
    session_terminal_hop_id: "hop-legacy",
    path_snapshot_json: pathSnapshotJson,
    path_snapshot_sha256: pathSnapshotSha256,
    fulfilled_event_count: 1,
    evidence_route_id: "legacy-route",
    evidence_route_intent_id: "intent-legacy",
    evidence_allocation_id: "allocation-legacy",
    evidence_journey_id: "journey-legacy",
    evidence_terminal_hop_id: "hop-legacy",
    evidence_snapshot_sha256: pathSnapshotSha256,
  };
  const legacyHop = {
    id: "hop-legacy",
    journey_id: "journey-legacy",
    hop_index: 1,
    route_id: "legacy-route",
    predecessor_hop_id: null,
    original_product_id: "product-origin",
    original_merchant_id: "merchant-referrer",
    receiving_product_id: "product-executor",
    receiving_merchant_id: "merchant-executor",
    canonical_product_id: "canonical-a",
    manufacturing_year: "2025",
    route_status_snapshot: "restock_notified" as const,
    route_stockout_episode_id: null,
  };
  const db = {
    prepare(sql: string) {
      return {
        bind(..._values: unknown[]) {
          return {
            async all<T>() {
              if (sql.includes("FROM stockout_route_order_intents i")) {
                return { success: true, results: [intent] as T[] };
              }
              if (sql.includes("FROM stockout_route_chain_hops hop")) {
                return { success: true, results: [legacyHop] as T[] };
              }
              return { success: true, results: [] as T[] };
            },
            async first<T>() {
              if (sql.includes("FROM stockout_route_chain_sessions") && sql.includes("session_count")) {
                return { session_count: 1, evidence_count: 1 } as T;
              }
              if (sql.includes("SELECT horizontal_referral_rule_version")) {
                return {
                  horizontal_referral_rule_version: LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
                  horizontal_referral_eligibility_snapshot: null,
                  horizontal_referral_eligibility_snapshot_sha256: null,
                } as T;
              }
              if (sql.includes("SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions")) {
                return { count: 0 } as T;
              }
              return null;
            },
          };
        },
      };
    },
  };

  const result = await loadOrderReferralChannelAvailability(
    db as never,
    {
      id: "order-legacy",
      product_id: "product-executor",
      canonical_product_id: "canonical-a",
      customer_user_id: null,
      referral_distribution_policy_version: REFERRAL_DISTRIBUTION_POLICY_V1,
    },
    "merchant-executor",
    "fulfilled",
    "allocation-legacy",
  );

  expect(result.routeValid).toBe(true);
  // Legacy route-presence remains available, but a missing buyer principal is
  // not complete order-wide evidence and must not be promoted to verified.
  expect(result.evidenceVerified).toBe(false);
  expect(result.horizontalReferralEvidenceVerified).toBe(true);
  expect(result.transactionAvailable).toBe(true);
  expect(result.horizontalReferralRuleVersion).toBe(LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION);
  expect(result.horizontalReferralEligibilityDecisions).toEqual([]);
});

test("the route availability and horizontal eligibility loaders explicitly require successful D1 result envelopes", () => {
  const routeLoader = readFileSync(new URL("../src/lib/commerce/order-referral-channel-availability-loader.ts", import.meta.url), "utf8");
  const eligibilityLoader = readFileSync(new URL("../src/lib/commerce/horizontal-referral-eligibility-evidence.ts", import.meta.url), "utf8");
  const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
  const preflight = readFileSync(new URL("../src/lib/commerce/referral-v3-horizontal-merchant-preflight.ts", import.meta.url), "utf8");
  const v4Evidence = readFileSync(new URL("../src/lib/commerce/commission-pending-referral-v4-fulfillment-evidence.ts", import.meta.url), "utf8");

  expect(routeLoader).toContain("intentResult.success !== true || !Array.isArray(intentResult.results)");
  expect(routeLoader).toContain("hopResult.success !== true || !Array.isArray(hopResult.results)");
  expect(eligibilityLoader).toContain("rows.success !== true || !Array.isArray(rows.results)");
  expect(routeLoader).toContain("route.stockout_episode_id AS route_stockout_episode_id");
  expect(preflight).toContain("route.stockout_episode_id AS stockoutEpisodeId");
  expect(preflight).toContain("route.id AS persistedRouteId");
  expect(preflight).toContain("intentRouteId: first.intentRouteId");
  expect(preflight).toContain("intentTerminalHopId: first.intentTerminalHopId");
  expect(preflight).toContain("resolvedEventCount: 0");
  expect(preflight).toContain("orderPendingEventCount: 0");
  expect(preflight).toContain("journeyEventCount: 0");
  expect(v4Evidence).toContain("orderProductId: input.orderProductId");
  expect(v4Evidence).toContain("resolvedEventCount: 0");
  expect(preflight).toContain("row.persistedRouteId !== row.routeId");
  expect(v4Evidence).toContain("decision.stockoutEpisodeId !== route.hops[index]?.stockoutEpisodeId");
  expect(v4Evidence).toContain("decision.canonicalProductId !== input.canonicalProductId");
  expect(v4Evidence).toContain("lastHop.receivingProductId !== input.orderProductId");
  expect(v4Evidence).toContain("lastHop.routeId !== route.intentRouteId");
  expect(v4Evidence).toContain("lastHop.hopId !== route.intentTerminalHopId");
  expect(routeLoader).toContain("horizontalReferralEvidenceVerified:horizontal.evidenceVerified");
  expect(routeLoader).toContain("horizontalReferralEvidenceVerified:noOrphans && horizontal.evidenceVerified");
  expect(fulfillment).toContain('const horizontalState = !channelAvailability.horizontalReferralEvidenceVerified');
  expect(fulfillment).not.toContain('const horizontalState = !channelAvailability.evidenceVerified');
  expect(routeLoader).not.toContain("route.stockout_episode_id IS NOT NULL");
  expect(routeLoader).toContain("route_stockout_episode_id:string|null");
  expect(eligibilityLoader).toContain("stockoutEpisodeId: string | null");
  expect(eligibilityLoader).toContain('typeof routeHop.stockoutEpisodeId!=="string"');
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
