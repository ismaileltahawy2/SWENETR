import { expect, test } from "bun:test";
import {
  loadReferralV3HorizontalMerchantEvidence,
  type ReferralV3HorizontalMerchantDb,
} from "../src/lib/commerce/referral-v3-horizontal-merchant-evidence";
import { buildStockoutRouteJourneySnapshot } from "../src/lib/commerce/stockout-route-journey-snapshot";

type Statement = {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ success: boolean; results?: T[] }>;
};

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function createEvidenceDb(options: {
  routePresent?: boolean;
  wrongRole?: boolean;
  wrongAllocation?: boolean;
  failQuery?: boolean;
  failEnvelope?: boolean;
  insufficientSales?: boolean;
  omitEligibilityDecision?: boolean;
  wrongEligibilityProduct?: boolean;
  routeEpisodeId?: string | null;
  decisionEpisodeId?: string | null;
  stockAtDecision?: number;
  entitlementCountBefore?: number;
} = {}): ReferralV3HorizontalMerchantDb {
  return {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...args: unknown[]) {
          values = args;
          return this;
        },
        async all<T>() {
          if (options.failQuery) throw new Error("simulated D1 read failure");
          if (options.failEnvelope) return { success: false, results: [] };
          if (sql.includes("SELECT horizontal_referral_rule_version")) {
            const routeEpisodeId = options.routeEpisodeId !== undefined ? options.routeEpisodeId : options.routePresent ? "episode-default" : null;
            const episodeId = options.decisionEpisodeId !== undefined ? options.decisionEpisodeId : routeEpisodeId;
            const stockAtDecision = options.stockAtDecision ?? 1;
            const entitlementCountBefore = options.entitlementCountBefore ?? 0;
            const priorFulfilledSales = options.insufficientSales ? 2 : 3;
            const eligible = priorFulfilledSales >= 3 && entitlementCountBefore < 3
              && (episodeId === null ? stockAtDecision > 0 : true);
            const reason = priorFulfilledSales < 3 ? "insufficient_sales"
              : entitlementCountBefore >= 3 && episodeId !== null ? "post_stockout_allowance_exhausted"
                : episodeId !== null && stockAtDecision === 0
                  ? "eligible_within_post_stockout_allowance" : "eligible_in_stock";
            const decisions = options.routePresent ? [{
              policyVersion: "horizontal-referral-eligibility-v1",
              merchantId: "merchant-a",
              hopIndex: 1,
              routeHopId: "hop-1",
              canonicalProductId: "canonical-product",
              priorFulfilledSales,
              stockAtDecision,
              stockoutEpisodeId: episodeId,
              entitlementCountBefore,
              entitlementSequence: eligible && episodeId !== null ? entitlementCountBefore + 1 : null,
              eligible,
              reason,
            }] : [];
            const snapshot = JSON.stringify({
              policyVersion: "horizontal-referral-eligibility-v1",
              canonicalProductId: options.wrongEligibilityProduct ? "canonical-other" : "canonical-product",
              executingMerchantId: "merchant-executor",
              decisions,
            });
            return { success: true, results: [{
              horizontal_referral_rule_version: "horizontal-referral-eligibility-v1",
              horizontal_referral_eligibility_snapshot: snapshot,
              horizontal_referral_eligibility_snapshot_sha256: await sha256Hex(snapshot),
            }] as T[] };
          }
          if (sql.includes("FROM horizontal_referral_eligibility_decisions")) {
            if (!options.routePresent || options.omitEligibilityDecision) return { success: true, results: [] };
            const routeEpisodeId = options.routeEpisodeId !== undefined ? options.routeEpisodeId : options.routePresent ? "episode-default" : null;
            const episodeId = options.decisionEpisodeId !== undefined ? options.decisionEpisodeId : routeEpisodeId;
            const stockAtDecision = options.stockAtDecision ?? 1;
            const entitlementCountBefore = options.entitlementCountBefore ?? 0;
            const priorFulfilledSales = options.insufficientSales ? 2 : 3;
            const eligible = priorFulfilledSales >= 3 && entitlementCountBefore < 3
              && (episodeId === null ? stockAtDecision > 0 : true);
            const reason = priorFulfilledSales < 3 ? "insufficient_sales"
              : entitlementCountBefore >= 3 && episodeId !== null ? "post_stockout_allowance_exhausted"
                : episodeId !== null && stockAtDecision === 0
                  ? "eligible_within_post_stockout_allowance" : "eligible_in_stock";
            const snap = {
              policyVersion: "horizontal-referral-eligibility-v1",
              merchantId: "merchant-a",
              hopIndex: 1,
              routeHopId: "hop-1",
              canonicalProductId: "canonical-product",
              priorFulfilledSales,
              stockAtDecision,
              stockoutEpisodeId: episodeId,
              entitlementCountBefore,
              entitlementSequence: eligible && episodeId !== null ? entitlementCountBefore + 1 : null,
              eligible,
              reason,
            };
            return { success: true, results: [{
              id: "eligibility-decision-1",
              order_id: "order-fulfilled",
              allocation_id: "allocation-1",
              merchant_id: "merchant-a",
              canonical_product_id: "canonical-product",
              route_hop_id: "hop-1",
              policy_version: "horizontal-referral-eligibility-v1",
              prior_fulfilled_sales: priorFulfilledSales,
              stock_at_decision: stockAtDecision,
              stockout_episode_id: episodeId,
              route_stockout_episode_id: routeEpisodeId,
              route_episode_id: routeEpisodeId,
              route_episode_merchant_id: routeEpisodeId === null ? null : "merchant-a",
              route_episode_canonical_product_id: routeEpisodeId === null ? null : "canonical-product",
              entitlement_count_before: entitlementCountBefore,
              entitlement_sequence: eligible && episodeId !== null ? entitlementCountBefore + 1 : null,
              eligible: eligible ? 1 : 0,
              reason: snap.reason,
              snapshot_json: JSON.stringify(snap),
              idempotency_key: "horizontal-referral-eligibility:order-fulfilled:merchant-a",
              hop_index: 1,
            }] as T[] };
          }
          const [allocationId, orderId, executingMerchantId] = values;
          if (allocationId !== "allocation-1" || orderId !== "order-fulfilled"
            || executingMerchantId !== "merchant-executor") return { success: true, results: [] };

          if (!options.routePresent) {
            return {
              success: true, results: [{
                orderId,
                orderStatus: "fulfilled",
                orderMerchantId: executingMerchantId,
                orderProductId: "product-executor",
                orderCanonicalProductId: "canonical-product",
                allocationId,
                routeIntentCount: 0,
                journeyCount: 0,
                fulfilledEventCount: 0,
                fulfilledEventId: null,
                journeyId: null,
                resolutionPolicyVersion: null,
                pathSnapshotSha256: null,
                sessionPathSnapshotJson: null,
                sessionOrderId: null,
                sessionStatus: null,
                sessionStartingRouteId: null,
                sessionTerminalHopId: null,
                intentId: null,
                intentRouteId: null,
                intentJourneyId: null,
                intentTerminalHopId: null,
                intentSnapshotSha256: null,
                fulfilledEvidenceId: null,
                fulfilledEvidenceOrderId: null,
                fulfilledEvidenceAllocationId: null,
                fulfilledEvidenceJourneyId: null,
                fulfilledEvidenceRouteId: null,
                fulfilledEvidenceRouteIntentId: null,
                fulfilledEvidenceTerminalHopId: null,
                fulfilledEvidenceSnapshotSha256: null,
                hopId: null,
                hopIndex: null,
                routeId: null,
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
              }] as T[],
            };
          }

          const hop = {
            hopIndex: 1,
            routeId: "route-1",
            originalProductId: "product-origin",
            originalMerchantId: "merchant-a",
            receivingProductId: "product-executor",
            receivingMerchantId: "merchant-executor",
            canonicalProductId: "canonical-product",
            manufacturingYear: "2025",
            routeStatus: "listing_hidden" as const,
          };
          const sessionPathSnapshotJson = buildStockoutRouteJourneySnapshot("route-policy-v1", [hop]);
          const pathSnapshotSha256 = await sha256Hex(sessionPathSnapshotJson);
          return {
            success: true, results: [{
              orderId,
              orderStatus: "fulfilled",
              orderMerchantId: executingMerchantId,
              orderProductId: "product-executor",
              orderCanonicalProductId: "canonical-product",
              allocationId: options.wrongAllocation ? "allocation-other" : allocationId,
              routeIntentCount: 1,
              journeyCount: 1,
              fulfilledEventCount: 1,
              fulfilledEventId: "event-fulfilled",
              journeyId: "journey-1",
              resolutionPolicyVersion: "route-policy-v1",
              pathSnapshotSha256,
              sessionPathSnapshotJson,
              sessionOrderId: orderId,
              sessionStatus: "fulfilled",
              sessionStartingRouteId: "route-1",
              sessionTerminalHopId: "hop-1",
              intentId: "intent-1",
              intentRouteId: "route-1",
              intentJourneyId: "journey-1",
              intentTerminalHopId: "hop-1",
              intentSnapshotSha256: pathSnapshotSha256,
              fulfilledEvidenceId: "fulfilled-evidence-1",
              fulfilledEvidenceOrderId: orderId,
              fulfilledEvidenceAllocationId: allocationId,
              fulfilledEvidenceJourneyId: "journey-1",
              fulfilledEvidenceRouteId: "route-1",
              fulfilledEvidenceRouteIntentId: "intent-1",
              fulfilledEvidenceTerminalHopId: "hop-1",
              fulfilledEvidenceSnapshotSha256: pathSnapshotSha256,
              hopId: "hop-1",
              hopIndex: 1,
              routeId: "route-1",
              predecessorHopId: null,
              originalProductId: "product-origin",
              originalMerchantId: "merchant-a",
              originalMerchantRole: options.wrongRole ? "customer" : "merchant",
              receivingProductId: "product-executor",
              receivingMerchantId: "merchant-executor",
              receivingMerchantRole: "merchant",
              canonicalProductId: "canonical-product",
              manufacturingYear: "2025",
              routeStatus: "listing_hidden",
            }] as T[],
          };
        },
      };
    },
  };
}

