import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const routeApi = readFileSync(
  new URL("../src/lib/api/route.functions.ts", import.meta.url),
  "utf8",
);

function candidateOriginQuery() {
  const start = routeApi.indexOf("export const listStockoutReferralCandidates");
  const end = routeApi.indexOf("export const listMyStockoutReferrals", start);
  const branch = routeApi.slice(start, end);
  const match = branch.match(
    /const origin = await db\.prepare\(\s*[\x60]([\s\S]*?)[\x60]\s*,?\s*\)\.bind\(data\.originalProductId,actor\.id\)/,
  );
  if (!match) throw new Error("Could not locate the candidate endpoint origin query.");
  return match[1];
}

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, title TEXT NOT NULL,
      price_minor INTEGER NOT NULL, currency TEXT NOT NULL,
      currency_minor_unit_precision INTEGER NOT NULL,
      currency_definition_version_id TEXT NOT NULL, stock INTEGER NOT NULL,
      status TEXT NOT NULL, deleted_at TEXT, canonical_product_id TEXT,
      created_at TEXT NOT NULL DEFAULT '2026-01-01'
    );
    CREATE TABLE currency_definition_registry_current (
      currency_code TEXT NOT NULL, registry_status TEXT NOT NULL,
      definition_version_id TEXT NOT NULL
    );
    CREATE TABLE canonical_product_identities (
      id TEXT PRIMARY KEY, verification_status TEXT NOT NULL,
      canonical_key TEXT NOT NULL
    );
    CREATE TABLE orders (
      merchant_id TEXT NOT NULL, status TEXT NOT NULL,
      canonical_product_id TEXT NOT NULL
    );
    CREATE TABLE merchant_product_stockout_episodes (
      id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL,
      canonical_product_id TEXT NOT NULL, status TEXT NOT NULL
    );
    CREATE TABLE stockout_referral_routes (
      id TEXT PRIMARY KEY, original_product_id TEXT NOT NULL,
      stockout_episode_id TEXT NOT NULL, receiving_merchant_id TEXT NOT NULL,
      attempt_no INTEGER NOT NULL, UNIQUE(original_product_id,attempt_no)
    );
    CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL);
    INSERT INTO currency_definition_registry_current VALUES ('EGP','active','egp-v1');
    INSERT INTO canonical_product_identities
      VALUES ('canonical-1','verified','["maker","model","2025"]');
    INSERT INTO products
      (id,owner_id,title,price_minor,currency,currency_minor_unit_precision,
       currency_definition_version_id,stock,status,deleted_at,canonical_product_id)
    VALUES
      ('origin','merchant-a','Origin',1000,'EGP',2,'egp-v1',0,'active',NULL,'canonical-1'),
      ('receiver','merchant-z','Receiver',1000,'EGP',2,'egp-v1',5,'active',NULL,'canonical-1');
    INSERT INTO users VALUES ('merchant-z','merchant');
    INSERT INTO merchant_product_stockout_episodes VALUES
      ('episode-old','merchant-a','canonical-1','closed'),
      ('episode-current','merchant-a','canonical-1','open');
    INSERT INTO orders (merchant_id,status,canonical_product_id) VALUES
      ('merchant-a','fulfilled','canonical-1'),
      ('merchant-a','fulfilled','canonical-1'),
      ('merchant-a','fulfilled','canonical-1');
    INSERT INTO stockout_referral_routes
      (id,original_product_id,stockout_episode_id,receiving_merchant_id,attempt_no) VALUES
      ('old-1','origin','episode-old','merchant-b',1),
      ('old-2','origin','episode-old','merchant-c',2);
  `);
  return db;
}

test("candidate enumeration keeps lifetime attempts after the listing enters a later episode", () => {
  const db = createDatabase();
  try {
    const origin = db.query(candidateOriginQuery()).get("origin", "merchant-a") as {
      fulfilled_sales: number;
      route_count: number;
      open_stockout_episode_count: number;
    };
    expect(origin.fulfilled_sales).toBe(3);
    expect(origin.route_count).toBe(2);
    expect(origin.open_stockout_episode_count).toBe(1);
    expect(origin.route_count < 3).toBe(true);

    db.query(
      "INSERT INTO stockout_referral_routes (id,original_product_id,stockout_episode_id,receiving_merchant_id,attempt_no) VALUES ('current-3','origin','episode-current','merchant-g',3)",
    ).run();
    const terminal = db.query(candidateOriginQuery()).get("origin", "merchant-a") as {
      route_count: number;
    };
    expect(terminal.route_count).toBe(3);
    expect(terminal.route_count >= 3).toBe(true);
  } finally {
    db.close();
  }
});

test("candidate eligibility fails closed on malformed aggregate evidence", () => {
  const start = routeApi.indexOf("export const listStockoutReferralCandidates");
  const end = routeApi.indexOf("export const listMyStockoutReferrals", start);
  const handler = routeApi.slice(start, end);
  expect(handler).toContain("Number.isSafeInteger(origin.fulfilled_sales)");
  expect(handler).toContain("Number.isSafeInteger(origin.route_count)");
  expect(handler).toContain("Number.isSafeInteger(origin.merchant_product_stock)");
  expect(handler).toContain("Number.isSafeInteger(origin.open_stockout_episode_count)");
});
