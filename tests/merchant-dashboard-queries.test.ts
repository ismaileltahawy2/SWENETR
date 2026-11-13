import { expect, test } from "bun:test";
import { getMerchantDashboardReadModel } from "../src/lib/commerce/merchant-dashboard-queries";

test("merchant dashboard projection scopes all three read queries to the authenticated merchant", async () => {
  const statements: string[] = [];
  const bindings: unknown[][] = [];
  const db = {
    prepare(sql: string) {
      statements.push(sql);
      return {
        bind(...values: unknown[]) {
          bindings.push(values);
          return this;
        },
        async all<T>() {
          return { results: [] as T[] };
        },
        async first<T>() {
          return { products: 2, orders: 3, pending: 1, salesMinor: 9000 } as T;
        },
      };
    },
  } as never;

  const result = await getMerchantDashboardReadModel(db, "merchant-42");

  expect(statements).toHaveLength(3);
  expect(bindings).toEqual([["merchant-42"], ["merchant-42"], ["merchant-42"]]);
  expect(statements[0]).toContain("p.owner_id=?");
  expect(statements[1]).toContain("orders.merchant_id=?");
  expect(statements[2]).toContain("products.owner_id=?");
  expect(result).toEqual({
    products: [],
    orders: [],
    stats: { products: 2, orders: 3, pending: 1, salesMinor: 9000 },
  });
});

test("merchant dashboard projection rejects an empty merchant scope before querying", async () => {
  let prepared = false;
  const db = { prepare() { prepared = true; throw new Error("must not query"); } } as never;
  await expect(getMerchantDashboardReadModel(db, " ")).rejects.toThrow("merchantId is required");
  expect(prepared).toBe(false);
});
