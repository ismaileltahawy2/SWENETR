import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { getPublicPlatformStats } from "../src/lib/commerce/public-stats-queries";

test("public platform stats return aggregate counts without exposing records", async () => {
  const sqlite = new Database(":memory:");
  try {
    sqlite.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY);
      CREATE TABLE products (id TEXT PRIMARY KEY, status TEXT, deleted_at TEXT);
      CREATE TABLE orders (id TEXT PRIMARY KEY, status TEXT);
      INSERT INTO users VALUES ('u1'),('u2'),('u3');
      INSERT INTO products VALUES
        ('p1','active',NULL),('p2','active',NULL),
        ('p3','paused',NULL),('p4','active','2026-11-13 00:00:00');
      INSERT INTO orders VALUES
        ('o1','fulfilled'),('o2','pending'),('o3','cancelled');
    `);

    const db = {
      prepare(sql: string) {
        return {
          async first<T>() {
            return sqlite.query(sql).get() as T | null;
          },
        };
      },
    } as unknown as Parameters<typeof getPublicPlatformStats>[0];

    await expect(getPublicPlatformStats(db)).resolves.toEqual({
      registrations: 3,
      products: 2,
      orders: 3,
      completed: 1,
    });
  } finally {
    sqlite.close();
  }
});

test("public platform stats default missing aggregate row fields to zero", async () => {
  const db = {
    prepare() {
      return {
        async first<T>() {
          return null as T | null;
        },
      };
    },
  } as unknown as Parameters<typeof getPublicPlatformStats>[0];

  await expect(getPublicPlatformStats(db)).resolves.toEqual({
    registrations: 0, products: 0, orders: 0, completed: 0,
  });
});
