import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0215_canonical_identity_duplicate_impact_inventory.sql"),
  "utf8",
);
const source = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
const start = source.indexOf("export const getCanonicalProductIdentityDuplicateImpactQueue");
const handler = source.slice(start);

test("impact inventory reports both identity reference counts and latest adjudication", () => {
  expect(migration).toContain("canonical_product_identity_duplicate_impact");
  expect(migration).toContain("identity_a_product_reference_count");
  expect(migration).toContain("identity_a_order_reference_count");
  expect(migration).toContain("identity_b_product_reference_count");
  expect(migration).toContain("identity_b_order_reference_count");
  expect(migration).toContain("ORDER BY x.rowid DESC LIMIT 1");
});

test("queue endpoint is restricted to owner-admin or active independent reviewers", () => {
  expect(handler).toContain("SWENETR_ADMIN_USER_ID");
  expect(handler).toContain("canonical_identity_active_reviewers");
  expect(handler).toContain("first-primary");
  expect(handler).toContain("LIMIT 100");
});

test("impact queue excludes customer contact and address fields", () => {
  expect(handler).toContain("piiExcluded: true");
  expect(handler).not.toMatch(/customer_phone|customer_name|delivery_address|email/i);
  expect(handler).toContain("candidate_reason");
  expect(handler).toContain("latest_outcome");
});

test("impact queue includes latest case disposition and process summary", () => {
  expect(handler).toContain("canonical_product_identity_duplicate_case_state");
  expect(handler).toContain("latest_disposition_id");
  expect(handler).toContain("awaiting_disposition_count");
  expect(handler).toContain("migration_referral_count");
});
