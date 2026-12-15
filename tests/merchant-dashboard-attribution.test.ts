import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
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


test("merchant dashboard order list excludes orders whose product belongs to another merchant", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE products (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, title TEXT NOT NULL);
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL,
        merchant_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      INSERT INTO products (id, owner_id, title)
        VALUES ('p1', 'merchant-a', 'Merchant A product');
      INSERT INTO orders (id, product_id, merchant_id, created_at)
        VALUES
          ('valid-order', 'p1', 'merchant-a', '2026-10-23T00:00:00Z'),
          ('legacy-mismatch', 'p1', 'merchant-b', '2026-10-23T00:01:00Z');
    `);

    const rows = db.query(`
      SELECT orders.id, products.title AS product_title
      FROM orders
      JOIN products
        ON products.id=orders.product_id
        AND products.owner_id=orders.merchant_id
      WHERE orders.merchant_id=?
      ORDER BY orders.created_at DESC
      LIMIT 50
    `).all("merchant-b");

    expect(rows).toEqual([]);
    expect(db.query(`
      SELECT orders.id, products.title AS product_title
      FROM orders
      JOIN products
        ON products.id=orders.product_id
        AND products.owner_id=orders.merchant_id
      WHERE orders.merchant_id=?
      ORDER BY orders.created_at DESC
      LIMIT 50
    `).all("merchant-a")).toEqual([{ id: "valid-order", product_title: "Merchant A product" }]);
  } finally {
    db.close();
  }
});


test("merchant order read model exposes exact remaining TAHAWY seller commission and net", () => {
  const api = readFileSync(new URL("../src/lib/api/merchant-dashboard.functions.ts", import.meta.url), "utf8");
  const projection = readFileSync(new URL("../src/lib/commerce/merchant-order-payer-projection.ts", import.meta.url), "utf8");
  const dashboard = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");
  expect(api).toContain("remaining_total_commission_tahawy");
  expect(api).toContain("remaining_seller_commission_tahawy");
  expect(api).toContain("remaining_seller_net_tahawy");
  expect(api).toContain("orders.commission_payer_tahawy_rule_version IS NULL");
  expect(projection).toContain("BigInt(row.remaining_total_minor)");
  expect(projection).toContain("buyer_commission_minor: null");
  expect(projection).toContain("seller_commission_minor: null");
  expect(projection).toContain("buyer_payable_total_minor: null");
  expect(projection).toContain("seller_net_minor: null");
  expect(projection).toContain("const clearExactProjection");
  expect(projection).toContain("return { ...masked, ...clearExactProjection }");
  expect(dashboard).toContain("formatTahawyCurrencyAmount");
  expect(dashboard).toContain("حصة البائع الدقيقة 1.25%");
});

test("merchant dashboard aggregate and correlated reads require verified-IP throttling", () => {
  const api = readFileSync(new URL("../src/lib/api/merchant-dashboard.functions.ts", import.meta.url), "utf8");
  const start = api.indexOf("export const getMerchantDashboard");
  const handler = api.slice(start);
  const auth = handler.indexOf('user.role !== "merchant"');
  const limiter = handler.indexOf('digestKey("merchant-dashboard-read:" + user.id + ":" + ip)');
  const queryBatch = handler.indexOf("const [products, orders, stats] = await Promise.all([");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("requestIp()");
  expect(handler).toContain("incrementRateLimit(db, rateKey)");
  expect(handler).toContain("requestCount > 60");
  expect(handler).toContain("LIMIT 50");
  expect(auth).toBeGreaterThanOrEqual(0);
  expect(limiter).toBeGreaterThan(auth);
  expect(queryBatch).toBeGreaterThan(limiter);
  expect(handler).toContain("COUNT(orders.id) AS orders");
  expect(handler).toContain("CASE WHEN json_valid(c.canonical_key) THEN json_extract(c.canonical_key,'$[2]') END");
});


test("merchant dashboard does not present failed or partial D1 reads as empty business data", () => {
  const api = readFileSync(new URL("../src/lib/api/merchant-dashboard.functions.ts", import.meta.url), "utf8");
  const dashboard = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");
  expect(api).toContain("products.success !== true");
  expect(api).toContain("orders.success !== true");
  expect(api).toContain("readError:true as const");
  expect(dashboard).toContain("if (d.readError)");
  expect(dashboard).toContain("أوقفنا عرض النتائج بدل إظهار أرقام ناقصة");
});
