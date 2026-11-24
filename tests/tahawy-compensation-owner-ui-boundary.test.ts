import { expect, test } from "bun:test";

const source = await Bun.file(
  new URL("../src/routes/developer.tsx", import.meta.url),
).text();

test("developer dashboard loads the owner-only TAHAWY compensation queue", () => {
  expect(source).toContain("getOwnerTahawyAggregationCompensationQueue");
  expect(source).toContain("getOwnerTahawyAggregationCompensationQueue({ data: { limit: 50 } })");
  expect(source).toContain("setTahawyCompensationQueue(response)");
  expect(source).toContain("OWNER ONLY · TAHAWY COMPENSATION");
  expect(source).toContain("tahawyCompensationQueue.cases.map");
  expect(source).toContain("settlementPreparedByUserId");
  expect(source).toContain("item.sourceMechanismMinor");
  expect(source).toContain("item.sourceMechanismTahawy");
  expect(source).toContain("item.reserveId");
  expect(source).toContain("item.holdId");
  expect(source).toContain("item.holdLineId");
  expect(source).toContain("item.claimEntryId");
  expect(source).toContain("لا يوجد مقابل نقدي في هذا الاستحقاق المستقل");
  expect(source).toContain("evidenceSnapshotSha256");
});

test("the UI requires an approval reason and typed confirmation before the compensation command", () => {
  expect(source).toContain("approvalReason, confirmationPhrase: \"اعتماد تعويض تجميع الطحاوي\", idempotencyKey");
  expect(source).toContain('confirmation.trim() !== "اعتماد تعويض تجميع الطحاوي"');
  expect(source).toContain("approvalReason.length < 10");
  expect(source).toContain("اعتماد مستقل وتسجيل القيد العكسي");
});

test("ambiguous approval responses retain the same idempotency key and do not claim payout", () => {
  expect(source).toContain("Keep the idempotency key and drafts; require a successful fresh read before retry");
  expect(source).toContain("tahawyApprovalNeedsRefresh[item.id] === true");
  expect(source).toContain("if (refreshed.ok) setTahawyApprovalNeedsRefresh({})");
  expect(source).toContain("setTahawyApprovalKeys");
  expect(source).toContain("لم يحدث صرف أو تحويل إلى محفظة نقدية");
});
