import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
const placement = readFileSync(new URL("../src/lib/api/order.functions.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../migrations/0279_commission_pending_vault_and_gate_independent_snapshots.sql", import.meta.url), "utf8");
const d1Harness = readFileSync(new URL("../scripts/test-d1-local.sh", import.meta.url), "utf8");
const pendingVaultGuardMigration = readFileSync(new URL("../migrations/0337_bound_pending_commission_vault_insert_guards.sql", import.meta.url), "utf8");
const destinationMigration = readFileSync(new URL("../migrations/0280_commission_destination_policy_snapshot.sql", import.meta.url), "utf8");
const pendingDestinationMigration = readFileSync(new URL("../migrations/0281_pending_destination_and_budget_surplus_ledgers.sql", import.meta.url), "utf8");
const currencyPrecisionMigration = readFileSync(new URL("../migrations/0282_currency_definition_precision_snapshots.sql", import.meta.url), "utf8");
const productApi = readFileSync(new URL("../src/lib/api/product.functions.ts", import.meta.url), "utf8");
const ownerPage = readFileSync(new URL("../src/routes/developer.tsx", import.meta.url), "utf8");
const pendingDestinationWriter = readFileSync(new URL("../src/lib/commerce/commission-pending-destination-ledger-writer.ts", import.meta.url), "utf8");
const vaultWriter = readFileSync(new URL("../src/lib/commerce/commission-pending-vault-writer.ts", import.meta.url), "utf8");
const transitionWriter = readFileSync(new URL("../src/lib/commerce/order-vault-fulfillment-transition-writer.ts", import.meta.url), "utf8");
const terminalGuard = readFileSync(new URL("../src/lib/commerce/terminal-vault-fulfillment-guard-writer.ts", import.meta.url), "utf8");
const httpRpcHarness = readFileSync(new URL("../scripts/test-http-rpc-security.mjs", import.meta.url), "utf8");
const nonAllocatingProjectionMigration = readFileSync(new URL("../migrations/0349_non_allocating_minor_payer_projections.sql", import.meta.url), "utf8");
const nonAllocatingVaultRebuildMigration = readFileSync(new URL("../migrations/0352_pending_vault_nonallocating_payer_projection_rebuild.sql", import.meta.url), "utf8");

test("D1 harness guard lists never escape whitespace into a phantom trigger name", () => {
  expect(d1Harness).not.toMatch(/\\[ \t]+[A-Za-z_]/);
});

test("new order placement keeps commission snapshots closed until the protected launch gate is explicitly enabled", () => {
  expect(placement).toContain("isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)");
  expect(placement).toContain("data.commissionLaunchEnabled !== commissionLaunchEnabled");
  expect(placement).toContain("const commissionSnapshotRequired = commissionLaunchEnabled ? 1 : 0");
  expect(placement).toContain("if (commissionLaunchEnabled)");
  expect(placement).toContain("snapshotCommissionOrderPayers({");
  expect(placement).not.toContain("const commissionSnapshotRequired = 1");
  expect(placement).not.toContain("calculateBuyerPaidCommissionOrderPrice(");
});

test("all commission fulfillment stores canonical pending-vault evidence in one batch", () => {
  const start = fulfillment.indexOf("const mustHoldCommission");
  const end = fulfillment.indexOf("تم تعطيل مسار الترحيل المحاسبي القديم", start);
  const branch = fulfillment.slice(start, end);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(branch).toContain("buildCommissionPendingVaultAnchorStatement");
  expect(branch).toContain("buildOrderVaultFulfillmentTransition");
  expect(branch).toContain("buildVaultFulfillmentGuard");
  expect(branch).toContain("verticalAncestryEvidence");
  expect(branch).toContain('loadVerifiedReferralV3RoleAncestry(db as never,order.id,user.id,"merchant","accepted")');
  expect(branch).toContain('state:"not_applicable",reason:"guest order has no authenticated customer account"');
  expect(branch).toContain("merchantEvidenceComplete");
  expect(branch).toContain("customerEvidenceComplete");
  expect(branch).toContain("authoritativeComplete");
  expect(fulfillment).toContain("loadVerifiedReferralV3RoleAncestry");
  expect(branch).toContain("await db.batch(statements as never)");
  expect(branch).toContain("planCommissionEntitlements");
  expect(branch).toContain("destinationPolicy:destinationPlan ?");
  expect(branch).toContain("snapshot_approved_pending");
  expect(branch).toContain("destinationPlanSha256");
  expect(branch).toContain("buildCommissionPendingDestinationStatements");
  expect(branch).toContain("buildCommissionPendingTahawyStatements");
  expect(branch).toContain("planCommissionTahawyEntitlements");
  expect(branch).not.toContain("buildCommissionAllocationInsertPlan");
  expect(branch).not.toContain("buildCommissionComponentAccrualStatements");
  expect(branch).not.toContain("commission_allocations");
});

