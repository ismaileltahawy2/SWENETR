import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";

test("merchant dashboard metrics exclude orders attributed to a different merchant", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE products (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        status TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL,
        merchant_id TEXT NOT NULL,
        status TEXT NOT NULL,
        total_minor INTEGER NOT NULL
      );
      INSERT INTO products (id, owner_id, status, deleted_at)
        VALUES ('p1', 'merchant-a', 'active', NULL);
      INSERT INTO orders (id, product_id, merchant_id, status, total_minor)
        VALUES
          ('valid-sale', 'p1', 'merchant-a', 'fulfilled', 1000),
          ('legacy-mismatch', 'p1', 'merchant-b', 'fulfilled', 9000),
          ('valid-pending', 'p1', 'merchant-a', 'pending', 500);
    `);

    const stats = db.query(`
      SELECT
        COUNT(DISTINCT CASE WHEN products.status='active' AND products.deleted_at IS NULL THEN products.id END) AS products,
        COUNT(orders.id) AS orders,
        SUM(CASE WHEN orders.status='pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN orders.status='fulfilled' THEN orders.total_minor ELSE 0 END) AS salesMinor
      FROM products
      LEFT JOIN orders
        ON orders.product_id=products.id
        AND orders.merchant_id=products.owner_id
      WHERE products.owner_id=?
    `).get("merchant-a") as { products: number; orders: number; pending: number; salesMinor: number };

    expect(stats).toEqual({ products: 1, orders: 2, pending: 1, salesMinor: 1000 });
  } finally {
    db.close();
  }
});
