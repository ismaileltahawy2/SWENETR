import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  RETROACTIVE_DESCENDANT_FAMILY_MAP,
  getRetroactiveDescendantFamilyMapping,
  listUnverifiedRetroactiveDescendantFamilies,
} from "../src/lib/commerce/retroactive-descendant-family-map";
import { RETROACTIVE_DESCENDANT_FAMILIES } from "../src/lib/commerce/retroactive-descendant-family-ids";

test("every logical descendant family has exactly one reviewed mapping disposition", () => {
  expect(Object.keys(RETROACTIVE_DESCENDANT_FAMILY_MAP).sort())
    .toEqual([...RETROACTIVE_DESCENDANT_FAMILIES].sort());
});

test("shared physical ledgers are explicit non-overlapping projections", () => {
  expect(getRetroactiveDescendantFamilyMapping("commission_reserves")).toEqual({
    status: "verified_projection",
    cursor: ["id"],
    table: "commission_reserves",
    migration: "migrations/0005_merchant_association_pool.sql",
    allocationScope: "direct",
    discriminator: { column: "bucket_key", oneOf: ["referral", "rounding"] },
  });
  expect(getRetroactiveDescendantFamilyMapping("association_reserves")).toEqual({
    status: "verified_projection",
    cursor: ["id"],
    table: "commission_reserves",
    migration: "migrations/0005_merchant_association_pool.sql",
    allocationScope: "direct",
    discriminator: { column: "bucket_key", equals: "association" },
  });
  expect(getRetroactiveDescendantFamilyMapping("association_surplus_entries")).toEqual({
    status: "verified_projection",
    cursor: ["id"],
    table: "budget_surplus_entries",
    migration: "migrations/0063_budget_surplus_unearned_commission.sql",
    allocationScope: "direct",
    discriminator: { column: "bucket_key", equals: "association" },
  });
  expect(getRetroactiveDescendantFamilyMapping("referral_budget_surplus_entries")).toEqual({
    status: "verified_projection",
    cursor: ["id"],
    table: "budget_surplus_entries",
    migration: "migrations/0063_budget_surplus_unearned_commission.sql",
    allocationScope: "direct",
    discriminator: { column: "bucket_key", equals: "referral" },
  });
  expect(getRetroactiveDescendantFamilyMapping("other_budget_surplus_entries")).toEqual({
    status: "verified_projection",
    cursor: ["id"],
    table: "budget_surplus_entries",
    migration: "migrations/0063_budget_surplus_unearned_commission.sql",
    allocationScope: "direct",
    discriminator: { column: "bucket_key", equals: "other" },
  });
});

test("unverified provider and semantic aliases remain blockers rather than guessed tables", () => {
  expect(listUnverifiedRetroactiveDescendantFamilies()).toEqual([
    "gold_reference_price_snapshots",
    "gold_reference_conversion_records",
    "external_payment_liability_evidence",
  ]);
  expect(getRetroactiveDescendantFamilyMapping("gold_reference_price_snapshots")).toMatchObject({ status: "not_verified", reason: "allocation_lineage_not_proven" });
  expect(getRetroactiveDescendantFamilyMapping("gold_reference_conversion_records")).toMatchObject({ status: "not_verified", reason: "allocation_lineage_not_proven" });
  expect(getRetroactiveDescendantFamilyMapping("external_payment_liability_evidence").status).toBe("not_verified");
});

test("verified physical mappings retain exact migration provenance", () => {
  const route = getRetroactiveDescendantFamilyMapping("stockout_order_snapshots");
  expect(route).toMatchObject({
    status: "verified_table",
    cursor: ["allocation_id", "snapshot_id"],
    table: "stockout_route_order_snapshots",
    migration: "migrations/0146_stockout_route_chains_and_order_snapshots.sql",
    allocationScope: "parent_join_required",
  });
  const association = getRetroactiveDescendantFamilyMapping("association_tahawy_rewards");
  expect(association).toMatchObject({
    status: "verified_table",
    cursor: ["id"],
    table: "association_reward_tahawy",
    migration: "migrations/0069_association_reward_tahawy_ledger.sql",
  });
});