test("vault retries verify canonical payload and snapshot digests instead of rebuilding the entitlement", () => {
  expect(fulfillment).toContain("await digestHex(heldVault.payload_json)===heldVault.payload_sha256");
  expect(fulfillment).toContain("await digestHex(JSON.stringify(parsed.snapshot))===heldVault.snapshot_sha256");
  expect(fulfillment).toContain("event_type='commission_vault_held'");
  expect(fulfillment).toContain("stockout_route_vault_fulfilled_evidence");
  expect(fulfillment).toContain("commission_pending_destination_plan_commits");
  expect(fulfillment).toContain("destinationCommitValid");
  expect(fulfillment).toContain("heldVault.destination_plan_sha256===policy.planSha256");
  expect(fulfillment).toContain("}))===policy.evidenceSha256");
  expect(fulfillment).toContain("commit.surplus_line_count===commit.actual_surplus_line_count");
});

test("database requires a matching immutable snapshot or pending vault as fulfillment anchor", () => {
  expect(migration).toContain("CREATE TABLE commission_pending_vault");
  expect(migration).toContain("state TEXT NOT NULL DEFAULT 'policy_review' CHECK(state='policy_review')");
  expect(migration).toContain("trg_commission_pending_vault_insert_guard");
  expect(migration).toContain("trg_commission_pending_vault_no_update");
  expect(migration).toContain("trg_commission_allocations_block_pending_vault");
  expect(migration).toContain("must not coexist with posted allocation");
  expect(migration).toContain("json_extract(NEW.payload_json,'$.snapshot.orderId') IS o.id");
  expect(migration).toContain("json_extract(NEW.payload_json,'$.snapshot.sellerNetMinor') IS o.seller_net_minor");
  expect(migration).toContain("trg_commission_pending_vault_no_delete");
  expect(migration).toContain("DROP TRIGGER trg_fulfilled_order_requires_matching_buyer_paid_snapshot");
  expect(migration).toContain("OR EXISTS(SELECT 1 FROM commission_pending_vault v");
  expect(migration).toContain("DROP TRIGGER trg_stockout_route_chain_session_update_guard");
  expect(migration).toContain("stockout_route_vault_fulfilled_evidence");
});

test("pending-vault snapshot validation is split into bounded exact-order D1 guards", () => {
  const names = [
    "trg_commission_pending_vault_insert_guard",
    "trg_commission_pending_vault_payload_identity_guard",
    "trg_commission_pending_vault_payload_pricing_guard",
    "trg_commission_pending_vault_payload_payer_guard",
    "trg_commission_pending_vault_payload_amounts_guard",
    "trg_commission_pending_vault_no_posted_allocation_guard",
  ];
  for (const name of names) {
    expect(migration).toContain(`CREATE TRIGGER ${name} BEFORE INSERT ON commission_pending_vault`);
  }
  const firstCreate = pendingVaultGuardMigration.indexOf("CREATE TRIGGER IF NOT EXISTS");
  expect(firstCreate).toBeGreaterThanOrEqual(0);
  expect(pendingVaultGuardMigration).not.toMatch(/^\s*DROP\s+TRIGGER\b/im);
  for (const name of names) {
    expect(pendingVaultGuardMigration).not.toContain(`DROP TRIGGER IF EXISTS ${name}`);
  }
  const destinationGuards = [
    "trg_commission_pending_vault_destination_snapshot_guard",
    "trg_commission_pending_vault_destination_plan_totals_guard",
    "trg_commission_pending_vault_destination_component_totals_guard",
    "trg_commission_pending_vault_destination_line_shape_guard",
    "trg_commission_pending_vault_destination_line_reason_guard",
    "trg_commission_pending_vault_destination_recipient_scope_guard",
    "trg_commission_pending_vault_destination_association_evidence_guard",
    "trg_commission_pending_vault_destination_vertical_merchant_evidence_guard",
    "trg_commission_pending_vault_destination_vertical_customer_evidence_guard",
    "trg_commission_pending_vault_destination_horizontal_evidence_guard",
    "trg_commission_pending_vault_destination_component_routing_guard",
  ];
  expect(pendingVaultGuardMigration).not.toContain(
    "DROP TRIGGER IF EXISTS trg_commission_pending_vault_destination_snapshot_guard",
  );
  for (const name of destinationGuards) {
    expect(destinationMigration).toContain(`CREATE TRIGGER IF NOT EXISTS ${name}`);
    expect(pendingVaultGuardMigration).toContain(`CREATE TRIGGER IF NOT EXISTS ${name}`);
  }
  const headerStart = destinationMigration.indexOf(
    "CREATE TRIGGER IF NOT EXISTS trg_commission_pending_vault_destination_snapshot_guard",
  );
  const headerEnd = destinationMigration.indexOf("END;", headerStart);
  expect(headerStart).toBeGreaterThanOrEqual(0);
  expect(headerEnd).toBeGreaterThan(headerStart);
  expect(destinationMigration.slice(headerStart, headerEnd)).not.toContain("json_each");
  expect(pendingVaultGuardMigration).toContain("json_extract(NEW.payload_json,'$.destinationPolicy.planSha256') IS NEW.destination_plan_sha256");
  expect(migration).toContain("json_extract(NEW.payload_json,'$.snapshot.orderId') IS o.id");
  expect(migration).toContain("json_extract(NEW.payload_json,'$.snapshot.sellerNetMinor') IS o.seller_net_minor");
  expect(migration).toContain("must not coexist with posted allocation");
});