test("fulfilled order with no route has authoritative horizontal absence", async () => {
  const result = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb(),
    "order-fulfilled",
    "allocation-1",
    "merchant-executor",
  );

  expect(result.evidence.state).toBe("verified_absent");
  expect(result.evidence.authoritativeComplete).toBe(true);
  expect(result.recipientIdsInJourneyOrder).toEqual([]);
  expect(result.journeyId).toBeNull();
});

test("fulfilled multi-source route evidence yields only prior merchant beneficiaries", async () => {
  const result = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({ routePresent: true }),
    "order-fulfilled",
    "allocation-1",
    "merchant-executor",
  );

  expect(result.evidence.state).toBe("verified_present");
  expect(result.evidence.source).toBe("stockout_route_chain_sessions.order_bound_fulfillment_evidence");
  expect(result.recipientIdsInJourneyOrder).toEqual(["merchant-a"]);
  expect(result.evidence.beneficiaryIds).toEqual(["merchant-a"]);
  expect(result.evidence.beneficiaryIds).not.toContain("merchant-executor");
  expect(result.evidence.snapshotDigest).toMatch(/^[0-9a-f]{64}$/);
});

test("wrong route merchant role or allocation binding remains unverified", async () => {
  const wrongRole = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({ routePresent: true, wrongRole: true }),
    "order-fulfilled",
    "allocation-1",
    "merchant-executor",
  );
  expect(wrongRole.evidence.state).toBe("unverified");

  const wrongAllocation = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({ routePresent: true, wrongAllocation: true }),
    "order-fulfilled",
    "allocation-1",
    "merchant-executor",
  );
  expect(wrongAllocation.evidence.state).toBe("unverified");
});