test("every verified family declares a deterministic keyset cursor", () => {
  for (const mapping of Object.values(RETROACTIVE_DESCENDANT_FAMILY_MAP)) {
    if (mapping.status === "not_verified") continue;
    expect(mapping.cursor.length).toBeGreaterThan(0);
    expect(mapping.cursor.every((part) => part.length > 0)).toBe(true);
  }
  expect(getRetroactiveDescendantFamilyMapping("tahawy_aggregation_entries")).toMatchObject({
    allocationScope: "parent_join_required",
    cursor: ["source_entitlement_type", "source_entitlement_id", "id"],
  });
});


test("derived referral reserve balance view is covered independently from source ledgers", () => {
  expect(getRetroactiveDescendantFamilyMapping("commission_referral_reserve_balances")).toEqual({
    status: "verified_view",
    view: "commission_referral_reserve_balances",
    migration: "migrations/0150_transaction_referral_target_and_route_roles.sql",
    allocationScope: "direct",
    cursor: ["reserve_id"],
  });
});


test("legacy stockout intent and fulfilled evidence map to their original migration tables", () => {
  expect(getRetroactiveDescendantFamilyMapping("stockout_route_intents")).toMatchObject({
    status: "verified_table",
    table: "stockout_route_order_intents",
    migration: "migrations/0120_stockout_route_order_evidence.sql",
    allocationScope: "parent_join_required",
    cursor: ["allocation_id", "route_intent_id"],
  });
  expect(getRetroactiveDescendantFamilyMapping("stockout_legacy_fulfilled_evidence")).toMatchObject({
    status: "verified_table",
    table: "stockout_route_fulfilled_evidence",
    migration: "migrations/0120_stockout_route_order_evidence.sql",
    allocationScope: "direct",
    cursor: ["allocation_id"],
  });
});


test("FX evidence is allocation-scoped through order references and rate snapshots", () => {
  expect(getRetroactiveDescendantFamilyMapping("fx_conversion_records")).toMatchObject({
    status: "verified_table",
    table: "currency_conversions",
    migration: "migrations/0018_currency_conversion_snapshots.sql",
    allocationScope: "parent_join_required",
    cursor: ["id"],
    discriminator: { column: "reference_type", equals: "order" },
  });
  expect(getRetroactiveDescendantFamilyMapping("fx_rate_snapshots")).toMatchObject({
    status: "verified_table",
    table: "exchange_rate_snapshots",
    migration: "migrations/0018_currency_conversion_snapshots.sql",
    allocationScope: "parent_join_required",
    cursor: ["allocation_id", "conversion_id", "id"],
  });
});


test("allocation-joined cursor identities are backed by source SQL uniqueness constraints", () => {
  const migrationsDirectory = join(import.meta.dir, "../migrations");
  const readMigration = (name: string) => readFileSync(join(migrationsDirectory, name), "utf8");

  const root = readMigration("0005_merchant_association_pool.sql");
  expect(root).toContain("order_id TEXT NOT NULL UNIQUE REFERENCES orders(id)");

  const legacyStockout = readMigration("0120_stockout_route_order_evidence.sql");
  expect(legacyStockout).toContain("allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id)");
  expect(legacyStockout).toContain("route_intent_id TEXT NOT NULL UNIQUE REFERENCES stockout_route_order_intents(id)");

  const stockout = readMigration("0146_stockout_route_chains_and_order_snapshots.sql");
  expect(stockout).toContain("UNIQUE (chain_id, sequence_no)");
  expect(stockout).toContain("order_id TEXT NOT NULL UNIQUE REFERENCES orders(id)");
  expect(stockout).toContain("PRIMARY KEY (order_id, sequence_no)");
  expect(stockout).toContain("allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id)");

  const fx = readMigration("0018_currency_conversion_snapshots.sql");
  expect(fx).toContain("id TEXT PRIMARY KEY");
  expect(fx).toContain("UNIQUE (purpose, reference_type, reference_id, rate_snapshot_id)");

  const aggregation = readMigration("0072_tahawy_aggregation_book.sql");
  expect(aggregation).toContain("id TEXT PRIMARY KEY");
  expect(aggregation).toContain("source_entitlement_type TEXT NOT NULL");
  expect(aggregation).toContain("source_entitlement_id TEXT NOT NULL");
});

