import { expect, test } from "bun:test";
import { resolveHorizontalReferralEligibilityEvidence } from "../src/lib/commerce/horizontal-referral-eligibility-evidence";
import { deriveHorizontalRouteReferrers } from "../src/lib/commerce/stockout-route-referral-attribution";
import {
  evaluateHorizontalReferralEligibility,
  hasEligibleHorizontalReferralChannel,
  HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
  LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
  MAX_POST_STOCKOUT_HORIZONTAL_ENTITLEMENTS,
  REQUIRED_PRIOR_FULFILLED_SALES_FOR_HORIZONTAL_REFERRAL,
  resolveEligibleHorizontalRouteReferrers,
} from "../src/lib/commerce/horizontal-referral-eligibility";

const eligibleHorizontalInput = {
  stock: 0,
  confirmedFulfilledSalesForExactProduct: 3,
  stockoutEpisodeBound: true,
  postStockoutEntitlementsInRouteEpisode: 0,
  productIdentityVerified: true,
  exactCanonicalProductMatch: true,
};

test("horizontal referral policy uses a versioned independent three-sale qualification threshold", () => {
  expect(HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION).toBe("horizontal-referral-eligibility-v1");
  expect(REQUIRED_PRIOR_FULFILLED_SALES_FOR_HORIZONTAL_REFERRAL).toBe(3);
  expect(MAX_POST_STOCKOUT_HORIZONTAL_ENTITLEMENTS).toBe(3);
  for (const sales of [0, 1, 2]) {
    expect(evaluateHorizontalReferralEligibility({
      ...eligibleHorizontalInput,
      confirmedFulfilledSalesForExactProduct: sales,
    })).toEqual({ eligible: false, reason: "insufficient_sales" });
  }
  expect(evaluateHorizontalReferralEligibility(eligibleHorizontalInput)).toEqual({
    eligible: true,
    reason: "eligible_within_post_stockout_allowance",
  });
});

test("an in-stock merchant remains eligible after the three-sale threshold", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 7,
    stockoutEpisodeBound: false,
    postStockoutEntitlementsInRouteEpisode: 0,
  })).toEqual({ eligible: true, reason: "eligible_in_stock" });
});

test("a stockout merchant receives only three post-stockout horizontal entitlements", () => {
  for (const count of [0, 1, 2]) {
    expect(evaluateHorizontalReferralEligibility({
      ...eligibleHorizontalInput,
      postStockoutEntitlementsInRouteEpisode: count,
    }).eligible).toBe(true);
  }
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    postStockoutEntitlementsInRouteEpisode: 3,
  })).toEqual({ eligible: false, reason: "post_stockout_allowance_exhausted" });
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    postStockoutEntitlementsInRouteEpisode: 4,
  }).eligible).toBe(false);
});

test("verified restock opens a new bound episode with a fresh horizontal entitlement cursor", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 1,
    stockoutEpisodeBound: true,
    postStockoutEntitlementsInRouteEpisode: 0,
  })).toEqual({ eligible: true, reason: "eligible_in_stock" });
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    postStockoutEntitlementsInRouteEpisode: 0,
  })).toEqual({ eligible: true, reason: "eligible_within_post_stockout_allowance" });
});

test("horizontal referral eligibility fails closed for invalid stock, counters, or identity", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: -1,
  }).reason).toBe("stock_invalid");
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    postStockoutEntitlementsInRouteEpisode: -1,
  }).reason).toBe("entitlement_count_invalid");
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    postStockoutEntitlementsInRouteEpisode: 1.5,
  }).reason).toBe("entitlement_count_invalid");
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    productIdentityVerified: false,
  }).reason).toBe("product_identity_unverified");
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    exactCanonicalProductMatch: false,
  }).reason).toBe("product_identity_mismatch");
});

test("cancellation stock restoration does not reset an open exhausted stockout episode", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 2,
    stockoutEpisodeBound: true,
    postStockoutEntitlementsInRouteEpisode: 3,
  })).toEqual({ eligible: false, reason: "post_stockout_allowance_exhausted" });

  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 2,
    stockoutEpisodeBound: true,
    postStockoutEntitlementsInRouteEpisode: 2,
  })).toEqual({ eligible: true, reason: "eligible_in_stock" });
});

test("zero stock without a persisted stockout episode fails closed", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stockoutEpisodeBound: false,
    postStockoutEntitlementsInRouteEpisode: 0,
  })).toEqual({ eligible: false, reason: "stockout_episode_missing" });
});

test("an unbound route cannot carry a stale per-episode entitlement counter", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 5,
    stockoutEpisodeBound: false,
    postStockoutEntitlementsInRouteEpisode: 1,
  })).toEqual({ eligible: false, reason: "stockout_episode_missing" });
});