test("new orders and pending-vault rows bind an immutable conserved destination policy snapshot", () => {
  expect(placement).toContain("commission_destination_policy_version");
  expect(placement).toContain("COMMISSION_DESTINATION_POLICY_V2");
  expect(destinationMigration).toContain("trg_orders_new_shared_snapshot_requires_destination_v2");
  expect(destinationMigration).toContain("trg_orders_destination_policy_version_immutable");
  expect(destinationMigration).toContain("trg_commission_pending_vault_destination_snapshot_guard");
  expect(destinationMigration).toContain("destination_plan_status");
  expect(destinationMigration).toContain("json_each(NEW.payload_json,'$.destinationPolicy.plan.lines')");
  expect(destinationMigration).toContain("destinationPolicy.plan.totalAccountedMinor");
  expect(destinationMigration).toContain("sourceComponent");
  expect(vaultWriter).toContain("destinationPlanSha256");
  expect(vaultWriter).toContain("destinationPlanStatus");
});

test("pending destination lines and Budget Surplus entitlements commit completely before vault-held event", () => {
  expect(pendingDestinationMigration).toContain("commission_pending_destination_lines");
  expect(pendingDestinationMigration).toContain("commission_pending_budget_surplus_entries");
  expect(pendingDestinationMigration).toContain("trg_commission_pending_destination_plan_commit_guard");
  expect(pendingDestinationMigration).toContain("trg_order_events_require_destination_commit");
  expect(pendingDestinationMigration).toContain("trg_commission_pending_destination_lines_no_insert_after_commit");
  expect(pendingDestinationMigration).toContain("trg_commission_pending_budget_surplus_no_insert_after_commit");
  expect(pendingDestinationWriter).toContain("buildPendingDestinationLedgerStatements");
  expect(pendingDestinationWriter).toContain("commission-pending-budget-surplus");
  expect(pendingDestinationWriter).toContain("unfunded entitlement records, not cash postings");
});

test("vault writers require accepted order identity and verify terminal no-posting state", () => {
  expect(vaultWriter).toContain("status='accepted'");
  expect(vaultWriter).toContain("commission_snapshot_required=1");
  expect(transitionWriter).toContain("status='accepted'");
  expect(transitionWriter).toContain("commission_pending_vault");
  expect(terminalGuard).toContain("NOT EXISTS (SELECT 1 FROM commission_allocations");
  expect(terminalGuard).toContain("event_type,note,actor_user_id");
  expect(terminalGuard).toContain("CASE WHEN EXISTS (");
  expect(terminalGuard).toContain("THEN ? ELSE NULL END");
});


