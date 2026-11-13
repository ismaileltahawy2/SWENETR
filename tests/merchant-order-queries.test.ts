import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { listMerchantOrders } from "../src/lib/commerce/merchant-order-queries";

test("merchant order query isolates the merchant and omits customer contact fields", async () => {
  const sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE products (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, title TEXT NOT NULL);
    CREATE TABLE orders (
      id TEXT PRIMARY KEY, product_id TEXT NOT NULL, merchant_id TEXT NOT NULL,
      customer_name TEXT, customer_phone TEXT, delivery_address TEXT,
      quantity INTEGER, unit_price_minor INTEGER, total_minor INTEGER,
      currency TEXT, currency_minor_digits INTEGER, status TEXT, created_at TEXT
    );
  `);
  sqlite.query("INSERT INTO products VALUES (?,?,?)").run("p1", "merchant-1", "Merchant one product");
  sqlite.query("INSERT INTO products VALUES (?,?,?)").run("p2", "merchant-2", "Merchant two product");
  sqlite.query("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("o-own", "p1", "merchant-1", "Customer private", "01000000000", "Private address", 2, 1200, 2400, "EGP", 2, "pending", "2026-11-13 12:00:00");
  sqlite.query("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("o-other", "p2", "merchant-2", "Other customer", "01111111111", "Other address", 1, 9000, 9000, "USD", 2, "fulfilled", "2026-11-13 13:00:00");
  // A mismatched product ownership row must not leak into the merchant read model.
  sqlite.query("INSERT INTO orders VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("o-mismatch", "p2", "merchant-1", "Mismatch", "01222222222", "Mismatch address", 1, 1, 1, "EGP", 2, "pending", "2026-11-13 14:00:00");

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
    const result = await listMerchantOrders(adapter, "merchant-1");
    expect(result.orders).toEqual([{
      id: "o-own", product_title: "Merchant one product", quantity: 2,
      unit_price_minor: 1200, total_minor: 2400, currency: "EGP",
      currency_minor_digits: 2, status: "pending", created_at: "2026-11-13 12:00:00",
    }]);
    expect(JSON.stringify(result)).not.toContain("Customer private");
    expect(JSON.stringify(result)).not.toContain("01000000000");
    expect(JSON.stringify(result)).not.toContain("Private address");
    expect(JSON.stringify(result)).not.toContain("o-mismatch");
  } finally {
    sqlite.close();
  }
});

test("merchant order query rejects missing ownership scope before database access", async () => {
  let queried = false;
  const db = { prepare() { queried = true; throw new Error("must not query"); } } as never;
  await expect(listMerchantOrders(db, "")).rejects.toThrow("merchantId is required");
  expect(queried).toBe(false);
});
