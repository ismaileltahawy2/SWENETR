import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0212_canonical_identity_duplicate_candidate_evidence.sql"),
  "utf8",
);
const source = readFileSync(
  join(import.meta.dir, "../src/lib/api/commerce.functions.ts"),
  "utf8",
);
const start = source.indexOf("export const submitCanonicalIdentityDuplicateCandidate");
const end = source.indexOf("\n  });", start);
const handler = source.slice(start, end + 6);

test("duplicate candidate evidence is ordered, unique, append-only and references existing identities", () => {
  expect(migration).toContain("canonical_product_identity_duplicate_candidates");
  expect(migration).toContain("REFERENCES canonical_product_identities(id)");
  expect(migration).toContain("CHECK(identity_a_id < identity_b_id)");
  expect(migration).toContain("UNIQUE(identity_a_id, identity_b_id)");
  expect(migration).toContain("BEFORE UPDATE");
  expect(migration).toContain("BEFORE DELETE");
});

test("only the configured reviewer can submit a duplicate suspicion", () => {
  expect(handler).toContain("SWENETR_ADMIN_USER_ID");
  expect(handler).toContain('withSession("first-primary")');
  expect(handler).toContain("actor.id !== configuredAdminId");
  expect(handler).toContain("firstIdentityId");
  expect(handler).toContain("secondIdentityId");
});

test("duplicate suspicion never merges or rewrites commerce references", () => {
  expect(handler).toContain("identity_a_id");
  expect(handler).toContain("identity_b_id");
  expect(handler).toContain("ON CONFLICT(identity_a_id,identity_b_id) DO NOTHING");
  expect(handler).not.toMatch(/\b(?:UPDATE|DELETE)\s+(?:products|orders|canonical_product_identities)\b/i);
  expect(handler).not.toContain("canonical_product_identities SET");
});

test("ambiguous insert acknowledgement is resolved by exact first-primary pair readback", () => {
  expect(handler).toContain("Continue to exact pair readback");
  expect(handler).toContain("WHERE identity_a_id=? AND identity_b_id=?");
  expect(handler).toContain("saved.submitted_by_user_id !== actor.id");
  expect(handler).toContain("saved.reason !== data.reason");
});
