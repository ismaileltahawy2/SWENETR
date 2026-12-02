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
  const result = await loadAssociationFulfillmentCandidates(db, "canonical-product", "seller");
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
  const result = await loadAssociationFulfillmentCandidates(db, "canonical-product", "seller");
  expect(result.candidates).toEqual([]);
});

test("loads candidates only through a verified, timestamped canonical identity", async () => {
  const queries: string[] = [];
  const db = {
    prepare(sql: string) {
      queries.push(sql);
      return {
        bind() {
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
  const result = await loadAssociationFulfillmentCandidates(db, "canonical-product", "seller");
  expect(result.candidates).toEqual([{ merchant_id: "merchant-a", product_id: "product-a" }]);
  const candidateSql = queries[1];
  expect(candidateSql).toContain("c.verification_status='verified' AND c.verified_at IS NOT NULL");
  expect(candidateSql).toContain("length(trim(c.verified_at))>0");
  expect(candidateSql).toContain("JOIN merchant_association_memberships m ON m.merchant_id=p.owner_id AND m.status='active'");
  expect(candidateSql).toContain("p.canonical_product_id=? AND p.owner_id IS NOT NULL AND p.owner_id<>?");
  expect(candidateSql).toContain("p.status='active' AND p.deleted_at IS NULL AND p.stock>0");
  expect(candidateSql).toContain("completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3");
  expect(candidateSql).toContain("GROUP BY p.owner_id");
});
