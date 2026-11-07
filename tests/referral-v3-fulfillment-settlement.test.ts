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
  const result = await prepareReferralV3FulfillmentSettlement(db as never, " ", "allocation-a");
  expect(result).toEqual({ ok: false, reason: "settlement_unverified" });
  expect(prepareCalls).toBe(0);
});
