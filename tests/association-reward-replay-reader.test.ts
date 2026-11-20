import { expect, test } from "bun:test";
import { loadAssociationRewardReplayRows } from "../src/lib/commerce/association-reward-replay-reader";

test("loads Association held-for-review reserve evidence alongside the three replay ledgers", async () => {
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
  expect(result.heldReserveRows).toEqual([{
    amount_minor: 25,
    reason: "held_for_review",
    status: "reserved",
  }]);
  expect(queries.some((sql) => sql.includes("bucket_key='association'"))).toBe(true);
  expect(queries.some((sql) => sql.includes("eligibility_snapshot"))).toBe(true);
});