test("horizontal route beneficiaries are filtered independently and preserve route order", () => {
  const result = resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [
      { merchantId: "merchant-a", hopIndex: 1 },
      { merchantId: "merchant-b", hopIndex: 2 },
    ],
    participantEvidence: [
      { merchantId: "merchant-a", eligibility: eligibleHorizontalInput },
      {
        merchantId: "merchant-b",
        eligibility: {
          ...eligibleHorizontalInput,
          postStockoutEntitlementsInRouteEpisode: 3,
        },
      },
    ],
  });

  expect(result.eligibleMerchantIds).toEqual(["merchant-a"]);
  expect(result.decisions).toEqual([
    {
      merchantId: "merchant-a",
      hopIndex: 1,
      eligible: true,
      reason: "eligible_within_post_stockout_allowance",
    },
    {
      merchantId: "merchant-b",
      hopIndex: 2,
      eligible: false,
      reason: "post_stockout_allowance_exhausted",
    },
  ]);
});

test("horizontal beneficiary resolver rejects whitespace-padded merchant identities", () => {
  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [{ merchantId: " merchant-a", hopIndex: 1 }],
    participantEvidence: [{ merchantId: " merchant-a", eligibility: eligibleHorizontalInput }],
  })).toThrow();

  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: " merchant-c",
    routeParticipants: [{ merchantId: "merchant-a", hopIndex: 1 }],
    participantEvidence: [{ merchantId: "merchant-a", eligibility: eligibleHorizontalInput }],
  })).toThrow();

  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [{ merchantId: "merchant-a", hopIndex: 1 }],
    participantEvidence: [{ merchantId: "merchant-a ", eligibility: eligibleHorizontalInput }],
  })).toThrow();
});

test("horizontal beneficiary resolver rejects missing or non-route eligibility evidence", () => {
  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [{ merchantId: "merchant-a", hopIndex: 1 }],
    participantEvidence: [],
  })).toThrow();

  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [{ merchantId: "merchant-a", hopIndex: 1 }],
    participantEvidence: [{
      merchantId: "merchant-outsider",
      eligibility: eligibleHorizontalInput,
    }],
  })).toThrow();
});

test("horizontal beneficiary resolver rejects duplicate, unordered, and executing merchants", () => {
  const evidence = [
    { merchantId: "merchant-a", eligibility: eligibleHorizontalInput },
    { merchantId: "merchant-b", eligibility: eligibleHorizontalInput },
  ];

  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [
      { merchantId: "merchant-a", hopIndex: 1 },
      { merchantId: "merchant-a", hopIndex: 2 },
    ],
    participantEvidence: evidence,
  })).toThrow();

  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [
      { merchantId: "merchant-a", hopIndex: 2 },
      { merchantId: "merchant-b", hopIndex: 1 },
    ],
    participantEvidence: evidence,
  })).toThrow();

  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [{ merchantId: "merchant-c", hopIndex: 1 }],
    participantEvidence: [{
      merchantId: "merchant-c",
      eligibility: eligibleHorizontalInput,
    }],
  })).toThrow();
});

test("an ordinary route with no prior merchants yields no horizontal beneficiaries", () => {
  expect(resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-final",
    routeParticipants: [],
    participantEvidence: [],
  })).toEqual({ eligibleMerchantIds: [], decisions: [] });
});

test("horizontal beneficiary resolver rejects gaps in route hop indexes", () => {
  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [{ merchantId: "merchant-a", hopIndex: 2 }],
    participantEvidence: [{
      merchantId: "merchant-a",
      eligibility: eligibleHorizontalInput,
    }],
  })).toThrow();
});


test("horizontal channel availability requires at least one eligible prior merchant", () => {
  expect(hasEligibleHorizontalReferralChannel({
    ruleVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    routeParticipantCount: 2,
    decisions: [
      { eligible: false },
      { eligible: false },
    ],
  })).toBe(false);

  expect(hasEligibleHorizontalReferralChannel({
    ruleVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    routeParticipantCount: 2,
    decisions: [
      { eligible: false },
      { eligible: true },
    ],
  })).toBe(true);
});

test("horizontal channel availability fails closed on incomplete or unknown current evidence", () => {
  expect(hasEligibleHorizontalReferralChannel({
    ruleVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    routeParticipantCount: 2,
    decisions: [{ eligible: true }],
  })).toBe(false);
  expect(hasEligibleHorizontalReferralChannel({
    ruleVersion: "unknown-horizontal-policy",
    routeParticipantCount: 1,
    decisions: [{ eligible: true }],
  })).toBe(false);
  expect(hasEligibleHorizontalReferralChannel({
    ruleVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    routeParticipantCount: 1,
    decisions: [{ eligible: "yes" as never }],
  })).toBe(false);
});

test("legacy horizontal allocations preserve route-presence semantics only without current decision rows", () => {
  expect(hasEligibleHorizontalReferralChannel({
    ruleVersion: LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    routeParticipantCount: 1,
    decisions: [],
  })).toBe(true);
  expect(hasEligibleHorizontalReferralChannel({
    ruleVersion: LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    routeParticipantCount: 0,
    decisions: [],
  })).toBe(false);
  expect(hasEligibleHorizontalReferralChannel({
    ruleVersion: LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    routeParticipantCount: 1,
    decisions: [{ eligible: true }],
  })).toBe(false);
});


