import { expect, test } from "bun:test";
import {
  loadReferralV3FulfillmentPreflight,
  type ReferralV3FulfillmentPreflightDb,
} from "../src/lib/commerce/referral-v3-fulfillment-preflight";

type Statement = {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ results?: T[] }>;
  first<T>(): Promise<T | null>;
};

function createPreflightDb(options: {
  customerId?: string | null;
  merchantRole?: string;
  customerRole?: string;
  edgeForRole?: "merchant" | "customer" | null;
  failQuery?: boolean;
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
          if (sql.includes("SELECT id,merchant_id,customer_user_id,status FROM orders")) {
            return { results: [order] as T[] };
          }
          if (sql.includes("SELECT id FROM orders WHERE id=? AND status=?")) {
            const role = values[2];
            const subject = values[3];
            const matches = role === "merchant"
              ? subject === order.merchant_id
              : subject === order.customer_user_id;
            return { results: matches ? [{ id: order.id }] as T[] : [] };
          }
          if (sql.includes("SELECT id,role FROM users WHERE id=?")) {
            const id = values[0];
            const role = id === "merchant-executor"
              ? options.merchantRole ?? "merchant"
              : options.customerRole ?? "customer";
            return { results: [{ id, role }] as T[] };
          }
          if (sql.includes("SELECT e.id,e.parent_user_id")) {
            const role = options.edgeForRole;
            if (role && values[0] === (role === "merchant" ? order.merchant_id : order.customer_user_id)) {
              return {
                results: [{
                  id: "edge-unverified",
                  parent_user_id: "parent-user",
                  child_user_id: values[0],
                  status: "verified",
                  rule_version: "referral-tree-v1",
                  parent_role: role === "merchant" ? "customer" : "customer",
                  child_role: role,
                }] as T[],
              };
            }
            return { results: [] };
          }
          if (sql.includes("FROM orders o") && sql.includes("stockout_route_chain_sessions")) {
            return {
              results: [{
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
