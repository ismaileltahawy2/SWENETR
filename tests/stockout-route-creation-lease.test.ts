import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/0399_stockout_referral_creation_leases.sql", import.meta.url), "utf8");
const routeApi = readFileSync(new URL("../src/lib/api/route.functions.ts", import.meta.url), "utf8");
const d1Harness = readFileSync(new URL("../scripts/test-d1-local.sh", import.meta.url), "utf8");

function routeInsertSql() {
  const handlerStart = routeApi.indexOf("export const createStockoutReferral");
  const statementsStart = routeApi.indexOf("const statements = [", handlerStart);
  const sqlStart = routeApi.indexOf("`INSERT INTO stockout_referral_routes", statementsStart);
  const sqlEnd = routeApi.indexOf("`,\n        ).bind(", sqlStart);
  if (handlerStart < 0 || statementsStart < 0 || sqlStart < 0 || sqlEnd < 0) {
    throw new Error("Could not locate the route insert statement in the createStockoutReferral handler.");
  }
  return routeApi.slice(sqlStart + 1, sqlEnd);
}

function createRouteInsertDatabase() {
  const db = createLeaseDatabase();
  db.exec(`
    ALTER TABLE products ADD COLUMN owner_id TEXT;
    ALTER TABLE products ADD COLUMN currency TEXT;
    ALTER TABLE products ADD COLUMN currency_definition_version_id TEXT;
    UPDATE products SET owner_id='merchant-a',currency='EGP',currency_definition_version_id='egp-v1'
      WHERE id='origin';
    INSERT INTO products (id,owner_id,currency,currency_definition_version_id)
      VALUES ('receiver','merchant-b','EGP','egp-v1');
    CREATE TABLE currency_definition_registry_current (
      currency_code TEXT NOT NULL,registry_status TEXT NOT NULL,definition_version_id TEXT NOT NULL
    );
    INSERT INTO currency_definition_registry_current
      VALUES ('EGP','active','egp-v1');
    CREATE TABLE stockout_referral_routes (
      id TEXT PRIMARY KEY,original_product_id TEXT NOT NULL,original_merchant_id TEXT NOT NULL,
      receiving_product_id TEXT NOT NULL,receiving_merchant_id TEXT NOT NULL,
      canonical_product_id TEXT NOT NULL,manufacturing_year TEXT NOT NULL,
      confirmed_fulfilled_sales INTEGER NOT NULL,identity_verified INTEGER NOT NULL,
      original_stock_at_route INTEGER NOT NULL,attempt_no INTEGER NOT NULL,
      idempotency_key TEXT NOT NULL,stockout_episode_id TEXT NOT NULL
    );
  `);
  return db;
}

function createLeaseDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  db.exec("CREATE TABLE products (id TEXT PRIMARY KEY)");
  db.exec("CREATE TABLE merchant_product_stockout_episodes (id TEXT PRIMARY KEY)");
  db.exec("INSERT INTO products (id) VALUES ('origin')");
  db.exec("INSERT INTO merchant_product_stockout_episodes (id) VALUES ('episode')");
  db.exec(migration);
  return db;
}

test("stockout referral creation lease permits one active owner per original listing", () => {
  const db = createLeaseDatabase();
  db.prepare("INSERT INTO stockout_referral_creation_leases (original_product_id,stockout_episode_id,lease_token,expires_at) VALUES (?,?,?,unixepoch()+120)")
    .run("origin", "episode", "lease-one");
  expect(() => db.prepare("INSERT INTO stockout_referral_creation_leases (original_product_id,stockout_episode_id,lease_token,expires_at) VALUES (?,?,?,unixepoch()+120)")
    .run("origin", "episode", "lease-two")).toThrow();
  expect(db.prepare("SELECT lease_token FROM stockout_referral_creation_leases WHERE original_product_id=?")
    .get("origin")).toEqual({ lease_token: "lease-one" });
  db.close();
});

