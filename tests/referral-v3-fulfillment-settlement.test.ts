import { expect, test } from "bun:test";
import { prepareReferralV3FulfillmentSettlement } from "../src/lib/commerce/referral-v3-fulfillment-settlement";

test("non-live V3 fulfillment orchestrator fails closed when no explicit V3 enrollment exists", async () => {
  let batchCalls = 0;
  const db = {
    prepare(_sql: string) {
      return {
        bind(..._values: unknown[]) { return this; },
        async all<T>() { return { results: [] as T[] }; },
        async first<T>() { return null; },
      };
    },
    async batch(_statements: unknown[]) {
      batchCalls += 1;
      return [];
    },
  };
  const result = await prepareReferralV3FulfillmentSettlement(
    db as never,
    "order-without-v3-enrollment",
    "allocation-without-v3-enrollment",
    "actor-a",
  );
  expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
  expect(batchCalls).toBe(0);
});

test("non-live V3 fulfillment orchestrator rejects malformed order identity before database access", async () => {
  let prepareCalls = 0;
  const db = {
    prepare(_sql: string) {
      prepareCalls += 1;
      return {
        bind(..._values: unknown[]) { return this; },
        async all<T>() { return { results: [] as T[] }; },
        async first<T>() { return null; },
      };
    },
    async batch() { throw new Error("must not be called"); },
  };
  const result = await prepareReferralV3FulfillmentSettlement(db as never, " ", "allocation-a", "actor-a");
  expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
  expect(prepareCalls).toBe(0);
});

test("non-live V3 settlement refuses an enrolled allocation whose order is not authoritatively fulfilled", async () => {
  let batchCalls = 0;
  const db = {
    prepare(sql: string) {
      return {
        bind(..._values: unknown[]) { return this; },
        async all<T>() {
          if (sql.includes("FROM commission_referral_v3_policy_enrollments")) {
            return { results: [{
              id: "referral-v3-enrollment:allocation-a",
              allocation_id: "allocation-a",
              order_id: "order-a",
              policy_version: "referral-channel-v3-sole-available-mechanism-transfer",
              currency: "EGP",
              vertical_source_pool_minor: 100,
              horizontal_source_pool_minor: 50,
              vertical_source_pool_tahawy: "1000",
              horizontal_source_pool_tahawy: "500",
              tree_weighting_rule_version: "registration-tree-v2-parent-double-child",
            }] as T[] };
          }
          if (sql.includes("FROM commission_reserves")) {
            return { results: [{ id: "reserve-a" }] as T[] };
          }
          if (sql.includes("FROM orders o JOIN commission_allocations a")) {
            // The allocation exists, but the order is not returned as fulfilled and
            // bound to it. Evidence loading must stop before any snapshot or settlement write.
            return { results: [] as T[] };
          }
          throw new Error("Unexpected read after fulfilled-order evidence rejection");
        },
        async first<T>() { return null as T | null; },
      };
    },
    async batch(_statements: unknown[]) {
      batchCalls += 1;
      throw new Error("No write is permitted for unavailable fulfilled-order evidence");
    },
  };
  const result = await prepareReferralV3FulfillmentSettlement(
    db as never,
    "order-a",
    "allocation-a",
    "actor-a",
  );
  expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
  expect(batchCalls).toBe(0);
});

test("non-live V3 settlement refuses ambiguous referral reserve identity before evidence writes", async () => {
  let fulfilledEvidenceReads = 0;
  let batchCalls = 0;
  const db = {
    prepare(sql: string) {
      return {
        bind(..._values: unknown[]) { return this; },
        async all<T>() {
          if (sql.includes("FROM commission_referral_v3_policy_enrollments")) {
            return { results: [{
              id: "referral-v3-enrollment:allocation-a",
              allocation_id: "allocation-a",
              order_id: "order-a",
              policy_version: "referral-channel-v3-sole-available-mechanism-transfer",
              currency: "EGP",
              vertical_source_pool_minor: 100,
              horizontal_source_pool_minor: 50,
              vertical_source_pool_tahawy: "1000",
              horizontal_source_pool_tahawy: "500",
              tree_weighting_rule_version: "registration-tree-v2-parent-double-child",
            }] as T[] };
          }
          if (sql.includes("FROM commission_reserves")) {
            return { results: [{ id: "reserve-a" }, { id: "reserve-duplicate" }] as T[] };
          }
          if (sql.includes("FROM orders o JOIN commission_allocations a")) {
            fulfilledEvidenceReads += 1;
            return { results: [{ id: "order-a" }] as T[] };
          }
          throw new Error("Unexpected V3 settlement read");
        },
        async first<T>() { return null as T | null; },
      };
    },
    async batch(_statements: unknown[]) {
      batchCalls += 1;
      throw new Error("Ambiguous reserve identity must not reach a write batch");
    },
  };
  const result = await prepareReferralV3FulfillmentSettlement(
    db as never,
    "order-a",
    "allocation-a",
    "actor-a",
  );
  expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
  expect(fulfilledEvidenceReads).toBe(0);
  expect(batchCalls).toBe(0);
});
