import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { listMerchantInventory } from "../src/lib/commerce/merchant-inventory-queries";

test("merchant inventory query returns only non-deleted listings owned by the requested merchant", async () => {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, owner_id TEXT, title TEXT, category TEXT,
      price_minor INTEGER, currency TEXT, currency_minor_digits INTEGER,
      stock INTEGER, status TEXT, created_at TEXT, deleted_at TEXT,
      description TEXT, canonical_product_id TEXT
    );
  `);
  sqlite.query("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("p-own-new", "merchant-1", "Own newest", "electronics", 25000, "EGP", 2, 3, "active", "2026-11-13 10:00:00", null, "private description", "canonical-1");
  sqlite.query("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("p-own-old", "merchant-1", "Own older", "home", 5000, "EGP", 2, 8, "paused", "2026-11-12 10:00:00", null, "private description", "canonical-2");
  sqlite.query("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("p-other", "merchant-2", "Other merchant", "electronics", 90000, "USD", 2, 1, "active", "2026-11-13 11:00:00", null, "other private", "canonical-3");
  sqlite.query("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("p-deleted", "merchant-1", "Deleted", "electronics", 100, "EGP", 2, 0, "active", "2026-11-13 12:00:00", "2026-11-13 12:30:00", "deleted", "canonical-4");

  const adapter = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            async all<T>() {
              return { results: sqlite.query(sql).all(...values) as unknown as T[] };
            },
          };
        },
      };
    },
  } as never;

  try {
    const result = await listMerchantInventory(adapter, "merchant-1");
    expect(result.products).toEqual([
      { id: "p-own-new", title: "Own newest", category: "electronics", price_minor: 25000, currency: "EGP", currency_minor_digits: 2, stock: 3, status: "active" },
      { id: "p-own-old", title: "Own older", category: "home", price_minor: 5000, currency: "EGP", currency_minor_digits: 2, stock: 8, status: "paused" },
    ]);
    expect(JSON.stringify(result)).not.toContain("private description");
    expect(JSON.stringify(result)).not.toContain("canonical-");
  } finally {
    sqlite.close();
  }
});

test("merchant inventory query rejects missing ownership scope before database access", async () => {
  let queried = false;
  const db = { prepare() { queried = true; throw new Error("must not query"); } } as never;
  await expect(listMerchantInventory(db, "  ")).rejects.toThrow("merchantId is required");
  expect(queried).toBe(false);
});
