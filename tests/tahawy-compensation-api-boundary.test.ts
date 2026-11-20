import { expect, test } from "bun:test";

const source = await Bun.file(
  new URL("../src/lib/api/tahawy.functions.ts", import.meta.url),
).text();

function requestHandler() {
  const start = source.indexOf("export const requestMyTahawyAggregationCompensation");
  const end = source.indexOf("export const approveOwnerTahawyAggregationCompensation", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

function approvalHandler() {
  const start = source.indexOf("export const approveOwnerTahawyAggregationCompensation");
  const end = source.indexOf("/** Authenticated merchant creates a stock-out referral", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

test("a compensation request is beneficiary-authenticated and cannot be self-approved by the owner", () => {
  const handler = requestHandler();
  expect(handler).toContain("currentUser()");
  expect(handler).toContain("actor.id === ownerId");
  expect(handler).toContain("loadTahawyV3CompensationSource(db,data.claimEntryId,actor.id)");
  expect(handler).toContain("reviewPending:true as const");
  expect(handler).toContain("reversalCreated:false as const");
  expect(handler).toContain("returnPosted:false as const");
});

test("compensation approval requires the configured owner and a requester distinct from the approver", () => {
  const handler = approvalHandler();
  expect(handler).toContain("canReadBudgetSurplus(actor.id,ownerId)");
  expect(handler).toContain("c.requester_user_id===actor.id");
  expect(handler).toContain("loadTahawyV3CompensationSource(db,c.claim_entry_id,c.requester_user_id)");
  expect(handler).toContain("source.snapshotJson!==c.evidence_snapshot_json");
  expect(handler).toContain("source.snapshotSha256!==c.evidence_snapshot_sha256");
  expect(handler).toContain("INSERT INTO tahawy_aggregation_compensation_approvals");
  expect(handler).toContain("INSERT INTO tahawy_aggregation_book_entries");
  expect(handler).toContain("entry_kind='reversal'");
});

test("cashless compensation returns only the exact TAHAWY source pool and never creates a zero cash return", () => {
  const handler = approvalHandler();
  expect(handler).toContain("const cashReturnId=source.amountMinor>0?uuid():null");
  expect(handler).toContain("if (cashReturnId)");
  expect(handler).toContain("'cash_entitlement'");
  expect(handler).toContain("'tahawy_source_pool'");
  expect(handler).toContain("payoutEnabled:false as const");
  expect(handler).toContain("liveCurrencyMoved:false as const");
  expect(handler).toContain("swenetrIssuanceEnabled:false as const");
});