test("every direct family source exposes its allocation anchor in the reviewed DDL", () => {
  const migrationsDirectory = join(import.meta.dir, "../migrations");
  const readMigration = (name: string) => readFileSync(join(migrationsDirectory, name), "utf8");

  for (const [familyId, mapping] of Object.entries(RETROACTIVE_DESCENDANT_FAMILY_MAP)) {
    if (mapping.status === "not_verified" || mapping.allocationScope !== "direct") continue;
    const migrationName = mapping.migration.slice(mapping.migration.lastIndexOf("/") + 1);
    const sql = readMigration(migrationName);
    if (mapping.status === "verified_view") {
      const start = sql.indexOf(`CREATE VIEW ${mapping.view} AS`);
      const end = start < 0 ? -1 : sql.indexOf(";", start);
      const viewSql = start >= 0 && end >= 0 ? sql.slice(start, end) : "";
      expect(viewSql, familyId).toContain("allocation_id");
      expect(viewSql, familyId).toContain("cr.id AS reserve_id");
    } else {
      const declaration = `CREATE TABLE IF NOT EXISTS ${mapping.table} (`;
      const fallbackDeclaration = `CREATE TABLE ${mapping.table} (`;
      const start = Math.max(sql.indexOf(declaration), sql.indexOf(fallbackDeclaration));
      const end = start < 0 ? -1 : sql.indexOf(String.fromCharCode(10) + ");", start);
      const tableSql = start >= 0 && end >= 0 ? sql.slice(start, end) : "";
      if (mapping.cursor.length === 1 && mapping.cursor[0] === "id") {
        expect(tableSql, familyId).toContain("id TEXT PRIMARY KEY");
      } else if (mapping.cursor.length === 2
        && mapping.cursor[0] === "allocation_id" && mapping.cursor[1] === "id") {
        expect(tableSql, familyId).toContain("id TEXT PRIMARY KEY");
        expect(tableSql, familyId).toContain("allocation_id TEXT NOT NULL");
      } else {
        expect(mapping.cursor).toEqual(["allocation_id"]);
        expect(tableSql, familyId).toContain("allocation_id TEXT NOT NULL UNIQUE");
      }
      expect(tableSql, familyId).toContain("allocation_id TEXT");
    }
  }
});

test("every parent-joined family has an explicit allocation lineage path", () => {
  for (const [familyId, mapping] of Object.entries(RETROACTIVE_DESCENDANT_FAMILY_MAP)) {
    if (mapping.status === "not_verified" || mapping.allocationScope !== "parent_join_required") continue;
    expect(mapping.lineagePath?.length, familyId).toBeGreaterThan(0);
    expect(mapping.lineagePath?.every((step) => step.trim().length > 0), familyId).toBe(true);
  }
});


test("TAHAWY aggregation source lineage is restricted to the two declared entitlement types", () => {
  expect(getRetroactiveDescendantFamilyMapping("tahawy_aggregation_entries")).toMatchObject({
    status: "verified_table",
    allocationScope: "parent_join_required",
    discriminator: {
      column: "source_entitlement_type",
      oneOf: ["association_reward_tahawy", "referral_tree_reward"],
    },
  });
  const sql = readFileSync(join(import.meta.dir, "../migrations/0072_tahawy_aggregation_book.sql"), "utf8");
  expect(sql).toContain("'association_reward_tahawy'");
  expect(sql).toContain("'referral_tree_reward'");
  expect(sql).toContain("uq_tahawy_aggregation_source_claim");
});

test("TAHAWY aggregation source discriminator matches the migration CHECK and claim uniqueness index", () => {
  const sql = readFileSync(join(import.meta.dir, "../migrations/0072_tahawy_aggregation_book.sql"), "utf8");
  expect(sql).toContain("source_entitlement_type TEXT NOT NULL CHECK (source_entitlement_type IN (");
  expect(sql).toContain("'association_reward_tahawy'");
  expect(sql).toContain("'referral_tree_reward'");
  expect(sql).toContain("CREATE UNIQUE INDEX IF NOT EXISTS uq_tahawy_aggregation_source_claim");
  expect(sql).toContain("ON tahawy_aggregation_book_entries(");
  expect(sql).toContain("source_entitlement_type, source_entitlement_id");
  expect(sql).toContain("WHERE entry_kind = 'claim'");
});