test("failed horizontal journey reads cannot become verified absence", async () => {
  const result = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({ failQuery: true }),
    "order-fulfilled",
    "allocation-1",
    "merchant-executor",
  );
  expect(result.evidence.state).toBe("unverified");
  expect(result.evidence.snapshotDigest).toBeNull();
});


test("horizontal V3 evidence rewards only merchants with three prior fulfilled sales", async () => {
  const eligible = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({ routePresent: true }), "order-fulfilled", "allocation-1", "merchant-executor",
  );
  expect(eligible.evidence.state).toBe("verified_present");
  expect(eligible.recipientIdsInJourneyOrder).toEqual(["merchant-a"]);

  const ineligible = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({ routePresent: true, insufficientSales: true }),
    "order-fulfilled", "allocation-1", "merchant-executor",
  );
  expect(ineligible.evidence.state).toBe("verified_absent");
  expect(ineligible.recipientIdsInJourneyOrder).toEqual([]);
  expect(ineligible.evidence.beneficiaryIds).toEqual([]);
});

test("missing persisted horizontal eligibility decisions remain unverified", async () => {
  const result = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({ routePresent: true, omitEligibilityDecision: true }),
    "order-fulfilled", "allocation-1", "merchant-executor",
  );
  expect(result.evidence.state).toBe("unverified");
});


