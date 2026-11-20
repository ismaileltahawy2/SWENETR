import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0214_canonical_identity_reviewer_authorization.sql"),
  "utf8",
);
const source = readFileSync(join(import.meta.dir, "../src/lib/api/commerce.functions.ts"), "utf8");

function bodyOf(name: string) {
  const start = source.indexOf(`export const ${name}`);
  const next = source.indexOf("\nexport const ", start + 1);
  return source.slice(start, next < 0 ? source.length : next);
}

test("reviewer authorization is append-only and latest action controls current authority", () => {
  expect(migration).toContain("canonical_identity_reviewer_authorization_events");
  expect(migration).toContain("reviewer_user_id TEXT NOT NULL REFERENCES users(id)");
  expect(migration).toContain("actor_admin_user_id TEXT NOT NULL REFERENCES users(id)");
  expect(migration).toContain("CHECK(action IN ('grant','revoke'))");
  expect(migration).toContain("CHECK(reviewer_user_id <> actor_admin_user_id)");
  expect(migration).toContain("BEFORE UPDATE");
  expect(migration).toContain("BEFORE DELETE");
  expect(migration).toContain("canonical_identity_active_reviewers");
  expect(migration).toContain("ORDER BY latest.rowid DESC");
});

test("adjudication requires active reviewer authorization at database level", () => {
  expect(migration).toContain("trg_canonical_identity_adjudication_requires_active_reviewer");
  expect(migration).toContain("canonical_identity_active_reviewers");
  expect(migration).toContain("BEFORE INSERT ON canonical_product_identity_duplicate_adjudications");
});

test("only owner-admin can grant or revoke reviewer authority", () => {
  const handler = bodyOf("setCanonicalIdentityReviewerAuthorization");
  expect(handler).toContain("SWENETR_ADMIN_USER_ID");
  expect(handler).toContain('withSession("first-primary")');
  expect(handler).toContain('z.enum(["grant","revoke"])');
  expect(handler).toContain("reviewerUserId === actor.id");
  expect(handler).toContain("canonical_identity_reviewer_authorization_events");
});

test("adjudication endpoint checks candidate ownership and active reviewer grant", () => {
  const handler = bodyOf("adjudicateCanonicalProductIdentityDuplicate");
  expect(handler).toContain("submitted_by_user_id");
  expect(handler).toContain("candidate.submitted_by_user_id === actor.id");
  expect(handler).toContain("canonical_identity_active_reviewers");
  expect(handler).toContain("canonical_product_identity_duplicate_adjudications");
  expect(handler).not.toMatch(/\b(?:UPDATE|DELETE)\s+(?:products|orders|canonical_product_identities)\b/i);
});

test("reviewer grant/revoke writes reconcile ambiguous acknowledgements by caller idempotency key", () => {
  const handler = bodyOf("setCanonicalIdentityReviewerAuthorization");
  expect(handler).toContain("idempotencyKey: z.string().uuid()");
  expect(handler).toContain("WHERE idempotency_key=?");
  expect(handler).toContain("saved.actor_admin_user_id !== actor.id");
  expect(handler).toContain("saved.reason !== data.reason");
  expect(handler).toContain("replayed: saved.id !== eventId");
});

test("adjudication writes reconcile ambiguous acknowledgements by caller idempotency key", () => {
  const handler = bodyOf("adjudicateCanonicalProductIdentityDuplicate");
  expect(handler).toContain("idempotencyKey: z.string().uuid()");
  expect(handler).toContain("WHERE idempotency_key=?");
  expect(handler).toContain("saved.rationale !== data.rationale");
  expect(handler).toContain("replayed: saved.id !== adjudicationId");
  expect(handler.indexOf("WHERE idempotency_key=?")).toBeLessThan(
    handler.indexOf("FROM canonical_identity_active_reviewers"),
  );
});


test("reviewer write idempotency migration preserves legacy rows and uniquely claims new keys", () => {
  const migration = readFileSync(
    join(import.meta.dir, "../migrations/0229_canonical_identity_review_write_idempotency.sql"),
    "utf8",
  );
  expect(migration.match(/ADD COLUMN idempotency_key TEXT/g)?.length).toBe(2);
  expect(migration).toContain("idx_canonical_identity_reviewer_authorization_idempotency");
  expect(migration).toContain("idx_canonical_identity_duplicate_adjudication_idempotency");
  expect(migration.match(/WHERE idempotency_key IS NOT NULL/g)?.length).toBe(2);
  const grant = bodyOf("setCanonicalIdentityReviewerAuthorization");
  const adjudication = bodyOf("adjudicateCanonicalProductIdentityDuplicate");
  for (const handler of [grant, adjudication]) {
    expect(handler).toContain("idempotencyKey: z.string().uuid()");
    expect(handler).toContain("replayed: true as const");
    expect(handler).toContain("WHERE idempotency_key=?");
  }
  expect(adjudication.indexOf("WHERE idempotency_key=?")).toBeLessThan(
    adjudication.indexOf("FROM canonical_identity_active_reviewers"),
  );
});