test("TAHAWY Budget Surplus is a separate allocation-scoped ledger", () => {
  expect(getRetroactiveDescendantFamilyMapping("tahawy_budget_surplus_entries")).toMatchObject({
    status: "verified_table",
    table: "budget_surplus_tahawy_entries",
    migration: "migrations/0068_exact_tahawy_component_accrual_ledger.sql",
    allocationScope: "direct",
    cursor: ["id"],
  });
});


test("every verified schema mapping points to an existing full migration filename", () => {
  const migrationsDirectory = join(import.meta.dir, "../migrations");
  for (const [familyId, mapping] of Object.entries(RETROACTIVE_DESCENDANT_FAMILY_MAP)) {
    if (mapping.status === "not_verified") continue;
    const migrationFile = mapping.migration.replace(/^migrations\//, "");
    expect(existsSync(join(migrationsDirectory, migrationFile)), familyId).toBe(true);
  }
});


test("stockout descendant cursors are unique across allocation-to-snapshot-to-chain joins", () => {
  const migrationsDirectory = join(import.meta.dir, "../migrations");
  const sql = readFileSync(join(migrationsDirectory, "0146_stockout_route_chains_and_order_snapshots.sql"), "utf8");
  const mapping = (familyId: keyof typeof RETROACTIVE_DESCENDANT_FAMILY_MAP) =>
    getRetroactiveDescendantFamilyMapping(familyId);

  expect(mapping("stockout_order_snapshots")).toMatchObject({
    allocationScope: "parent_join_required",
    cursor: ["allocation_id", "snapshot_id"],
  });
  expect(mapping("stockout_route_chains")).toMatchObject({
    allocationScope: "parent_join_required",
    cursor: ["allocation_id", "chain_id"],
  });
  expect(mapping("stockout_route_hops")).toMatchObject({
    allocationScope: "parent_join_required",
    cursor: ["allocation_id", "chain_id", "sequence_no"],
  });
  expect(mapping("stockout_order_snapshot_hops")).toMatchObject({
    allocationScope: "parent_join_required",
    cursor: ["allocation_id", "sequence_no"],
  });

  expect(sql).toContain("order_id TEXT NOT NULL UNIQUE REFERENCES orders(id)");
  expect(sql).toContain("snapshot_id TEXT NOT NULL UNIQUE REFERENCES stockout_route_order_snapshots(id)");
  expect(sql).toContain("allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id)");
  expect(sql).toContain("UNIQUE (id, order_id, chain_id)");
  expect(sql).toContain("UNIQUE (chain_id, sequence_no)");
  expect(sql).toContain("PRIMARY KEY (order_id, sequence_no)");
  expect(sql).toContain("UNIQUE (order_id, hop_id)");
  expect(sql).toContain("FOREIGN KEY (snapshot_id, order_id, chain_id)");
  expect(sql).toContain("FOREIGN KEY (chain_id, hop_id)");
});



test("restock events and horizontal entitlements are separate allocation-lineage families", () => {
  expect(getRetroactiveDescendantFamilyMapping("stockout_restock_events")).toMatchObject({
    status: "verified_table",
    table: "product_inventory_restock_events",
    migration: "migrations/0172_product_inventory_restock_events.sql",
    allocationScope: "parent_join_required",
    cursor: ["merchant_id", "canonical_product_id", "restock_epoch", "id"],
  });
  expect(getRetroactiveDescendantFamilyMapping("stockout_horizontal_entitlements")).toMatchObject({
    status: "verified_table",
    table: "stockout_horizontal_entitlements",
    migration: "migrations/0174_stockout_horizontal_entitlement_epoch_cap.sql",
    allocationScope: "direct",
    cursor: ["allocation_id", "id"],
  });
  const restockMigration = readFileSync(join(import.meta.dir, "../migrations/0172_product_inventory_restock_events.sql"), "utf8");
  const entitlementMigration = readFileSync(join(import.meta.dir, "../migrations/0174_stockout_horizontal_entitlement_epoch_cap.sql"), "utf8");
  const exactSalesGuard = readFileSync(join(import.meta.dir, "../migrations/0176_horizontal_entitlement_exact_sales_guard.sql"), "utf8");
  const beneficiarySubsetGuard = readFileSync(join(import.meta.dir, "../migrations/0177_horizontal_beneficiary_source_subset_guard.sql"), "utf8");
  const entitlementCommitGuard = readFileSync(join(import.meta.dir, "../migrations/0178_horizontal_entitlement_required_for_settlement_commit.sql"), "utf8");
  expect(restockMigration).toContain("CREATE TABLE IF NOT EXISTS product_inventory_restock_events");
  expect(entitlementMigration).toContain("CREATE TABLE IF NOT EXISTS stockout_horizontal_entitlements");
  expect(entitlementMigration).toContain(">= 3");

  // The cap is global across allocations: it is keyed only by merchant,
  // canonical product and restock epoch, never by the competing allocation.
  const entitlementCapTrigger = entitlementMigration.match(
    /CREATE TRIGGER IF NOT EXISTS trg_stockout_horizontal_entitlement_cap([\s\S]*?)END;/,
  )?.[1] ?? "";
  expect(entitlementCapTrigger).toContain("existing.beneficiary_merchant_id=NEW.beneficiary_merchant_id");
  expect(entitlementCapTrigger).toContain("existing.canonical_product_id=NEW.canonical_product_id");
  expect(entitlementCapTrigger).toContain("existing.restock_epoch=NEW.restock_epoch");
  expect(entitlementCapTrigger).not.toContain("existing.allocation_id=NEW.allocation_id");

  // The reward admission guard must use the same global cap before the
  // entitlement AFTER INSERT trigger attempts to append its ledger row.
  const rewardAdmissionTrigger = entitlementMigration.match(
    /CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_requires_horizontal_entitlement([\s\S]*?)END;/,
  )?.[1] ?? "";
  expect(rewardAdmissionTrigger).toContain("existing.beneficiary_merchant_id=hop.source_merchant_id");
  expect(rewardAdmissionTrigger).toContain("existing.canonical_product_id=hop.canonical_product_id");
  expect(rewardAdmissionTrigger).toContain("existing.restock_epoch=hop.source_restock_epoch");
  expect(rewardAdmissionTrigger).not.toContain("existing.allocation_id=NEW.allocation_id");
  expect(exactSalesGuard).toContain("confirmed_fulfilled_sales<=");
  expect(exactSalesGuard).toContain("completed.status='fulfilled'");
  expect(beneficiarySubsetGuard).toContain("unique subset of verified source merchants");
  expect(entitlementCommitGuard).toContain("BEFORE UPDATE OF status ON commission_referral_settlements");
  expect(entitlementCommitGuard).toContain("stockout_horizontal_entitlements");
  expect(entitlementCommitGuard).toContain("horizontalEntitlementRequired");
  expect(entitlementCommitGuard).toContain("sourceRestockEpoch");
  expect(entitlementCommitGuard).toContain("fulfillmentEvidenceId");
  expect(entitlementCommitGuard).toContain("legacyRouteId");
  expect(entitlementCommitGuard).toContain("$.orderId");
  expect(entitlementCommitGuard).toContain("$.allocationId");
  expect(entitlementCommitGuard).toContain("stockout_route_legacy_hop_links");
  expect(entitlementCommitGuard).toContain("stockout_route_order_fulfillment_evidence evidence");
  expect(entitlementCommitGuard).toContain("stockout_route_order_snapshot_hops snapshot_hop");
  expect(entitlementCommitGuard).toContain("stockout_route_hops hop");
  expect(entitlementCommitGuard).toContain("stockout_referral_routes legacy_route");
  expect(entitlementCommitGuard).toContain("legacy_route.identity_verified=1");
  expect(entitlementCommitGuard).toContain("legacy_route.receiving_merchant_id=hop.receiving_merchant_id");
  expect(entitlementCommitGuard).toContain("legacy_route.receiving_product_id=hop.receiving_product_id");
  expect(entitlementCommitGuard).toContain("hop.sequence_no=snapshot_hop.sequence_no");
  expect(entitlementCommitGuard).toContain("$.sequenceNo");
  const reversalGuard = readFileSync(join(import.meta.dir, "../migrations/0179_block_unverified_referral_reward_reversals.sql"), "utf8");
  expect(reversalGuard).toContain("trg_referral_tree_reward_reversal_requires_compensation_workflow");
  expect(reversalGuard).toContain("trg_transaction_referral_reward_reversal_requires_compensation_workflow");
  expect(reversalGuard).toContain("trg_referral_tree_reward_reversal_status_insert_guard");
  expect(reversalGuard).toContain("trg_transaction_referral_reward_reversal_status_insert_guard");
  expect(reversalGuard).toContain("trg_referral_tree_reward_reversal_terminal_state_immutable");
  expect(reversalGuard).toContain("trg_transaction_referral_reward_reversal_terminal_state_immutable");
  expect(reversalGuard.match(/NEW.status IN \('cancelled','reversed'\)/g) ?? []).toHaveLength(4);
  expect(reversalGuard).toContain("status-only reversal is blocked");
  const treePayoutGuard = readFileSync(join(import.meta.dir, "../migrations/0180_referral_tree_reward_payout_disabled.sql"), "utf8");
  expect(treePayoutGuard).toContain("trg_referral_tree_reward_no_payout_insert");
  expect(treePayoutGuard).toContain("trg_referral_tree_reward_no_payout_update");
  expect(treePayoutGuard.match(/NEW.status IN \\('eligible','payable','paid'\\)/g) ?? []).toHaveLength(2);
  expect(treePayoutGuard).toContain("payout is disabled");
  expect(entitlementCommitGuard).toContain("legacy_route.source_restock_epoch=hop.source_restock_epoch");
  expect(entitlementCommitGuard.match(/FROM stockout_route_legacy_hop_links legacy_link/g) ?? []).toHaveLength(1);
  const legacyHopLinks = readFileSync(join(import.meta.dir, "../migrations/0146_stockout_route_chains_and_order_snapshots.sql"), "utf8");
  expect(legacyHopLinks).toContain("route_id TEXT PRIMARY KEY REFERENCES stockout_referral_routes(id)");
  expect(legacyHopLinks).toContain("hop_id TEXT NOT NULL UNIQUE");
});

test("horizontal referral route participants retain allocation and exact hop-role identity", () => {
  const migrationsDirectory = join(import.meta.dir, "../migrations");
  const referral = readFileSync(join(migrationsDirectory, "0150_transaction_referral_target_and_route_roles.sql"), "utf8");
  const settlement = readFileSync(join(migrationsDirectory, "0122_referral_reserve_reclassification_ledger.sql"), "utf8");
  const audit = readFileSync(join(migrationsDirectory, "0143_referral_settlement_actor_audit_ledger.sql"), "utf8");

  expect(getRetroactiveDescendantFamilyMapping("transaction_referral_route_participants")).toMatchObject({
    status: "verified_table",
    table: "transaction_referral_reward_route_participants",
    migration: "migrations/0150_transaction_referral_target_and_route_roles.sql",
    allocationScope: "direct",
    cursor: ["id"],
  });

  expect(referral).toContain("allocation_id TEXT NOT NULL REFERENCES commission_allocations(id)");
  expect(referral).toContain("fulfillment_evidence_id TEXT NOT NULL");
  expect(referral).toContain("order_snapshot_id TEXT NOT NULL");
  expect(referral).toContain("hop_id TEXT NOT NULL");
  expect(referral).toContain("participant_role TEXT NOT NULL CHECK (participant_role IN ('source','receiver'))");
  expect(referral).toContain("UNIQUE (reward_id,order_snapshot_id,hop_id,participant_role)");
  expect(referral).toContain("e.allocation_id=NEW.allocation_id");
  expect(referral).toContain("sh.hop_id=NEW.hop_id AND sh.sequence_no=NEW.sequence_no");
  expect(referral).toContain("h.source_merchant_id=NEW.source_merchant_id");
  expect(referral).toContain("h.receiving_merchant_id=NEW.receiving_merchant_id");

  expect(settlement).toContain("allocation_id TEXT NOT NULL REFERENCES commission_allocations(id)");
  expect(settlement).toContain("reserve_id TEXT NOT NULL REFERENCES commission_reserves(id)");
  expect(audit).toContain("allocation_id TEXT NOT NULL REFERENCES commission_allocations(id)");
  expect(audit).toContain("settlement_id TEXT NOT NULL UNIQUE REFERENCES commission_referral_settlements(id)");
});


test("referral tree path evidence reconciles exactly to aggregate rewards before settlement commit", () => {
  const migrationsDirectory = join(import.meta.dir, "../migrations");
  const paths = readFileSync(join(migrationsDirectory, "0148_referral_tree_path_contributions.sql"), "utf8");
  const settlement = readFileSync(join(migrationsDirectory, "0122_referral_reserve_reclassification_ledger.sql"), "utf8");

  expect(getRetroactiveDescendantFamilyMapping("referral_tree_path_contributions")).toMatchObject({
    status: "verified_table",
    table: "referral_tree_reward_path_contributions",
    migration: "migrations/0148_referral_tree_path_contributions.sql",
    allocationScope: "direct",
    cursor: ["id"],
  });
  expect(paths).toContain("allocation_id TEXT NOT NULL REFERENCES commission_allocations(id)");
  expect(paths).toContain("aggregate_reward_id TEXT NOT NULL REFERENCES referral_tree_rewards(id)");
  expect(paths).toContain("UNIQUE (allocation_id,beneficiary_user_id,path_kind,subject_path_key)");
  expect(paths).toContain("weight_numerator=(1 << depth_from_root)");
  expect(paths).toContain("NEW.amount_minor<=reward.amount_minor");
  expect(paths).toContain("CREATE TRIGGER trg_commission_referral_settlement_path_contributions_commit_guard");
  expect(paths).toContain("SUM(path.amount_minor)");
  expect(paths).toContain(")<>reward.amount_minor");
  expect(paths).toContain("referral settlement requires exact aggregate-to-path contribution equality");

  expect(settlement).toContain("CREATE TRIGGER trg_commission_referral_settlement_commit_guard");
  expect(settlement).toContain("referral settlement requires complete conserved held destinations");
  expect(settlement).toContain("a.referral_tree_share_minor");
  expect(settlement).toContain("a.transaction_referral_share_minor");
  expect(settlement).toContain("r.amount_minor");
});

test("horizontal entitlement policy keeps slots consumed after reward reversal until a new restock epoch", () => {
  const migrationsDirectory = join(import.meta.dir, "../migrations");
  const entitlementMigration = readFileSync(
    join(migrationsDirectory, "0174_stockout_horizontal_entitlement_epoch_cap.sql"),
    "utf8",
  );
  const restockMigration = readFileSync(
    join(migrationsDirectory, "0172_product_inventory_restock_events.sql"),
    "utf8",
  );

  // Entitlement rows are append-only: reward status changes cannot release a slot.
  expect(entitlementMigration).toContain("CREATE TRIGGER IF NOT EXISTS trg_stockout_horizontal_entitlement_immutable");
  expect(entitlementMigration).toContain("CREATE TRIGGER IF NOT EXISTS trg_stockout_horizontal_entitlement_no_delete");
  expect(entitlementMigration).toContain("CREATE TRIGGER IF NOT EXISTS trg_stockout_horizontal_entitlements_no_replace");
  expect(entitlementMigration).not.toContain("DELETE FROM stockout_horizontal_entitlements");
  expect(entitlementMigration).not.toContain("UPDATE stockout_horizontal_entitlements");

  // Only an explicit zero-to-positive inventory event advances the epoch;
  // order cancellation/restoration is not a qualifying restock event.
  expect(restockMigration).toContain("previous_stock=0");
  expect(restockMigration).toContain("resulting_stock>0");
  expect(restockMigration).toContain("restock_epoch");
});