test("horizontal eligibility snapshot for a different product remains unverified", async () => {
  const result = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({ routePresent: true, wrongEligibilityProduct: true }),
    "order-fulfilled", "allocation-1", "merchant-executor",
  );
  expect(result.evidence.state).toBe("unverified");
  expect(result.recipientIdsInJourneyOrder).toEqual([]);
});


test("fulfilled V3 evidence remains bound to its closed route episode after a later restock", async () => {
  const result = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({
      routePresent: true,
      routeEpisodeId: "episode-1-closed",
      stockAtDecision: 0,
      entitlementCountBefore: 1,
    }),
    "order-fulfilled",
    "allocation-1",
    "merchant-executor",
  );

  expect(result.evidence.state).toBe("verified_present");
  expect(result.recipientIdsInJourneyOrder).toEqual(["merchant-a"]);
  expect(result.evidence.beneficiaryIds).toEqual(["merchant-a"]);
});

test("fulfilled V3 evidence preserves an in-stock legacy route without inventing an episode", async () => {
  const result = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({
      routePresent: true,
      routeEpisodeId: null,
      stockAtDecision: 1,
    }),
    "order-fulfilled",
    "allocation-1",
    "merchant-executor",
  );
  expect(result.evidence.state).toBe("verified_present");
  expect(result.evidence.authoritativeComplete).toBe(true);
  expect(result.recipientIdsInJourneyOrder).toEqual(["merchant-a"]);
  expect(result.evidence.beneficiaryIds).toEqual(["merchant-a"]);
});

test("fulfilled V3 evidence rejects a decision episode that differs from its exact route episode", async () => {
  const result = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({
      routePresent: true,
      routeEpisodeId: "episode-route",
      decisionEpisodeId: "episode-substituted",
      stockAtDecision: 0,
      entitlementCountBefore: 1,
    }),
    "order-fulfilled",
    "allocation-1",
    "merchant-executor",
  );
  expect(result.evidence.state).toBe("unverified");
  expect(result.recipientIdsInJourneyOrder).toEqual([]);
  expect(result.evidence.beneficiaryIds).toEqual([]);
});

test("failed D1 result envelopes cannot verify an absent horizontal route", async () => {
  const result = await loadReferralV3HorizontalMerchantEvidence(
    createEvidenceDb({ failEnvelope: true }),
    "order-fulfilled",
    "allocation-1",
    "merchant-executor",
  );
  expect(result.evidence.state).toBe("unverified");
  expect(result.evidence.snapshotDigest).toBeNull();
});
