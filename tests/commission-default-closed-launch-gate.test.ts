import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { isCommissionLaunchEnabled } from "../src/lib/commerce/commission-launch-gate";

const storefront = readFileSync("src/routes/index.tsx", "utf8");
const orderApi = readFileSync("src/lib/api/order.functions.ts", "utf8");
const fulfillmentApi = readFileSync("src/lib/api/order-fulfillment.functions.ts", "utf8");
const tahawyGateMigration = readFileSync("migrations/0302_commission_snapshot_launch_gate_default_closed.sql", "utf8");
const commissionGateMigration = readFileSync("migrations/0303_default_closed_v5_commission_snapshot_gate.sql", "utf8");
const activationMigration = readFileSync("migrations/0305_existing_order_commission_snapshot_activation.sql", "utf8");
const zeroBasisMigration = readFileSync("migrations/0316_closed_commission_gate_uses_zero_basis_sentinel.sql", "utf8");

test("commission launch is fail-closed for absent, malformed, and non-exact values", () => {
  expect(isCommissionLaunchEnabled(undefined)).toBe(false);
  expect(isCommissionLaunchEnabled(null)).toBe(false);
  expect(isCommissionLaunchEnabled("")).toBe(false);
  expect(isCommissionLaunchEnabled("TRUE")).toBe(false);
  expect(isCommissionLaunchEnabled(" true")).toBe(false);
  expect(isCommissionLaunchEnabled("true ")).toBe(false);
  expect(isCommissionLaunchEnabled("false")).toBe(false);
  expect(isCommissionLaunchEnabled("true")).toBe(true);
});

test("storefront preview is hidden unless the server launch status is explicitly enabled", () => {
  expect(storefront).toContain("!commissionPreviewEnabled || !selectedProduct");
  expect(storefront).toContain("commissionPreviewEnabled && buyerFeePreview");
  expect(storefront).toContain("commissionLaunchEnabled: commissionPreviewEnabled");
  expect(storefront).toContain("formatTahawyAmount");
  expect(storefront).toContain("سيظل الطلب الأصلي محفوظًا، وبعد فتح البوابة يُعاد تنشيطه دون إنشاء طلب جديد.");
  expect(storefront).toContain("The original order remains saved and will be activated in place after the gate opens");
});

test("new order API uses protected server setting and rejects stale page state after idempotent replay", () => {
  expect(orderApi).toContain("isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)");
  expect(orderApi).toContain("data.commissionLaunchEnabled !== commissionLaunchEnabled");
  expect(orderApi.indexOf("const prior =")).toBeLessThan(orderApi.indexOf("const commissionLaunchEnabled ="));
  expect(orderApi.indexOf("if (prior)")).toBeLessThan(orderApi.indexOf("data.commissionLaunchEnabled !== commissionLaunchEnabled"));
  expect(orderApi).toContain("const commissionSnapshotRequired = commissionLaunchEnabled ? 1 : 0");
  expect(fulfillmentApi).toContain("if (order.commission_snapshot_required !== 1)");
  expect(fulfillmentApi).toContain("isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)");
  expect(fulfillmentApi).toContain("const snapshotlessActivationExists = activationEvent?.count === 1");
  expect(fulfillmentApi).toContain("if (!hasPersistedTahawyAdjustment)");
  expect(fulfillmentApi).toContain("TAHAWY adjustment evidence is missing without a snapshotless activation event");
  expect(fulfillmentApi).toContain("WHERE id=? AND merchant_id=? AND status='accepted' AND commission_snapshot_required=0 AND commission_basis_minor=0");
  expect(fulfillmentApi).toContain("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_snapshot_activated'");
  expect(fulfillmentApi).toContain("دون إنشاء طلب بديل");
  expect(fulfillmentApi).toContain("const remainingOrderQuantity = originalOrderQuantity-cancelledQuantity");
  expect(fulfillmentApi).toContain("remainingQuantity:remainingOrderQuantity");
  expect(fulfillmentApi).toContain("effectivePayerTahawySnapshot=previousPayerSnapshot");
  expect(fulfillmentApi).toContain("quantityAdjustmentsSha256:quantityAdjustmentEvidenceSha256");
  expect(fulfillmentApi).toContain("quantity:remainingOrderQuantity");
  expect(fulfillmentApi).not.toContain("يجب إنشاء طلب جديد بعد اعتماد لقطة العمولة");
  expect(fulfillmentApi).toContain("commission_snapshot_activated");
  expect(fulfillmentApi).toContain("UPDATE orders SET commission_basis_minor=?,commission_snapshot_required=1");
  expect(fulfillmentApi.indexOf("if (order.commission_snapshot_required !== 1)")).toBeLessThan(fulfillmentApi.indexOf("const mustHoldCommission = true"));
});