test("currency precision snapshots are source-backed, owner-approved, and propagated through pending commission ledgers", () => {
  expect(currencyPrecisionMigration).toContain("SIX_ISO_4217_MAINTENANCE_AGENCY");
  expect(currencyPrecisionMigration).toContain("'EGP','818',2");
  expect(currencyPrecisionMigration).toContain("source_verified_pending_owner_approval");
  expect(currencyPrecisionMigration).toContain("trg_orders_currency_snapshot_insert_guard");
  expect(currencyPrecisionMigration).toContain("trg_pending_vault_currency_precision_insert_guard");
  expect(currencyPrecisionMigration).toContain("trg_pending_destination_currency_precision_insert_guard");
  expect(currencyPrecisionMigration).toContain("trg_pending_surplus_currency_precision_insert_guard");
  expect(productApi).toContain("SWENETR_OWNER_USER_ID");
  expect(productApi).toContain("importAndApproveAllIso4217Currencies");
  expect(productApi).toContain("SIX_ISO_4217_MAINTENANCE_AGENCY");
  expect(productApi).toContain("const sourceUri =");
  expect(productApi).toContain("approvalReason");
  expect(productApi).toContain("confirmationPhrase");
  expect(ownerPage).toContain("اعتماد جميع عملات ISO 4217");
  expect(ownerPage).toContain("importAndApproveAllIso4217Currencies");
  expect(currencyPrecisionMigration).toContain("trg_orders_currency_snapshot_immutable");
  expect(vaultWriter).toContain("currency_minor_unit_precision,currency_definition_version_id");
  expect(vaultWriter).toContain("currencyMinorUnitPrecision");
  expect(vaultWriter).toContain("commission_tahawy,project_share_tahawy");
  expect(vaultWriter).toContain("unit_price_minor*(quantity-COALESCE");
  expect(transitionWriter).toContain("orders.quantity-COALESCE");
  expect(terminalGuard).toContain("o.quantity-COALESCE");
  expect(terminalGuard).toContain("v.commission_total_minor=CAST((v.gross_minor*250+5000)/10000 AS INTEGER)");

  expect(vaultWriter).toContain("pending vault TAHAWY amounts do not match the gross-sale 250bp policy snapshot");
  expect(pendingDestinationWriter).toContain("currency_minor_unit_precision,currency_definition_version_id");
  expect(placement).toContain("currency_minor_unit_precision");
  expect(placement).toContain("currency_definition_version_id");
  expect(fulfillment).toContain("currencyMinorUnitPrecision");
  expect(fulfillment).toContain("currencyDefinitionVersionId");
  expect(fulfillment).toContain("لقطة دقة عملة موثقة");
});

test("owner pending Budget Surplus read model preserves raw minor units with immutable precision and definition version", () => {
  const budgetSurplusApi = readFileSync(new URL("../src/lib/api/budget-surplus.functions.ts", import.meta.url), "utf8");
  expect(budgetSurplusApi).toContain("b.currency_minor_unit_precision,b.currency_definition_version_id");
  expect(budgetSurplusApi).toContain("currency_minor_unit_precision:number;currency_definition_version_id:string");
  expect(budgetSurplusApi).toContain("CAST(b.amount_minor AS TEXT) AS amount_minor");
  expect(ownerPage).toContain("entry.currency_minor_unit_precision");
  expect(ownerPage).toContain("entry.currency_definition_version_id");
  expect(ownerPage).toContain("غير محصّل");
});

const heldComponentRebuildMigration = readFileSync(new URL("../migrations/0315_referral_held_component_settlement_scope_upgrade.sql", import.meta.url), "utf8");

test("held-component table rebuild does not rewrite and recompile the unrelated D1 commission trigger graph", () => {
  const enable = heldComponentRebuildMigration.indexOf("PRAGMA legacy_alter_table = ON;");
  const rename = heldComponentRebuildMigration.indexOf("RENAME TO commission_referral_held_components_v0252;");
  const disable = heldComponentRebuildMigration.indexOf("PRAGMA legacy_alter_table = OFF;");
  expect(enable).toBeGreaterThanOrEqual(0);
  expect(rename).toBeGreaterThan(enable);
  expect(disable).toBeGreaterThan(rename);
  expect(heldComponentRebuildMigration.slice(enable, disable)).toContain("RENAME TO commission_referral_held_components_v0252");
});

test("vault fulfillment transition and terminal guard preserve historical v5 ceil/floor and current exact-TAHAWY floor/floor", () => {
  expect(transitionWriter).toContain("orders.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND orders.commission_payer_tahawy_rule_version IS NULL THEN CAST((v.commission_total_minor+1)/2 AS INTEGER)");
  expect(transitionWriter).toContain("ELSE CAST(v.commission_total_minor/2 AS INTEGER) END");
  expect(transitionWriter).toContain("orders.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN 0");
  expect(terminalGuard).toContain("o.commission_policy_version='commission-policy-v5-ordinary-250bp-shared-payers' AND o.commission_payer_tahawy_rule_version IS NULL THEN CAST((v.commission_total_minor+1)/2 AS INTEGER)");
  expect(terminalGuard).toContain("ELSE CAST(v.commission_total_minor/2 AS INTEGER) END");
  expect(terminalGuard).toContain("o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays' THEN v.commission_total_minor");
});

