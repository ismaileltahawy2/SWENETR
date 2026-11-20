import { expect, test } from "bun:test";

const source = await Bun.file(
  new URL("../src/lib/api/referral-settlement.functions.ts", import.meta.url),
).text();

function ownerV3Handler() {
  const start = source.indexOf("export const prepareOwnerReferralV3Settlement");
  const end = source.indexOf("async function loadReferralSettlementPreviewEvidence", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

test("V3 settlement preparation is owner-only and requires one fulfilled enrolled allocation", () => {
  const handler = ownerV3Handler();
  expect(handler).toContain("currentUser()");
  expect(handler).toContain("canReadBudgetSurplus(actor.id, ownerId)");
  expect(handler).toContain("commission_referral_v3_policy_enrollments");
  expect(handler).toContain("rows.results.length !== 1");
  expect(handler).toContain('rows.results[0].order_status !== "fulfilled"');
  expect(handler).toContain("prepareReferralV3FulfillmentSettlement(");
  expect(handler).toContain("rows.results[0].allocation_id, actor.id");
});

test("V3 owner API exposes plan persistence without authorizing reserve release or payout", () => {
  const handler = ownerV3Handler();
  expect(handler).toContain("referralReserveReleased: false as const");
  expect(handler).toContain("rewardPayoutEnabled: false as const");
  expect(handler).toContain("swenetrIssuanceEnabled: false as const");
  expect(handler).toContain("liveCurrencyMoved: false as const");
  expect(handler).not.toContain("UPDATE commission_reserves");
  expect(handler).not.toContain("payout");
});