test("one original listing cannot hold separate leases across different stockout episodes", () => {
  const db = createLeaseDatabase();
  db.query("INSERT INTO merchant_product_stockout_episodes (id) VALUES ('episode-next')").run();
  db.prepare("INSERT INTO stockout_referral_creation_leases (original_product_id,stockout_episode_id,lease_token,expires_at) VALUES (?,?,?,unixepoch()+120)")
    .run("origin", "episode", "lease-episode-one");
  expect(() => db.prepare("INSERT INTO stockout_referral_creation_leases (original_product_id,stockout_episode_id,lease_token,expires_at) VALUES (?,?,?,unixepoch()+120)")
    .run("origin", "episode-next", "lease-episode-next")).toThrow();
  expect(db.prepare("SELECT stockout_episode_id,lease_token FROM stockout_referral_creation_leases WHERE original_product_id=?")
    .get("origin")).toEqual({stockout_episode_id:"episode",lease_token:"lease-episode-one"});
  db.close();
});

test("expired route-creation lease can be reclaimed across episodes and stale cleanup cannot release the new owner", () => {
  const db = createLeaseDatabase();
  db.query("INSERT INTO merchant_product_stockout_episodes (id) VALUES ('episode-next')").run();
  db.prepare("INSERT INTO stockout_referral_creation_leases (original_product_id,stockout_episode_id,lease_token,expires_at) VALUES (?,?,?,unixepoch()-1)")
    .run("origin", "episode", "expired-lease");
  db.prepare("DELETE FROM stockout_referral_creation_leases WHERE original_product_id=? AND expires_at<=unixepoch()")
    .run("origin");
  db.prepare("INSERT INTO stockout_referral_creation_leases (original_product_id,stockout_episode_id,lease_token,expires_at) VALUES (?,?,?,unixepoch()+120)")
    .run("origin", "episode-next", "replacement-lease");
  const staleRelease = db.prepare("DELETE FROM stockout_referral_creation_leases WHERE original_product_id=? AND stockout_episode_id=? AND lease_token=?")
    .run("origin", "episode", "expired-lease");
  expect(staleRelease.changes).toBe(0);
  expect(db.prepare("SELECT stockout_episode_id,lease_token FROM stockout_referral_creation_leases WHERE original_product_id=?")
    .get("origin")).toEqual({stockout_episode_id:"episode-next",lease_token:"replacement-lease"});
  db.close();
});

test("route INSERT rejects expired and superseded lease owners at the database write boundary", () => {
  const db = createRouteInsertDatabase();
  try {
    const statement = db.prepare(routeInsertSql());
    const run = (routeId: string, leaseToken: string) => statement.run(
      routeId,"origin","merchant-a","receiver","merchant-b","canonical-a","2025",3,
      1,"route-key-"+routeId,"episode","origin","merchant-a","receiver","merchant-b",
      "origin","episode",leaseToken,
    );

    db.prepare(
      "INSERT INTO stockout_referral_creation_leases (original_product_id,stockout_episode_id,lease_token,expires_at) VALUES (?,?,?,unixepoch()-1)",
    ).run("origin","episode","expired-owner");
    expect(run("expired-route","expired-owner").changes).toBe(0);
    expect(db.query("SELECT COUNT(*) AS count FROM stockout_referral_routes").get())
      .toEqual({count:0});

    db.prepare("DELETE FROM stockout_referral_creation_leases WHERE original_product_id=? AND expires_at<=unixepoch()")
      .run("origin");
    db.prepare(
      "INSERT INTO stockout_referral_creation_leases (original_product_id,stockout_episode_id,lease_token,expires_at) VALUES (?,?,?,unixepoch()+120)",
    ).run("origin","episode","current-owner");

    expect(run("stale-route","expired-owner").changes).toBe(0);
    expect(run("current-route","current-owner").changes).toBe(1);
    expect(db.query("SELECT id,attempt_no FROM stockout_referral_routes").get())
      .toEqual({id:"current-route",attempt_no:1});
  } finally {
    db.close();
  }
});