test("0352 rebuild permits only a zero-or-one unallocated minor projection remainder and preserves vault guards", () => {
  expect(nonAllocatingVaultRebuildMigration).toContain("CHECK(commission_total_minor-buyer_commission_minor-seller_commission_minor BETWEEN 0 AND 1)");
  expect(nonAllocatingVaultRebuildMigration).toContain("PRAGMA defer_foreign_keys = ON;");
  expect(nonAllocatingVaultRebuildMigration).toContain("PRAGMA legacy_alter_table = ON;");
  expect(nonAllocatingVaultRebuildMigration).toContain("RENAME TO commission_pending_vault_v0351");
  expect(nonAllocatingVaultRebuildMigration).toContain("DROP TABLE commission_pending_vault_v0351");
  expect(nonAllocatingVaultRebuildMigration).toContain("PRAGMA foreign_key_check;");
  expect(nonAllocatingVaultRebuildMigration).toContain("trg_commission_pending_vault_matches_exact_tahawy_payer_snapshot");
  expect(nonAllocatingVaultRebuildMigration).toContain("trg_commission_pending_vault_destination_component_routing_guard");
  expect(nonAllocatingVaultRebuildMigration).toContain("trg_commission_ledger_capture_vault");
  expect(nonAllocatingVaultRebuildMigration).toContain("trg_commission_ledger_capture_exact_tahawy_payers");
  expect(nonAllocatingVaultRebuildMigration).toContain("trg_commission_pending_vault_no_update");
  expect(nonAllocatingVaultRebuildMigration).toContain("trg_commission_pending_vault_no_delete");
});

test("HTTP/RPC fixtures mirror the current v5 non-allocating floor/floor minor projections", () => {
  expect(httpRpcHarness).toContain("const commissionBig = (BigInt(basis) * 250n + 5000n) / 10000n;");
  expect(httpRpcHarness).toContain("const buyerBig = commissionBig / 2n;");
  expect(httpRpcHarness).toContain("const sellerBig = commissionBig / 2n;");
  expect(httpRpcHarness).toContain("commissionBig - buyerBig - sellerBig !== commissionBig % 2n");
  expect(httpRpcHarness).not.toContain("const buyer = Math.floor(commission / 2);");
  expect(httpRpcHarness).not.toContain("const seller = Math.floor(commission / 2);");
  expect(httpRpcHarness).not.toContain("Math.floor((commission + 1) / 2)");
  expect(httpRpcHarness).toContain("25,12,12,1012,988");
  expect(httpRpcHarness).not.toContain("25,13,12,1013,988");
  expect(httpRpcHarness).toContain('readMigrationTrigger("migrations/0349_non_allocating_minor_payer_projections.sql", "trg_orders_fulfillment_requires_buyer_commission_snapshot")');
  expect(httpRpcHarness).toContain("let caseDepth = 0;");
  expect(httpRpcHarness).toContain('if (migration[terminator] === ";") return migration.slice(start, terminator + 1);');
  expect(httpRpcHarness).toContain("Unterminated authoritative trigger definition:");
  expect(httpRpcHarness).toContain("function addExactPayerSnapshotToCurrentOrderInserts");
  expect(httpRpcHarness).toContain("addExactPayerSnapshotToCurrentOrderInserts(normalizedArgs[commandIndex + 1])");
  expect(httpRpcHarness).toContain("CURRENT_FULFILLMENT_FIXTURE_IDS");
  expect(httpRpcHarness).toContain('"rpc-stockout-sale-f-3"');
  expect(httpRpcHarness).toContain('"rpc-stockout-sale-d-3"');
  expect(httpRpcHarness).toContain("idempotency_key: idempotencyKey");
  expect(httpRpcHarness).toContain("approvedCurrencySnapshots.set");
  expect(httpRpcHarness).toContain("commission-destination-v2-project50-association10-horizontal20-vertical20");
  expect(httpRpcHarness).toContain("referral-distribution-v2-dual-vertical-independent-channels");
  expect(httpRpcHarness).toContain("commission-payer-v3-equal-125bp-tahawy");
  expect(httpRpcHarness).toContain("commission_payer_tahawy_snapshot_json");
  expect(httpRpcHarness).toContain('createHash("sha256")');
  expect(nonAllocatingProjectionMigration).toContain("NEW.buyer_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)");
  expect(nonAllocatingProjectionMigration).toContain("NEW.seller_commission_minor IS NOT CAST(NEW.commission_total_minor/2 AS INTEGER)");
  expect(nonAllocatingProjectionMigration).toContain("whole-minor payer values are non-allocating projections");
});
