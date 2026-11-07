import { expect, test } from "bun:test";
import {
  loadReferralV3HorizontalMerchantEvidence,
  type ReferralV3HorizontalMerchantDb,
} from "../src/lib/commerce/referral-v3-horizontal-merchant-evidence";
import { buildStockoutRouteJourneySnapshot } from "../src/lib/commerce/stockout-route-journey-snapshot";

type Statement = {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ results?: T[] }>;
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
} = {}): ReferralV3HorizontalMerchantDb {
  return {
    prepare() {
      let values: unknown[] = [];
      return {
        bind(...args: unknown[]) {
          values = args;
          return this;
        },
        async all<T>() {
          if (options.failQuery) throw new Error("simulated D1 read failure");
          const [allocationId, orderId, executingMerchantId] = values;
          if (allocationId !== "allocation-1" || orderId !== "order-fulfilled"
            || executingMerchantId !== "merchant-executor") return { results: [] };

          if (!options.routePresent) {
            return {
              results: [{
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
            results: [{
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
