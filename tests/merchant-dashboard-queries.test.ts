import { expect, test } from "bun:test";
import { getMerchantDashboardReadModel } from "../src/lib/commerce/merchant-dashboard-queries";

test("merchant dashboard projection scopes all four read queries and separates fulfilled sales by currency precision", async () => {
  const statements: string[] = [];
  const allResults: unknown[][] = [[], [], [{ currency: "EGP", currency_minor_digits: 2, salesMinor: 9000 }, { currency: "JPY", currency_minor_digits: 0, salesMinor: 1200 }]];
  let allIndex = 0;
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
          const rows = allResults[allIndex++] ?? [];
          return { results: rows as T[] };
        },
        async first<T>() {
          return { products: 2, orders: 3, pending: 1 } as T;
        },
      };
    },
  } as never;

  const result = await getMerchantDashboardReadModel(db, "merchant-42");

  expect(statements).toHaveLength(4);
  expect(bindings).toEqual([["merchant-42"], ["merchant-42"], ["merchant-42"], ["merchant-42"]]);
  expect(statements[0]).toContain("p.owner_id=?");
  expect(statements[0]).toContain("p.currency_minor_digits");
  expect(statements[0]).toContain("o.merchant_id=p.owner_id AND o.canonical_product_id=p.canonical_product_id AND o.status='fulfilled'");
  expect(statements[0]).toContain("CASE WHEN p.canonical_product_id IS NOT NULL");
  expect(statements[1]).toContain("orders.merchant_id=?");
  expect(statements[2]).toContain("products.owner_id=?");
  expect(statements[3]).toContain("GROUP BY currency,currency_minor_digits");
  expect(statements[2]).not.toContain("salesMinor");
  expect(result).toEqual({
    products: [],
    orders: [],
    stats: { products: 2, orders: 3, pending: 1, salesByCurrency: [{ currency: "EGP", currency_minor_digits: 2, salesMinor: 9000 }, { currency: "JPY", currency_minor_digits: 0, salesMinor: 1200 }] },
  });
});

test("merchant dashboard projection rejects an empty merchant scope before querying", async () => {
  let prepared = false;
  const db = { prepare() { prepared = true; throw new Error("must not query"); } } as never;
  await expect(getMerchantDashboardReadModel(db, " ")).rejects.toThrow("merchantId is required");
  expect(prepared).toBe(false);
});
