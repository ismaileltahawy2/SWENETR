import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { listPublicMerchantSummaries } from "../src/lib/commerce/public-merchant-queries";

test("public merchant directory exposes only merchants with active listings", async () => {
  const sqlite = new Database(":memory:");
  try {
    sqlite.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, full_name TEXT, email TEXT, role TEXT);
      CREATE TABLE products (
        id TEXT PRIMARY KEY, owner_id TEXT, status TEXT, deleted_at TEXT
      );
      INSERT INTO users VALUES
        ('merchant-a','Alpha Merchant','private-a@example.test','merchant'),
        ('merchant-b','Beta Merchant','private-b@example.test','merchant'),
        ('customer-a','Customer','customer@example.test','customer');
      INSERT INTO products VALUES
        ('active-a1','merchant-a','active',NULL),
        ('active-a2','merchant-a','active',NULL),
        ('paused-a','merchant-a','paused',NULL),
        ('deleted-b','merchant-b','active','2026-11-13 00:00:00'),
        ('customer-product','customer-a','active',NULL);
    `);

    const db = {
      prepare(sql: string) {
        return {
          async all<T>() {
            return { results: sqlite.query(sql).all() as unknown as T[] };
          },
        };
      },
    } as unknown as Parameters<typeof listPublicMerchantSummaries>[0];

    await expect(listPublicMerchantSummaries(db)).resolves.toEqual({
      merchants: [{ full_name: "Alpha Merchant", product_count: 2 }],
    });
  } finally {
    sqlite.close();
  }
});

test("public merchant directory returns an empty list when D1 has no rows", async () => {
  const db = {
    prepare() {
      return {
        async all<T>() {
          return { results: null as T[] | null };
        },
      };
    },
  } as unknown as Parameters<typeof listPublicMerchantSummaries>[0];

  await expect(listPublicMerchantSummaries(db)).resolves.toEqual({ merchants: [] });
});
