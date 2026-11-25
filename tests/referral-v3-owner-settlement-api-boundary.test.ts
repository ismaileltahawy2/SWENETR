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

test("V3 owner preparation refuses pending commission vaults before reading an allocation enrollment", () => {
  const handler = ownerV3Handler();
  const vaultRead = handler.indexOf("commission_pending_vault");
  const vaultGuard = handler.indexOf("commission_vault_promotion_not_implemented");
  const allocationRead = handler.indexOf("commission_referral_v3_policy_enrollments");
  expect(vaultRead).toBeGreaterThanOrEqual(0);
  expect(vaultGuard).toBeGreaterThan(vaultRead);
  expect(vaultGuard).toBeLessThan(allocationRead);
  expect(handler.slice(vaultRead, vaultGuard)).toContain("commission_vault_ambiguous");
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


test("legacy V2 materialization refuses V3-enrolled allocations before building a legacy plan", () => {
  const start = source.indexOf("export const materializeOwnerReferralEntitlements");
  const end = source.indexOf("/** Read-only owner reconciliation", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const legacy = source.slice(start, end);
  const vaultRead = legacy.indexOf("commission_pending_vault");
  const vaultGuard = legacy.indexOf("commission_vault_promotion_not_implemented");
  const enrollmentRead = legacy.indexOf("commission_referral_v3_policy_enrollments");
  const v3Guard = legacy.indexOf("v3_settlement_requires_v3_endpoint");
  expect(vaultRead).toBeGreaterThanOrEqual(0);
  expect(vaultGuard).toBeGreaterThan(vaultRead);
  expect(vaultGuard).toBeLessThan(enrollmentRead);
  expect(legacy.slice(vaultRead, vaultGuard)).toContain("commission_vault_ambiguous");
  const legacyWriter = legacy.indexOf("writeReferralSettlementMaterialization(");
  expect(enrollmentRead).toBeGreaterThanOrEqual(0);
  expect(v3Guard).toBeGreaterThan(enrollmentRead);
  expect(legacyWriter).toBeGreaterThan(v3Guard);
  expect(legacy.slice(enrollmentRead, v3Guard)).toContain("v3_enrollment_ambiguous");
});
