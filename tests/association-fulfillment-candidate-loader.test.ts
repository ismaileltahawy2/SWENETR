import { expect, test } from "bun:test";
import { loadAssociationFulfillmentCandidates } from "../src/lib/commerce/association-fulfillment-candidate-loader";

test("holds candidate discovery when a verified identity has no verification timestamp", async () => {
  const queries: string[] = [];
  const db = {
    prepare(sql: string) {
      queries.push(sql);
      return {
        bind() {
          return {
            async first<T>() {
              return { verification_status: "verified", verified_at: null } as T;
            },
            async all<T>() {
              return { results: [{ merchant_id: "merchant-a", product_id: "product-a" }] as T[] };
            },
          };
        },
      };
    },
  };
  const result = await loadAssociationFulfillmentCandidates(db, "canonical-product", "seller", "customer");
  expect(result.identity).toEqual({ verification_status: "verified", verified_at: null });
  expect(result.candidates).toEqual([]);
  expect(queries).toHaveLength(1);
});

test("holds candidate discovery when the verification timestamp is blank", async () => {
  const db = {
    prepare() {
      return {
        bind() {
          return {
            async first<T>() {
              return { verification_status: "verified", verified_at: "   " } as T;
            },
            async all<T>() {
              return { results: [] as T[] };
            },
          };
        },
      };
    },
  };
  const result = await loadAssociationFulfillmentCandidates(db, "canonical-product", "seller", "customer");
  expect(result.candidates).toEqual([]);
});

test("loads candidates only through a verified, timestamped canonical identity", async () => {
  const queries: string[] = [];
  const bindings: unknown[][] = [];
  const db = {
    prepare(sql: string) {
      queries.push(sql);
      return {
        bind(...values: unknown[]) {
          bindings.push(values);
          return {
            async first<T>() {
              return { verification_status: "verified", verified_at: "2026-10-25T00:00:00Z" } as T;
            },
            async all<T>() {
              return { results: [{ merchant_id: "merchant-a", product_id: "product-a" }] as T[] };
            },
          };
        },
      };
    },
  };
  const result = await loadAssociationFulfillmentCandidates(db, "canonical-product", "seller", "customer");
  expect(result.candidates).toEqual([{ merchant_id: "merchant-a", product_id: "product-a" }]);
  expect(queries[1]).toContain("c.verification_status='verified' AND c.verified_at IS NOT NULL");
  expect(queries[1]).toContain("p.stock>0");
  expect(queries[1]).toContain("p.owner_id<>? AND p.owner_id<>?");
  expect(queries[1]).toContain("length(trim(c.verified_at))>0");
  expect(bindings[1]).toEqual(["canonical-product", "seller", "customer"]);
});
