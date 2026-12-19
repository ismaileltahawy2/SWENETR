import { expect, test } from "bun:test";
import {
  loadReferralV3FulfilledOrderEvidence,
  type ReferralV3FulfilledOrderEvidenceDb,
} from "../src/lib/commerce/referral-v3-fulfilled-order-evidence";

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Statement = {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ success: boolean; results?: T[] }>;
  first<T>(): Promise<T | null>;
};

function createFulfilledEvidenceDb(options: {
  customerId?: string | null;
  merchantRole?: string;
  customerRole?: string;
  wrongAllocation?: boolean;
  failHorizontal?: boolean;
} = {}): ReferralV3FulfilledOrderEvidenceDb {
  const order = {
    id: "order-fulfilled",
    merchant_id: "merchant-executor",
    product_id: "product-executor",
    customer_user_id: options.customerId === undefined ? "customer-buyer" : options.customerId,
    status: "fulfilled",
    allocation_id: options.wrongAllocation ? "allocation-other" : "allocation-1",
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
          if (sql.includes("SELECT horizontal_referral_rule_version")) {
            const snapshot = JSON.stringify({
              policyVersion: "horizontal-referral-eligibility-v1",
              canonicalProductId: "canonical-product",
              executingMerchantId: "merchant-executor",
              decisions: [],
            });
            return { success: true, results: [{
              horizontal_referral_rule_version: "horizontal-referral-eligibility-v1",
              horizontal_referral_eligibility_snapshot: snapshot,
              horizontal_referral_eligibility_snapshot_sha256: await sha256Hex(snapshot),
            }] as T[] };
          }
          if (sql.includes("FROM horizontal_referral_eligibility_decisions")) return { success: true, results: [] };
          if (sql.includes("FROM orders o") && sql.includes("JOIN commission_allocations a") && sql.includes("a.id AS allocation_id")) {
            return {
              success: true, results: order.allocation_id === values[0] && order.id === values[1] ? [order] as T[] : [],
            };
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
            return { success: true, results: [] };
          }
          if (sql.includes("stockout_route_chain_sessions")) {
            if (options.failHorizontal) throw new Error("simulated horizontal evidence read failure");
            return {
              success: true, results: [{
                orderId: order.id,
                orderStatus: "fulfilled",
                orderMerchantId: order.merchant_id,
                orderProductId: "product-executor",
                orderCanonicalProductId: "canonical-product",
                allocationId: "allocation-1",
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
          throw new Error("unexpected SQL in fulfilled evidence mock");
        },
        async first<T>() {
          return null;
        },
      };
    },
  };
}

test("fulfilled order evidence composes authoritative absence across all three V3 paths", async () => {
  const result = await loadReferralV3FulfilledOrderEvidence(
    createFulfilledEvidenceDb(),
    "order-fulfilled",
    "allocation-1",
  );

  expect(result.status).toBe("resolved");
  if (result.status !== "resolved") throw new Error("expected resolved V3 evidence");
  expect(result.snapshot.ruleVersion).toBe("referral-channel-v3-sole-available-mechanism-transfer");
  expect(result.snapshot.evidence.verticalMerchant.state).toBe("verified_absent");
  expect(result.snapshot.evidence.verticalCustomer.state).toBe("verified_absent");
  expect(result.snapshot.evidence.horizontalMerchant.state).toBe("verified_absent");
  expect(result.snapshotDigest).toMatch(/^[0-9a-f]{64}$/);
});

test("merchant role mismatch remains unverified in the composed V3 snapshot", async () => {
  const result = await loadReferralV3FulfilledOrderEvidence(
    createFulfilledEvidenceDb({ merchantRole: "customer" }),
    "order-fulfilled",
    "allocation-1",
  );

  expect(result.status).toBe("unverified");
  if (result.status !== "unverified") throw new Error("expected unverified V3 evidence");
  expect(result.snapshot?.evidence.verticalMerchant.state).toBe("unverified");
  expect(result.snapshot?.evidence.verticalCustomer.state).toBe("verified_absent");
  expect(result.snapshot?.evidence.horizontalMerchant.state).toBe("verified_absent");
  expect(result.snapshotDigest).toMatch(/^[0-9a-f]{64}$/);
});

test("missing customer principal remains unverified and has no fabricated evidence snapshot", async () => {
  const result = await loadReferralV3FulfilledOrderEvidence(
    createFulfilledEvidenceDb({ customerId: null }),
    "order-fulfilled",
    "allocation-1",
  );

  expect(result.status).toBe("unverified");
  if (result.status !== "unverified") throw new Error("expected unverified V3 evidence");
  expect(result.customerId).toBeNull();
  expect(result.snapshot).toBeNull();
  expect(result.snapshotDigest).toBeNull();
});

test("allocation mismatch or failed horizontal read cannot be treated as verified absence", async () => {
  const wrongAllocation = await loadReferralV3FulfilledOrderEvidence(
    createFulfilledEvidenceDb({ wrongAllocation: true }),
    "order-fulfilled",
    "allocation-1",
  );
  expect(wrongAllocation.status).toBe("order_unavailable");

  const failedHorizontal = await loadReferralV3FulfilledOrderEvidence(
    createFulfilledEvidenceDb({ failHorizontal: true }),
    "order-fulfilled",
    "allocation-1",
  );
  expect(failedHorizontal.status).toBe("unverified");
  if (failedHorizontal.status !== "unverified") throw new Error("expected unverified V3 evidence");
  expect(failedHorizontal.snapshot?.evidence.horizontalMerchant.state).toBe("unverified");
});
