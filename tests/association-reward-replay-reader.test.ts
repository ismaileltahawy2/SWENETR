import { expect, test } from "bun:test";
import { loadAssociationRewardReplayRows } from "../src/lib/commerce/association-reward-replay-reader";

test("loads Association reward, surplus, reserve, and identity review hold evidence", async () => {
  const queries: string[] = [];
  const db = {
    prepare(sql: string) {
      queries.push(sql);
      return {
        bind(orderId: string) {
          expect(orderId).toBe("order-replay-reader");
          return {
            async all<T>() {
              if (sql.includes("FROM association_reward_tahawy")) {
                return { results: [] as T[] };
              }
              if (sql.includes("FROM budget_surplus_tahawy_entries")) {
                return { results: [] as T[] };
              }
              if (sql.includes("FROM association_pool_rewards")) {
                return { results: [] as T[] };
              }
              if (sql.includes("FROM association_tahawy_review_holds")) {
                return { results: [{
                  order_id: "order-replay-reader",
                  canonical_product_id: "canonical-product",
                  amount_tahawy: "2500",
                  currency: "EGP",
                  rule_version: "commission-split-v2-50-20-20-10",
                  identity_verification_status: "unverified",
                  identity_verified_at: null,
                  reason: "canonical_identity_needs_review",
                  status: "held",
                  idempotency_key: "association-tahawy-review-hold:allocation-replay",
                }] as T[] };
              }
              if (sql.includes("FROM commission_reserves")) {
                return {
                  results: [{
                    amount_minor: 25,
                    reason: "held_for_review",
                    status: "reserved",
                  }] as T[],
                };
              }
              throw new Error("Unexpected replay query");
            },
          };
        },
      };
    },
  };
  const result = await loadAssociationRewardReplayRows(db, "order-replay-reader");
  expect(result.reviewHoldRows).toEqual([{
    order_id: "order-replay-reader",
    canonical_product_id: "canonical-product",
    amount_tahawy: "2500",
    currency: "EGP",
    rule_version: "commission-split-v2-50-20-20-10",
    identity_verification_status: "unverified",
    identity_verified_at: null,
    reason: "canonical_identity_needs_review",
    status: "held",
    idempotency_key: "association-tahawy-review-hold:allocation-replay",
  }]);
  expect(result.heldReserveRows).toEqual([{
    amount_minor: 25,
    reason: "held_for_review",
    status: "reserved",
  }]);
  expect(queries.some((sql) => sql.includes("bucket_key='association'"))).toBe(true);
  expect(queries.some((sql) => sql.includes("eligibility_snapshot"))).toBe(true);
});
