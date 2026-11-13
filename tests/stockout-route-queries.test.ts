import { expect, test } from "bun:test";
import { listPublicStockoutRouteOptions } from "../src/lib/commerce/stockout-route-queries";

test("public stockout route read model returns only the database projection", async () => {
  const route = {
    route_id: "route-1",
    receiving_product_id: "product-2",
    original_product_title: "Canonical product",
    original_merchant_name: "Origin merchant",
    attempt_no: 2,
  };
  let capturedSql = "";
  const db = {
    prepare(sql: string) {
      capturedSql = sql;
      return {
        async all<T>() {
          return { results: [route as unknown as T] };
        },
      };
    },
  } as unknown as Parameters<typeof listPublicStockoutRouteOptions>[0];

  const result = await listPublicStockoutRouteOptions(db);

  expect(result).toEqual({ routes: [route] });
  expect(capturedSql).toContain("JOIN stockout_route_legacy_hop_links l");
  expect(capturedSql).toContain("h.sequence_no BETWEEN 1 AND 3");
});

test("public stockout route read model returns an empty list when no eligible routes exist", async () => {
  const db = {
    prepare() {
      return {
        async all<T>() {
          return { results: null as T[] | null };
        },
      };
    },
  } as unknown as Parameters<typeof listPublicStockoutRouteOptions>[0];

  expect(await listPublicStockoutRouteOptions(db)).toEqual({ routes: [] });
});
