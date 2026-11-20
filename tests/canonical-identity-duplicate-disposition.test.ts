import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sql = readFileSync(
  join(import.meta.dir, "../migrations/0216_canonical_identity_duplicate_disposition_governance.sql"),
  "utf8",
);
const api = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");
const start = api.indexOf("export const recordCanonicalIdentityDuplicateDisposition");
const handler = api.slice(start);

test("case disposition requires latest adjudication and a distinct active reviewer", () => {
  expect(sql).toContain("canonical_identity_active_reviewers");
  expect(sql).toContain("ORDER BY latest.rowid DESC LIMIT 1");
  expect(sql).toContain("NEW.reviewer_user_id<>a.reviewer_user_id");
  expect(sql).toContain("NEW.reviewer_user_id<>c.submitted_by_user_id");
});

test("separate migration referral requires confirmed duplicate adjudication", () => {
  expect(sql).toContain("NEW.disposition<>'requires_separate_migration' OR a.outcome='duplicate_confirmed'");
  expect(handler).toContain('adjudication.outcome!=="duplicate_confirmed"');
});

test("disposition is append-only and cannot mutate commerce history", () => {
  expect(sql).toContain("BEFORE UPDATE ON canonical_product_identity_duplicate_dispositions");
  expect(sql).toContain("BEFORE DELETE ON canonical_product_identity_duplicate_dispositions");
  expect(handler).not.toMatch(/\b(?:UPDATE|DELETE)\s+(?:products|orders|canonical_product_identities)\b/i);
});

test("API reconciles an ambiguous insert acknowledgement by exact primary readback", () => {
  expect(handler).toContain("first-primary");
  expect(handler).toContain("The first-primary readback below");
  expect(handler).toContain("WHERE id=?");
  expect(handler).toContain("saved.rationale!==data.rationale");
});

test("one immutable disposition per adjudication makes retries idempotent", () => {
  const idempotencySql = readFileSync(
    join(import.meta.dir, "../migrations/0217_canonical_identity_duplicate_disposition_idempotency.sql"),
    "utf8",
  );
  expect(idempotencySql).toContain("CREATE UNIQUE INDEX IF NOT EXISTS");
  expect(idempotencySql).toContain("ON canonical_product_identity_duplicate_dispositions(adjudication_id)");
  expect(handler).toContain("ON CONFLICT(adjudication_id) DO NOTHING");
  expect(handler).toContain("WHERE adjudication_id=?");
  expect(handler).toContain("saved.rationale!==data.rationale");
});

test("a new adjudication invalidates the previous disposition in the case-state projection", () => {
  const scopeSql = readFileSync(
    join(import.meta.dir, "../migrations/0218_canonical_identity_disposition_latest_adjudication_scope.sql"),
    "utf8",
  );
  expect(scopeSql).toContain("DROP VIEW IF EXISTS canonical_product_identity_duplicate_case_state");
  expect(scopeSql).toContain("latest.adjudication_id=q.latest_adjudication_id");
});
