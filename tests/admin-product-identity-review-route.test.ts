import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const route = readFileSync(
  join(import.meta.dir, "../src/routes/admin.product-identity-review.tsx"),
  "utf8",
);
const api = readFileSync(
  join(import.meta.dir, "../src/lib/api/commerce.functions.ts"),
  "utf8",
);

test("identity review workspace is a file-based admin route wired to existing APIs", () => {
  expect(route).toContain('createFileRoute("/admin/product-identity-review")');
  for (const endpoint of [
    "getCanonicalProductIdentityLifecycle",
    "getCanonicalIdentityReviewerRoster",
    "getCanonicalProductIdentityDuplicateCaseHistory",
    "getCanonicalProductIdentityDuplicateImpactQueue",
    "submitCanonicalIdentityDuplicateCandidate",
    "setCanonicalIdentityReviewerAuthorization",
    "adjudicateCanonicalProductIdentityDuplicate",
    "recordCanonicalIdentityDuplicateDisposition",
    "getCanonicalIdentityAssociationLedgerEvidence",
  ]) {
    expect(route).toContain(endpoint);
    expect(api).toContain("export const " + endpoint);
  }
});

test("owner-only candidate intake and reviewer grants are hidden without lifecycle authorization", () => {
  expect(route).toContain("{lifecycle && (");
  expect(route).toContain("تسجيل بلاغ تكرار جديد");
  expect(route).toContain("تفويض مراجع مستقل");
  expect(api).toContain("actor.id !== configuredAdminId");
});

test("adjudication and disposition are separate from product or order mutation", () => {
  expect(route).toContain("latest_adjudication_id");
  expect(route).toContain("requires_separate_migration");
  expect(route).toContain("selectedCase.latest_outcome !== \"duplicate_confirmed\"");
  expect(route).toContain("لا تدمج المنتجات ولا تعدّل الطلبات أو الدفاتر المالية");
  expect(route).not.toMatch(/\b(?:UPDATE|DELETE\s+FROM)\s+(?:products|orders)\b/i);
  expect(route).not.toContain("settleMyFulfilledReferralReserve");
});

test("reviewer grant and adjudication retries retain the same idempotency key until success", () => {
  expect(route).toContain("const key = reviewerKey ?? crypto.randomUUID()");
  expect(route).toContain("const key = adjudicationKey ?? crypto.randomUUID()");
  expect(route).toContain("setReviewerKey(null)");
  expect(route).toContain("setAdjudicationKey(null)");
  expect(route).toContain("أعد المحاولة بالمفتاح نفسه");
});

test("Association evidence is explicitly bounded and never presented as a settlement balance", () => {
  expect(route).toContain("أدلة دفتر Association");
  expect(route).toContain("الأرقام ليست أرصدة تسوية");
  expect(route).toContain("evidence.truncated");
  expect(route).toContain("evidence.limit");
  expect(api).toContain("correctionLedgerIncluded: false as const");
});

test("owner reviewer roster reports the latest immutable authorization event only", () => {
  const start = api.indexOf("export const getCanonicalIdentityReviewerRoster");
  const end = api.indexOf("\nexport const ", start + 1);
  const handler = api.slice(start, end < 0 ? api.length : end);
  expect(handler).toContain("SWENETR_ADMIN_USER_ID");
  expect(handler).toContain("actor.id !== configuredAdminId");
  expect(handler).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/i);
  expect(handler).not.toMatch(/\b(?:email|phone|address)\b/i);
  expect(handler).toContain("canonical_identity_reviewer_authorization_events");
  expect(handler).toContain("ORDER BY latest.rowid DESC");
  expect(handler).toContain("LIMIT 100");
  expect(route).toContain("سجل صلاحيات المراجعين");
  expect(route).toContain('reviewer.action === "grant"');
});

test("a completed disposition permits a later append-only follow-up adjudication", () => {
  expect(route).toContain("!selectedCase.latest_adjudication_id || Boolean(selectedCase.latest_disposition_id)");
  expect(route).toContain("قرار تحكيم متابعة جديد");
});

test("case history is bounded, append-only and visible only to owner or active reviewers", () => {
  const start = api.indexOf("export const getCanonicalProductIdentityDuplicateCaseHistory");
  const end = api.indexOf("\nexport const ", start + 1);
  const handler = api.slice(start, end < 0 ? api.length : end);
  expect(handler).toContain("canonical_identity_active_reviewers");
  expect(handler).toContain("SWENETR_ADMIN_USER_ID");
  expect(handler).toContain("WHERE candidate_id=? ORDER BY rowid DESC LIMIT 100");
  expect(handler).toContain("ORDER BY sequence ASC");
  expect(handler).toContain("mergeOrFinancialActionPerformed: false as const");
  expect(handler).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/i);
  expect(route).toContain("عرض السجل التاريخي الكامل");
  expect(route).toContain("caseHistory.truncated");
  expect(route).toContain("caseHistory.adjudications.map");
  expect(route).toContain("caseHistory.dispositions.map");
});
