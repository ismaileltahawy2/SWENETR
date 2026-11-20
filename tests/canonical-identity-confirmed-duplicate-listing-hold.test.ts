import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0219_canonical_identity_confirmed_duplicate_listing_hold.sql"),
  "utf8",
);
const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
const catalog = readFileSync(join(import.meta.dir, "../src/lib/commerce/catalog-queries.ts"), "utf8");

test("latest unresolved duplicate identity adjudication is held from new product insertion", () => {
  expect(migration).toContain("canonical_product_identity_duplicate_review_queue");
  expect(migration).toContain("q.latest_adjudication_id IS NULL");
  expect(migration).toContain("q.outcome IN ('duplicate_confirmed','insufficient_evidence')");
  expect(migration).toContain("BEFORE INSERT ON products");
  expect(migration).toContain("trg_product_new_listing_requires_identity_admission");
});

test("identity reassignment to an unresolved duplicate identity is blocked", () => {
  expect(migration).toContain("BEFORE UPDATE OF canonical_product_id ON products");
  expect(migration).toContain("trg_product_identity_reassignment_requires_admission");
});

test("existing listings and historical orders are not automatically changed", () => {
  expect(migration).not.toMatch(/\bUPDATE\s+products\b/i);
  expect(migration).not.toMatch(/\bUPDATE\s+orders\b/i);
  expect(migration).not.toMatch(/\bDELETE\s+FROM\s+(?:products|orders)\b/i);
  expect(catalog).toContain("WHERE status='active' AND deleted_at IS NULL");
});

test("admin impact queue exposes both identities' new-listing admission state", () => {
  const start = api.indexOf("export const getCanonicalProductIdentityDuplicateImpactQueue");
  const end = api.indexOf("/** Records a separate review disposition", start);
  const handler = api.slice(start, end);
  expect(handler).toContain("canonical_product_identity_listing_admission");
  expect(handler).toContain("identity_a_new_listing_allowed");
  expect(handler).toContain("identity_b_new_listing_allowed");
});

test("unresolved identity review blocks new stockout route records", () => {
  const routeHold = readFileSync(
    join(import.meta.dir, "../migrations/0220_canonical_identity_duplicate_stockout_route_hold.sql"),
    "utf8",
  );
  expect(routeHold).toContain("BEFORE INSERT ON stockout_referral_routes");
  expect(routeHold).toContain("BEFORE INSERT ON stockout_route_chains");
  expect(routeHold).toContain("BEFORE INSERT ON stockout_route_hops");
  expect(routeHold).toContain("canonical_product_identity_listing_admission");
  expect(routeHold).not.toMatch(/\bUPDATE\s+(?:stockout_referral_routes|stockout_route_chains|stockout_route_hops|orders)\b/i);
});
