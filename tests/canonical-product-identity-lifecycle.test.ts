import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0211_canonical_product_identity_lifecycle_guards.sql"),
  "utf8",
);

test("canonical identity specification changes are rejected at the database boundary", () => {
  expect(migration).toContain("trg_canonical_identity_specification_immutable");
  expect(migration).toContain("BEFORE UPDATE OF brand, model, variant, capacity_spec, memory_spec, color");
  expect(migration).toContain("condition, region_version, barcode, canonical_key");
  expect(migration).toContain("create a new identity");
});

test("referenced canonical identities cannot be physically deleted", () => {
  expect(migration).toContain("trg_canonical_identity_referenced_no_delete");
  expect(migration).toContain("products WHERE canonical_product_id = OLD.id");
  expect(migration).toContain("orders WHERE canonical_product_id = OLD.id");
  expect(migration).toContain("canonical_product_identity_events WHERE canonical_product_id = OLD.id");
});

test("lifecycle view distinguishes orphaned rows from listing and historical references", () => {
  expect(migration).toContain("canonical_product_identity_lifecycle");
  expect(migration).toContain("product_reference_count");
  expect(migration).toContain("order_reference_count");
  expect(migration).toContain("review_event_count");
  expect(migration).toContain("historically_referenced");
  expect(migration).toContain("listing_referenced");
  expect(migration).toContain("reviewed_unreferenced");
  expect(migration).toContain("orphaned_unreferenced");
  expect(migration).not.toMatch(/DELETE\s+FROM\s+canonical_product_identities/i);
});