test("closed-gate order inserts persist no v5 or TAHAWY commission snapshot fields", () => {
  expect(orderApi).toContain("commissionBasis = commissionLaunchEnabled ? merchantGrossTotalMinor : 0");
  expect(orderApi).toContain("commission_basis_minor === 0");
  expect(orderApi).toContain("referral_tree_rule_version === REGISTRATION_TREE_RULE_V1");
  expect(orderApi).toContain("referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V1");
  expect(orderApi).toContain("buyerCommissionPrice?.commissionPolicyVersion ?? null");
  expect(orderApi).toContain("payerTahawyOrderSnapshot?.payerRuleVersion ?? null");
  expect(orderApi).toContain("hasNoCommissionOrderSnapshot");
  expect(orderApi).toContain("سيظل محفوظًا، وبعد فتح البوابة سيُعاد تنشيطه");
  expect(orderApi).toContain("دون إنشاء طلب جديد أو حجز المخزون مرة أخرى.");
  expect(tahawyGateMigration).toContain("NEW.commission_basis_minor IS NOT NULL");
  expect(tahawyGateMigration).toContain("NEW.commission_snapshot_required IS 0");
  expect(tahawyGateMigration).toContain("NEW.commission_snapshot_required IS 1");
  expect(commissionGateMigration).toContain("DROP TRIGGER IF EXISTS trg_orders_idempotent_insert_requires_shared_snapshot");
  expect(commissionGateMigration).toContain("NEW.commission_snapshot_required IS 0");
  expect(commissionGateMigration).toContain("NEW.commission_basis_minor IS NOT NULL");
  expect(commissionGateMigration).toContain("NEW.commission_snapshot_required IS 1");
  expect(commissionGateMigration).toContain("commission-policy-v5-ordinary-250bp-shared-payers");
  expect(activationMigration).toContain("trg_orders_validate_commission_snapshot_activation");
  expect(activationMigration).toContain("trg_orders_v5_commission_snapshot_immutable_after_activation");
  expect(activationMigration).toContain("activated v5 commission snapshot is immutable");
  expect(activationMigration).toContain("DROP TRIGGER IF EXISTS trg_orders_exact_tahawy_payer_snapshot_immutable");
  expect(activationMigration).toContain("AND NOT (OLD.commission_snapshot_required=0 AND NEW.commission_snapshot_required=1)");
  expect(activationMigration).toContain("OLD.commission_snapshot_required=0");
  expect(activationMigration).toContain("NEW.commission_snapshot_required=1");
  expect(activationMigration).toContain("NEW.total_minor IS NOT OLD.total_minor");
  expect(activationMigration).toContain("commission snapshot activation is a one-way transition");
  expect(zeroBasisMigration).toContain("DROP TRIGGER IF EXISTS trg_order_commission_basis_default");
  expect(zeroBasisMigration).toContain("NEW.commission_basis_minor=0");
  expect(zeroBasisMigration).toContain("NEW.commission_snapshot_required=0");
  expect(zeroBasisMigration).toContain("OLD.commission_basis_minor IS NOT 0");
});

test("exact TAHAWY API response does not expose rounded integer-minor projections", () => {
  expect(orderApi).toContain("buyerCommissionMinor: null");
  expect(orderApi).toContain("buyerPayableTotalTahawy");
  expect(orderApi).toContain("currencyMinorUnitPrecision: row.currency_minor_unit_precision");
});
