import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/0399_stockout_referral_creation_leases.sql", import.meta.url), "utf8");
const routeApi = readFileSync(new URL("../src/lib/api/route.functions.ts", import.meta.url), "utf8");
const d1Harness = readFileSync(new URL("../scripts/test-d1-local.sh", import.meta.url), "utf8");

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
  expect(d1Harness).toContain('PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"');
  expect(d1Harness).toContain("ROUTE_CREATION_LEASE_SQL");
  expect(d1Harness).toContain("tests/stockout-route-creation-lease.test.ts");
  expect(d1Harness).toContain("tests/stockout-route-candidate-lifetime-cap.test.ts");
  expect(d1Harness).toContain("tests/pending-horizontal-eligibility-closed-episode.test.ts");
  expect(d1Harness).toContain("idx_stockout_referral_creation_leases_expiry");
});
