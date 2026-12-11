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


test("legacy settlement rejects V5, V2 distribution/channel and destination-versioned orders before legacy reads", () => {
  const prepare = ownerV3Handler();
  const preparePolicyGuard = prepare.indexOf("guardLegacyReferralSettlementPolicy(db,data.orderId)");
  const prepareVaultRead = prepare.indexOf("commission_pending_vault");
  expect(preparePolicyGuard).toBeGreaterThanOrEqual(0);
  expect(preparePolicyGuard).toBeLessThan(prepareVaultRead);

  const start = source.indexOf("export const materializeOwnerReferralEntitlements");
  const end = source.indexOf("/** Read-only owner reconciliation", start);
  const materialize = source.slice(start, end);
  const materializePolicyGuard = materialize.indexOf("guardLegacyReferralSettlementPolicy(db,data.orderId)");
  const materializeVaultRead = materialize.indexOf("commission_pending_vault");
  expect(materializePolicyGuard).toBeGreaterThanOrEqual(0);
  expect(materializePolicyGuard).toBeLessThan(materializeVaultRead);

  expect(source).toContain('const LEGACY_REFERRAL_SETTLEMENT_POLICY_V5 = "commission-policy-v5-ordinary-250bp-shared-payers"');
  expect(source).toContain('reason:"legacy_settlement_incompatible_with_modern_policy"');
  expect(source).toContain("policy.commission_destination_policy_version !== null");
  expect(source).toContain("policy.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2");
  expect(source).toContain("policy.referral_channel_rule_version === REFERRAL_CHANNEL_RULE_VERSION_V2");
  expect(source).toContain("commission_destination_policy_version,referral_distribution_policy_version,referral_channel_rule_version");
});


test("legacy referral preview and audit share the V5 policy guard through the evidence loader", () => {
  const start = source.indexOf("async function loadReferralSettlementPreviewEvidence");
  const end = source.indexOf("export const materializeOwnerReferralEntitlements", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const loader = source.slice(start, end);
  const policyGuard = loader.indexOf("guardLegacyReferralSettlementPolicy(db,orderId)");
  const sourceRead = loader.indexOf("SELECT o.id AS order_id");
  expect(policyGuard).toBeGreaterThanOrEqual(0);
  expect(policyGuard).toBeLessThan(sourceRead);
  expect(source).toContain("loadReferralSettlementPreviewEvidence(requireDb(), data.orderId)");
  expect(source).toContain("loadReferralSettlementPreviewEvidence(db,data.orderId,true)");
});

test("owner referral settlement APIs require verified-IP throttles before expensive evidence work", () => {
  const materializeStart = source.indexOf("export const materializeOwnerReferralEntitlements");
  const auditStart = source.indexOf("export const getOwnerReferralSettlementAudit");
  const previewStart = source.indexOf("export const getOwnerReferralSettlementEvidencePreview");
  const materialize = source.slice(materializeStart, auditStart);
  const audit = source.slice(auditStart, previewStart);
  const preview = source.slice(previewStart);
  const helperStart = source.indexOf("async function allowOwnerReferralRequest");
  const helperEnd = source.indexOf("\n}", helperStart);
  const helper = source.slice(helperStart, helperEnd);
  expect(helper).toContain("requestIp()");
  expect(helper).toContain("if (!ip) return false");
  expect(helper).toContain("digestKey(scope + \":\" + actorId + \":\" + ip)");
  expect(helper).toContain("incrementRateLimit(db, rateKey)");
  for (const [handler, scope, limit, boundary] of [
    [prepare, "owner-referral-v3-prepare", 10, "guardLegacyReferralSettlementPolicy(db,data.orderId)"],
    [materialize, "owner-referral-v2-materialize", 10, "guardLegacyReferralSettlementPolicy(db,data.orderId)"],
    [audit, "owner-referral-settlement-audit", 30, "const header = await db.prepare("],
    [preview, "owner-referral-evidence-preview", 30, "loadReferralSettlementPreviewEvidence(db, data.orderId)"],
  ] as const) {
    const gate = handler.indexOf('"' + scope + '"');
    const expensive = handler.indexOf(boundary);
    expect(handler).toContain("canReadBudgetSurplus(actor.id");
    expect(gate).toBeGreaterThanOrEqual(0);
    expect(handler).toContain("allowOwnerReferralRequest(db, actor.id");
    expect(expensive).toBeGreaterThan(gate);
    expect(handler).toContain(String(limit));
  }
});