// Closed route episodes remain the authoritative entitlement cursor for
// historical journeys. A later open episode must never replace their identity.
function createClosedRouteEpisodeEvidenceDb(stockAtDecision: number, priorEntitlements = 0) {
  const queries: string[] = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async first<T>() {
              queries.push(sql);
              if (sql.includes("SELECT verification_status FROM canonical_product_identities")) {
                return { verification_status: "verified" } as T;
              }
              if (sql.includes("route_episode.id AS route_episode_id")) {
                return {
                  prior_fulfilled_sales: 3,
                  stock_at_decision: stockAtDecision,
                  route_episode_id: values[4],
                  stockout_episode_id: values[4],
                } as T;
              }
              if (sql.includes("SELECT (SELECT COUNT(*) FROM horizontal_referral_eligibility_decisions")) {
                return { count: priorEntitlements } as T;
              }
              throw new Error("unexpected horizontal eligibility evidence query");
            },
          };
        },
      };
    },
  };
  return { db, queries };
}

const closedRouteHop = {
  hopIndex: 1,
  originalProductId: "origin-product",
  originalMerchantId: "merchant-a",
  receivingProductId: "receiver-product",
  receivingMerchantId: "merchant-b",
  canonicalProductId: "canonical-a",
  manufacturingYear: "2025",
  routeStatus: "restock_notified" as const,
};

test("a closed route episode retains its own horizontal entitlement cursor", async () => {
  const { db, queries } = createClosedRouteEpisodeEvidenceDb(0, 1);
  const result = await resolveHorizontalReferralEligibilityEvidence({
    db: db as never,
    order: { id: "closed-route-order", canonical_product_id: "canonical-a" },
    executingMerchantId: "merchant-b",
    expectedJourneyStatus: "order_pending",
    journeyHops: [{ ...closedRouteHop, id: "closed-route-hop", stockoutEpisodeId: "episode-1-closed" }],
    referrers: deriveHorizontalRouteReferrers([closedRouteHop]),
  });

  expect(result.evidenceVerified).toBe(true);
  expect(result.transactionAvailable).toBe(true);
  expect(result.horizontalReferralEligibilityDecisions).toMatchObject([{
    merchantId: "merchant-a",
    stockoutEpisodeId: "episode-1-closed",
    entitlementCountBefore: 1,
    entitlementSequence: 2,
    eligible: true,
    reason: "eligible_within_post_stockout_allowance",
  }]);
  expect(queries.some((sql) => sql.includes("WHERE route_episode.id=?"))).toBe(true);
  expect(queries.some((sql) => sql.includes("SELECT (SELECT COUNT(*) FROM horizontal_referral_eligibility_decisions"))).toBe(true);
});

test("a restocked closed episode retains its third historical entitlement", async () => {
  const { db } = createClosedRouteEpisodeEvidenceDb(5, 2);
  const result = await resolveHorizontalReferralEligibilityEvidence({
    db: db as never,
    order: { id: "restocked-route-order", canonical_product_id: "canonical-a" },
    executingMerchantId: "merchant-b",
    expectedJourneyStatus: "order_pending",
    journeyHops: [{ ...closedRouteHop, id: "restocked-route-hop", stockoutEpisodeId: "episode-1-closed" }],
    referrers: deriveHorizontalRouteReferrers([closedRouteHop]),
  });

  expect(result.evidenceVerified).toBe(true);
  expect(result.transactionAvailable).toBe(true);
  expect(result.horizontalReferralEligibilityDecisions).toMatchObject([{
    stockAtDecision: 5,
    stockoutEpisodeId: "episode-1-closed",
    entitlementCountBefore: 2,
    entitlementSequence: 3,
    eligible: true,
    reason: "eligible_in_stock",
  }]);
});

test("a closed route episode cannot exceed its own three-entitlement allowance after restock", async () => {
  const { db } = createClosedRouteEpisodeEvidenceDb(5, 3);
  const result = await resolveHorizontalReferralEligibilityEvidence({
    db: db as never,
    order: { id: "exhausted-closed-route-order", canonical_product_id: "canonical-a" },
    executingMerchantId: "merchant-b",
    expectedJourneyStatus: "order_pending",
    journeyHops: [{ ...closedRouteHop, id: "exhausted-route-hop", stockoutEpisodeId: "episode-1-closed" }],
    referrers: deriveHorizontalRouteReferrers([closedRouteHop]),
  });

  expect(result.evidenceVerified).toBe(true);
  expect(result.transactionAvailable).toBe(false);
  expect(result.horizontalReferralEligibilityDecisions).toMatchObject([{
    stockoutEpisodeId: "episode-1-closed",
    entitlementCountBefore: 3,
    entitlementSequence: null,
    eligible: false,
    reason: "post_stockout_allowance_exhausted",
  }]);
});

