import { expect, test } from "bun:test";
import {
  loadReferralV3FulfillmentPreflight,
  type ReferralV3FulfillmentPreflightDb,
} from "../src/lib/commerce/referral-v3-fulfillment-preflight";
import { buildStockoutRouteJourneySnapshot } from "../src/lib/commerce/stockout-route-journey-snapshot";

type Statement = {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ success: boolean; results?: T[] }>;
  first<T>(): Promise<T | null>;
};

function createPreflightDb(options: {
  customerId?: string | null;
  merchantRole?: string;
  customerRole?: string;
  edgeForRole?: "merchant" | "customer" | null;
  legacyEdge?: boolean;
  failQuery?: boolean;
  failEnvelope?: boolean;
  routePresent?: boolean;
} = {}): ReferralV3FulfillmentPreflightDb {
  const order = {
    id: "order-accepted",
    merchant_id: "merchant-executor",
    customer_user_id: options.customerId === undefined ? "customer-buyer" : options.customerId,
    status: "accepted",
  };

  return {
    prepare(sql: string): Statement {
      let values: unknown[] = [];
      return {
        bind(...args: unknown[]) {
          values = args;
          return this;
        },
        async all<T>() {
          if (options.failQuery) throw new Error("simulated D1 read failure");
          if (options.failEnvelope) return { success: false, results: [] };
          if (sql.includes("SELECT id,merchant_id,customer_user_id,status FROM orders")) {
            return { success: true, results: [order] as T[] };
          }
          if (sql.includes("SELECT id FROM orders WHERE id=? AND status=?")) {
            const role = values[2];
            const subject = values[3];
            const matches = role === "merchant"
              ? subject === order.merchant_id
              : subject === order.customer_user_id;
            return { success: true, results: matches ? [{ id: order.id }] as T[] : [] };
          }
          if (sql.includes("SELECT id,role FROM users WHERE id=?")) {
            const id = values[0];
            const role = id === "merchant-executor"
              ? options.merchantRole ?? "merchant"
              : options.customerRole ?? "customer";
            return { success: true, results: [{ id, role }] as T[] };
          }
          if (sql.includes("SELECT e.id,e.parent_user_id")) {
            const role = options.edgeForRole;
            if (role && values[0] === (role === "merchant" ? order.merchant_id : order.customer_user_id)) {
              return {
                success: true, results: [{
                  id: "edge-unverified",
                  parent_user_id: "parent-user",
                  child_user_id: values[0],
                  status: "verified",
                  rule_version: "referral-tree-v1",
                  parent_role_at_creation: options.legacyEdge ? null : "customer",
                  child_role_at_creation: options.legacyEdge ? null : role,
                  current_parent_role: "customer",
                  current_child_role: role,
                }] as T[],
              };
            }
            return { success: true, results: [] };
          }
          if (sql.includes("FROM orders o") && sql.includes("stockout_route_chain_sessions")) {
            if (options.routePresent) {
              const hop = {
                hopIndex: 1,
                routeId: "route-a-b",
                originalProductId: "product-origin",
                originalMerchantId: "merchant-a",
                receivingProductId: "product-executor",
                receivingMerchantId: "merchant-executor",
                canonicalProductId: "canonical-product",
                manufacturingYear: "2025",
                routeStatus: "listing_hidden" as const,
              };
              const pathSnapshotJson = buildStockoutRouteJourneySnapshot("route-policy-v1", [hop]);
              const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pathSnapshotJson));
              const pathSnapshotSha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
              return {
                success: true, results: [{
                  orderId: order.id,
                  orderStatus: "accepted",
                  orderMerchantId: order.merchant_id,
                  orderProductId: "product-executor",
                  orderCanonicalProductId: "canonical-product",
                  routeIntentCount: 1,
                  journeyCount: 1,
                  fulfilledEvidenceCount: 0,
                  resolvedEventCount: 1,
                  orderPendingEventCount: 1,
                  journeyEventCount: 2,
                  resolvedEventId: "event-resolved",
                  orderPendingEventId: "event-order-pending",
                  orderPendingEventJourneyId: "journey-route",
                  journeyId: "journey-route",
                  sessionOrderId: order.id,
                  sessionStatus: "order_pending",
                  resolutionPolicyVersion: "route-policy-v1",
                  startingRouteId: "route-a-b",
                  terminalHopId: "hop-a-b",
                  pathSnapshotJson,
                  pathSnapshotSha256,
                  intentId: "intent-a-b",
                  intentOrderId: order.id,
                  intentRouteId: "route-a-b",
                  intentJourneyId: "journey-route",
                  intentTerminalHopId: "hop-a-b",
                  intentSnapshotSha256: pathSnapshotSha256,
                  hopId: "hop-a-b",
                  hopIndex: 1,
                  routeId: "route-a-b",
                  persistedRouteId: "route-a-b",
                  stockoutEpisodeId: null,
                  predecessorHopId: null,
                  originalProductId: "product-origin",
                  originalMerchantId: "merchant-a",
                  originalMerchantRole: "merchant",
                  receivingProductId: "product-executor",
                  receivingMerchantId: "merchant-executor",
                  receivingMerchantRole: "merchant",
                  canonicalProductId: "canonical-product",
                  manufacturingYear: "2025",
                  routeStatus: "listing_hidden",
                }] as T[],
              };
            }
            return {
              success: true, results: [{
                orderId: order.id,
                orderStatus: "accepted",
                orderMerchantId: order.merchant_id,
                orderProductId: "product-executor",
                orderCanonicalProductId: "canonical-product",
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
              }] as T[],
            };
          }
          throw new Error("unexpected SQL in preflight mock");
        },
        async first<T>() {
          return null;
        },
      };
    },
  };
}