test("HTTP route creation claims its listing lease before receiver/attempt preflight and releases only its token", () => {
  expect(migration).toContain("PRIMARY KEY (original_product_id)");
  expect(migration).not.toContain("PRIMARY KEY (original_product_id, stockout_episode_id)");
  const start = routeApi.indexOf("export const createStockoutReferral");
  const end = routeApi.indexOf("export const startStockoutRouteJourney", start);
  const handler = routeApi.slice(start, end);
  const originValidation = handler.indexOf("origin.open_stockout_episode_count !== 1");
  const leaseClaim = handler.indexOf("INSERT INTO stockout_referral_creation_leases");
  const receiverRead = handler.indexOf("const receiver = await db.prepare");
  const attemptRead = handler.indexOf("const previous = await db.prepare");
  const release = handler.indexOf("DELETE FROM stockout_referral_creation_leases WHERE original_product_id=? AND stockout_episode_id=? AND lease_token=?");
  expect(originValidation).toBeGreaterThanOrEqual(0);
  expect(leaseClaim).toBeGreaterThan(originValidation);
  expect(receiverRead).toBeGreaterThan(leaseClaim);
  expect(attemptRead).toBeGreaterThan(receiverRead);
  expect(release).toBeGreaterThan(attemptRead);
  expect(handler).toContain("DELETE FROM stockout_referral_creation_leases WHERE original_product_id=? AND expires_at<=unixepoch()");
  expect(handler).not.toContain("DELETE FROM stockout_referral_creation_leases WHERE original_product_id=? AND stockout_episode_id=? AND expires_at<=unixepoch()");
  expect(handler).toContain("unixepoch()+120");
  expect(handler).toContain("finally {");
  expect(handler).toContain("leaseClaim.meta?.changes ?? 0");
  expect(handler).toContain("if (!previous || !Number.isSafeInteger(previous.count) || previous.count < 0 || previous.count >= 3)");
  expect(handler).toContain("const attemptNo = previous.count + 1;");
  expect(handler).toContain("Number.isSafeInteger(origin.fulfilled_sales)");
  expect(handler).toContain("Number.isSafeInteger(origin.open_order_count)");
  expect(handler).toContain("Number.isSafeInteger(origin.merchant_product_stock)");
  expect(handler).toContain("Number.isSafeInteger(origin.open_stockout_episode_count)");
  expect(handler).toContain("origin.open_stockout_episode_id.trim() !== origin.open_stockout_episode_id");
  const appendStart = routeApi.indexOf("export const appendStockoutRouteJourneyHop");
  const appendHandler = routeApi.slice(appendStart);
  expect(appendHandler).toContain("Number.isSafeInteger(source.fulfilled_sales)");
  expect(appendHandler).toContain("Number.isSafeInteger(route.receiving_stock)");
  expect(handler).not.toContain("(previous?.count ?? 0) + 1");
  const routeInsertStart = handler.indexOf("INSERT INTO stockout_referral_routes");
  const routeInsertEnd = handler.indexOf('db.prepare(\n          "INSERT INTO user_notifications', routeInsertStart);
  const routeInsert = handler.slice(routeInsertStart, routeInsertEnd);
  expect(routeInsert).toContain("FROM stockout_referral_creation_leases lease");
  expect(routeInsert).toContain("lease.original_product_id=?");
  expect(routeInsert).toContain("lease.stockout_episode_id=?");
  expect(routeInsert).toContain("lease.lease_token=?");
  expect(routeInsert).toContain("lease.expires_at>unixepoch()");
  expect(routeInsert).toContain("activeLease.originalProductId");
  expect(routeInsert).toContain("activeLease.stockoutEpisodeId");
  expect(routeInsert).toContain("activeLease.leaseToken");
  expect(d1Harness).toContain('PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"');
  expect(d1Harness).toContain("ROUTE_CREATION_LEASE_SQL");
  expect(d1Harness).toContain("tests/stockout-route-creation-lease.test.ts");
  expect(d1Harness).toContain("tests/stockout-route-candidate-lifetime-cap.test.ts");
  expect(d1Harness).toContain("tests/pending-horizontal-eligibility-closed-episode.test.ts");
  expect(d1Harness).toContain("idx_stockout_referral_creation_leases_expiry");
});
