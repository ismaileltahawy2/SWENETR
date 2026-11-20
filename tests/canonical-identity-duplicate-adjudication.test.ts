import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sql = readFileSync(
  join(import.meta.dir, "../migrations/0213_canonical_identity_duplicate_independent_adjudication.sql"),
  "utf8",
);

test("adjudication records require a distinct reviewer and controlled outcomes", () => {
  expect(sql).toContain("REFERENCES canonical_product_identity_duplicate_candidates(id)");
  expect(sql).toContain("'duplicate_confirmed','not_duplicate','insufficient_evidence'");
  expect(sql).toContain("candidate submitter cannot adjudicate their own suspicion");
  expect(sql).toContain("c.submitted_by_user_id=NEW.reviewer_user_id");
});

test("adjudication evidence is append-only", () => {
  expect(sql).toContain("BEFORE UPDATE ON canonical_product_identity_duplicate_adjudications");
  expect(sql).toContain("BEFORE DELETE ON canonical_product_identity_duplicate_adjudications");
});

test("review queue exposes latest adjudication without changing identity references", () => {
  expect(sql).toContain("canonical_product_identity_duplicate_review_queue");
  expect(sql).toContain("ORDER BY x.created_at DESC,x.id DESC LIMIT 1");
  expect(sql).not.toMatch(/\b(?:UPDATE|DELETE)\s+(?:products|orders|canonical_product_identities)\b/i);
});
