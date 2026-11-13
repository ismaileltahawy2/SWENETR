import { expect, test } from "bun:test";
import { listPublicCatalogOffers, type PublicCatalogOffer } from "../src/lib/commerce/catalog-queries";

test("public catalog query returns only the defined offer projection", async () => {
  const rows: PublicCatalogOffer[] = [{
    id: "offer-1",
    title: "Fixture offer",
    description: "Read-only fixture",
    category: "general",
    price_minor: 12500,
    currency: "EGP",
    currency_minor_digits: 2,
    stock: 4,
    status: "active",
    created_at: "2026-11-13 08:00:00",
  }];
  let sql = "";
  let allCalls = 0;
  const db = {
    prepare(statement: string) {
      sql = statement;
      return {
        async all<T>() {
          allCalls += 1;
          return { results: rows as T[] };
        },
      };
    },
  } as never;

  const result = await listPublicCatalogOffers(db);

  expect(allCalls).toBe(1);
  expect(result.products).toEqual(rows);
  expect(sql).toContain("status='active'");
  expect(sql).toContain("deleted_at IS NULL");
  expect(sql).toContain("LIMIT 60");
  expect(sql).not.toContain("UPDATE ");
  expect(sql).not.toContain("INSERT ");
  expect(sql).not.toContain("DELETE ");
});

test("public catalog query safely returns an empty list when D1 returns no results", async () => {
  const db = {
    prepare() {
      return {
        async all<T>() {
          return { results: null as T[] | null };
        },
      };
    },
  } as never;

  await expect(listPublicCatalogOffers(db)).resolves.toEqual({ products: [] });
});