test("composed V3 preflight proves verified absence for all three independent paths", async () => {
  const result = await loadReferralV3FulfillmentPreflight(createPreflightDb(), "order-accepted");

  expect(result.status).toBe("resolved");
  if (result.status !== "resolved") throw new Error("expected resolved preflight");
  expect(result.verticalMerchant.evidence.state).toBe("verified_absent");
  expect(result.verticalCustomer?.evidence.state).toBe("verified_absent");
  expect(result.horizontalMerchant.evidence.state).toBe("verified_absent");
  expect(result.verticalMerchant.evidence.subjectId).toBe("merchant-executor");
  expect(result.verticalCustomer?.evidence.subjectId).toBe("customer-buyer");
  expect(result.horizontalMerchant.evidence.subjectId).toBe("merchant-executor");
  expect(result.snapshotCanonicalMaterial).toContain("verticalMerchant");
  expect(result.snapshotCanonicalMaterial).toContain("verticalCustomer");
  expect(result.snapshotCanonicalMaterial).toContain("horizontalMerchant");
  expect(result.preflightDigest).toMatch(/^[0-9a-f]{64}$/);
});

test("a role-mismatched historical referral edge makes V3 preflight unverified", async () => {
  const result = await loadReferralV3FulfillmentPreflight(
    createPreflightDb({ edgeForRole: "merchant" }),
    "order-accepted",
  );

  expect(result.status).toBe("unverified");
  if (result.status !== "unverified") throw new Error("expected unverified preflight");
  expect(result.verticalMerchant.evidence.state).toBe("unverified");
  expect(result.verticalCustomer?.evidence.state).toBe("verified_absent");
  expect(result.horizontalMerchant.evidence.state).toBe("verified_absent");
});

test("a missing customer principal cannot be downgraded to verified vertical absence", async () => {
  const result = await loadReferralV3FulfillmentPreflight(
    createPreflightDb({ customerId: null }),
    "order-accepted",
  );

  expect(result.status).toBe("unverified");
  if (result.status !== "unverified") throw new Error("expected unverified preflight");
  expect(result.customerId).toBeNull();
  expect(result.verticalCustomer).toBeNull();
});

test("failed database reads do not become verified absence", async () => {
  const result = await loadReferralV3FulfillmentPreflight(
    createPreflightDb({ failQuery: true }),
    "order-accepted",
  );

  expect(result.status).toBe("order_unavailable");
});


test("a present V3 horizontal preflight binds the complete journey and excludes the executor", async () => {
  const result = await loadReferralV3FulfillmentPreflight(
    createPreflightDb({ routePresent: true }),
    "order-accepted",
  );

  expect(result.status).toBe("resolved");
  if (result.status !== "resolved") throw new Error("expected resolved preflight");
  expect(result.horizontalMerchant.evidence.state).toBe("verified_present");
  expect(result.horizontalMerchant.recipientIdsInJourneyOrder).toEqual(["merchant-a"]);
  expect(result.horizontalMerchant.evidence.beneficiaryIds).toEqual(["merchant-a"]);
  expect(result.horizontalMerchant.evidence.beneficiaryIds).not.toContain("merchant-executor");
  expect(result.horizontalMerchant.pathSnapshotSha256).toMatch(/^[0-9a-f]{64}$/);
});


test("a same-role verified customer ancestry is retained as its own vertical path", async () => {
  const result = await loadReferralV3FulfillmentPreflight(
    createPreflightDb({ edgeForRole: "customer" }),
    "order-accepted",
  );

  expect(result.status).toBe("resolved");
  if (result.status !== "resolved") throw new Error("expected resolved preflight");
  expect(result.verticalMerchant.evidence.state).toBe("verified_absent");
  expect(result.verticalCustomer?.evidence.state).toBe("verified_present");
  expect(result.verticalCustomer?.beneficiaryIdsRootToLeaf).toEqual(["parent-user"]);
  expect(result.verticalCustomer?.edgeFactsRootToLeaf).toEqual([{
    id: "edge-unverified",
    parentUserId: "parent-user",
    childUserId: "customer-buyer",
    ruleVersion: "referral-tree-v1",
    parentRoleAtCreation: "customer",
    childRoleAtCreation: "customer",
  }]);
  expect(result.horizontalMerchant.evidence.state).toBe("verified_absent");
});


test("legacy referral edges without role-at-creation snapshots remain unverified", async () => {
  const result = await loadReferralV3FulfillmentPreflight(
    createPreflightDb({ edgeForRole: "customer", legacyEdge: true }),
    "order-accepted",
  );

  expect(result.status).toBe("unverified");
  if (result.status !== "unverified") throw new Error("expected legacy role provenance to remain unverified");
  expect(result.verticalCustomer?.evidence.state).toBe("unverified");
});


test("accepted-order preflight rejects unsuccessful D1 envelopes", async () => {
  const result = await loadReferralV3FulfillmentPreflight(
    createPreflightDb({ failEnvelope: true }),
    "order-accepted",
  );
  expect(result.status).toBe("order_unavailable");
});
