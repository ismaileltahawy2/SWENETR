import { Database } from "bun:sqlite";
import { afterAll, expect, test } from "bun:test";
import { calculateCommissionRateRestatementPreview } from "../src/lib/commerce/commission-restatement-preview";
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { applyTestMigration } from "./helpers/apply-test-migration";

const migrationDir = new URL("../migrations/", import.meta.url).pathname;
const migrationFiles = readdirSync(migrationDir)
  .filter((name) => /^\d+_.*\.sql$/.test(name))
  .sort();

const ROUNDING_GROSS_SAMPLES = [50, 150, 250, 350, 450, 550, 950, 1_050, 9_999, 10_001, 9_007_199_254_740_989, 9_007_199_254_740_991];

const fixtureDirectory = mkdtempSync(join(tmpdir(), "swenetr-rate-restatement-"));
const baselinePaths = new Map<string, string>();
let nextDatabaseId = 0;

function buildHistoricalAllocationBaseline(databasePath: string, additionalGrossMinor: number[]) {
  const db = new Database(databasePath);
  db.exec("PRAGMA foreign_keys = ON");
  const preRateMigrations = migrationFiles.filter((name) =>
    name < "0133_versioned_commission_rate_rebuild.sql"
  );
  const postPreviewMigrations = migrationFiles.filter((name) =>
    name > "0134_commission_rate_restatement_preview.sql"
  );
  const applyMigrationFiles = (files: string[]) => {
    for (const file of files) {
      const sql = readFileSync(join(migrationDir, file), "utf8");
      if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
    }
  };
  applyMigrationFiles(preRateMigrations);
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
    .run("restatement-merchant", "Restatement Merchant", "restatement@example.test", "hash", "salt", "merchant");
  db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,'active')")
    .run("restatement-product", "restatement-merchant", "Restatement Product", 100_000, "EGP", 2);
  db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
    .run("restatement-order", "restatement-product", "restatement-merchant", "Buyer", "0000000000", "Test", 1, 100_000, 100_000, 100_000, "EGP");
  db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("restatement-source", "restatement-order", "restatement-source-key", "EGP", 100_000, 1_000, 500, 400, 100);
  db.query("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) VALUES (?,?,?,?,?)")
    .run("restatement-source-reserve", "restatement-source", "referral", 395, "held_for_review");
  db.query("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) VALUES (?,?,?,?,?,?,?)")
    .run("restatement-source-surplus", "restatement-source", "referral", 5, "EGP", "no_referral_attribution", "restatement-source-surplus-key");

  for (let index = 0; index < additionalGrossMinor.length; index += 1) {
    const grossMinor = additionalGrossMinor[index];
    const suffix = "rounding-" + index;
    const commissionMinor = Number((BigInt(grossMinor) * 100n + 5_000n) / 10_000n);
    const legacyWeights = [
      { key: "project", weight: 50 },
      { key: "referral", weight: 40 },
      { key: "association", weight: 10 },
    ] as const;
    const commissionBigInt = BigInt(commissionMinor);
    const legacyBases = legacyWeights.map((component, sortOrder) => ({
      ...component,
      sortOrder,
      base: commissionBigInt * BigInt(component.weight) / 100n,
      remainder: commissionBigInt * BigInt(component.weight) % 100n,
    }));
    let undistributed = commissionBigInt - legacyBases.reduce((sum, component) => sum + component.base, 0n);
    const legacyShares = new Map(legacyBases.map((component) => [component.key, component.base]));
    for (const component of [...legacyBases].sort((a, b) =>
      a.remainder === b.remainder ? a.sortOrder - b.sortOrder : a.remainder > b.remainder ? -1 : 1
    )) {
      if (undistributed <= 0n) break;
      legacyShares.set(component.key, (legacyShares.get(component.key) ?? 0n) + 1n);
      undistributed -= 1n;
    }
    const projectShareMinor = Number(legacyShares.get("project"));
    const referralShareMinor = Number(legacyShares.get("referral"));
    const associationPoolMinor = Number(legacyShares.get("association"));
    const merchantId = "rounding-merchant-" + suffix;
    const productId = "rounding-product-" + suffix;
    const orderId = "rounding-order-" + suffix;
    const allocationId = "rounding-allocation-" + suffix;

    db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)")
      .run(merchantId, "Rounding Merchant", suffix + "@example.test", "hash", "salt", "merchant");
    db.query("INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES (?,?,?,?,?,?,'active')")
      .run(productId, merchantId, "Rounding Product", grossMinor, "EGP", 2);
    db.query("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,'accepted')")
      .run(orderId, productId, merchantId, "Buyer", "0000000000", "Test", 1, grossMinor, grossMinor, grossMinor, "EGP");
    db.query("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(allocationId, orderId, allocationId + "-key", "EGP", grossMinor, commissionMinor, projectShareMinor, referralShareMinor, associationPoolMinor);
  }
  const rateMigration = readFileSync(join(migrationDir, "0133_versioned_commission_rate_rebuild.sql"), "utf8");
  applyTestMigration(db, "0133_versioned_commission_rate_rebuild.sql", rateMigration);
  const previewMigration = readFileSync(join(migrationDir, "0134_commission_rate_restatement_preview.sql"), "utf8");
  applyTestMigration(db, "0134_commission_rate_restatement_preview.sql", previewMigration);
  applyMigrationFiles(postPreviewMigrations);
  return db;
}

function insertPreview(db: Database, id = "restatement-preview") {
  db.query("INSERT INTO commission_rate_restatement_previews (id,source_allocation_id,source_order_id,idempotency_key,source_rate_rule_version,target_rate_rule_version,source_split_rule_version,target_split_rule_version,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(id, "restatement-source", "restatement-order", id + "-key", "commission-rate-v1-100bp", "commission-rate-v2-250bp", "commission-split-v1-50-40-10", "commission-split-v2-50-20-20-10", "EGP", 100_000, 1_000, 2_500, 1_500);
}

function createDatabaseWithHistoricalAllocation(additionalGrossMinor: number[] = []) {
  const baselineKey = JSON.stringify(additionalGrossMinor);
  let baselinePath = baselinePaths.get(baselineKey);
  if (!baselinePath) {
    baselinePath = join(fixtureDirectory, `baseline-${baselinePaths.size + 1}.sqlite`);
    const baseline = buildHistoricalAllocationBaseline(baselinePath, additionalGrossMinor);
    baseline.close();
    baselinePaths.set(baselineKey, baselinePath);
  }

  const casePath = join(fixtureDirectory, `case-${++nextDatabaseId}.sqlite`);
  copyFileSync(baselinePath, casePath);
  const db = new Database(casePath);
  db.exec("PRAGMA foreign_keys = ON");
  return db;
}

// Warm both historical fixture variants during module setup. The costly
// migration replay is excluded from individual test execution deadlines.
for (const samples of [[], ROUNDING_GROSS_SAMPLES]) {
  const warmup = createDatabaseWithHistoricalAllocation(samples);
  warmup.close();
}

afterAll(() => rmSync(fixtureDirectory, { recursive: true, force: true }));


test("0134 records a 2.5% preview without rewriting the 1% source allocation", () => {
  const db = createDatabaseWithHistoricalAllocation();
  try {
    insertPreview(db);
    const row = db.query("SELECT source_allocation_id,source_commission_minor,target_commission_minor,total_delta_minor,precision_provenance FROM commission_rate_restatement_previews").get();
    expect(row).toEqual({
      source_allocation_id: "restatement-source",
      source_commission_minor: 1_000,
      target_commission_minor: 2_500,
      total_delta_minor: 1_500,
      precision_provenance: "legacy_unknown",
    });
    expect(db.query("SELECT commission_minor,commission_rate_rule_version FROM commission_allocations WHERE id='restatement-source'").get())
      .toEqual({ commission_minor: 1_000, commission_rate_rule_version: "commission-rate-v1-100bp" });
    expect(db.query("SELECT id,allocation_id,bucket_key,amount_minor,reason,status FROM commission_reserves WHERE id='restatement-source-reserve'").get())
      .toEqual({
        id: "restatement-source-reserve",
        allocation_id: "restatement-source",
        bucket_key: "referral",
        amount_minor: 395,
        reason: "held_for_review",
        status: "reserved",
      });
    expect(db.query("SELECT id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key FROM budget_surplus_entries WHERE id='restatement-source-surplus'").get())
      .toEqual({
        id: "restatement-source-surplus",
        allocation_id: "restatement-source",
        bucket_key: "referral",
        amount_minor: 5,
        currency: "EGP",
        reason: "no_referral_attribution",
        idempotency_key: "restatement-source-surplus-key",
      });
  } finally {
    db.close();
  }
});

test("0134 reconciliation view keeps aggregate referral source separate from target detail", () => {
  const db = createDatabaseWithHistoricalAllocation();
  try {
    insertPreview(db);
    expect(() => db.query("INSERT INTO commission_rate_restatement_preview_components (id,restatement_id,component_key,reconciliation_role,source_minor,target_minor,delta_minor) VALUES (?,?,?,?,?,?,?)")
      .run("component-project-invalid", "restatement-preview", "project", "aggregate", 499, 1_250, 751))
      .toThrow(/restatement component does not match the versioned source and target splits/);
    const values = [
      ["project", "aggregate", 500, 1_250, 750],
      ["referral_aggregate", "aggregate", 400, 1_000, 600],
      ["association", "aggregate", 100, 250, 150],
      ["referral_tree_target", "target_detail", null, 500, null],
      ["transaction_referral_target", "target_detail", null, 500, null],
    ];
    for (const [key, role, source, target, delta] of values) {
      db.query("INSERT INTO commission_rate_restatement_preview_components (id,restatement_id,component_key,reconciliation_role,source_minor,target_minor,delta_minor) VALUES (?,?,?,?,?,?,?)")
        .run("component-" + key, "restatement-preview", key, role, source, target, delta);
    }
    expect(db.query("SELECT component_count,aggregate_source_minor,aggregate_target_minor,aggregate_delta_minor,referral_target_detail_minor,reconciliation_state FROM commission_rate_restatement_preview_reconciliation").get())
      .toEqual({
        component_count: 5,
        aggregate_source_minor: 1_000,
        aggregate_target_minor: 2_500,
        aggregate_delta_minor: 1_500,
        referral_target_detail_minor: 1_000,
        reconciliation_state: "balanced",
      });
  } finally {
    db.close();
  }
});

test("0134 leaves an incomplete preview explicitly non-balanced", () => {
  const db = createDatabaseWithHistoricalAllocation();
  try {
    insertPreview(db);
    expect(db.query("SELECT component_count,reconciliation_state FROM commission_rate_restatement_preview_reconciliation").get())
      .toEqual({ component_count: 0, reconciliation_state: "incomplete_or_unbalanced" });
  } finally {
    db.close();
  }
});

test("0134 refuses to claim verified precision without a currency registry", () => {
  const db = createDatabaseWithHistoricalAllocation();
  try {
    expect(() => db.query("INSERT INTO commission_rate_restatement_previews (id,source_allocation_id,source_order_id,idempotency_key,source_rate_rule_version,target_rate_rule_version,source_split_rule_version,target_split_rule_version,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor,precision_provenance) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("precision-claim-preview", "restatement-source", "restatement-order", "precision-claim-key", "commission-rate-v1-100bp", "commission-rate-v2-250bp", "commission-split-v1-50-40-10", "commission-split-v2-50-20-20-10", "EGP", 100_000, 1_000, 2_500, 1_500, "verified"))
      .toThrow();
  } finally {
    db.close();
  }
});

test("0134 rejects a preview not backed by an immutable historical v1 allocation", () => {
  const db = createDatabaseWithHistoricalAllocation();
  try {
    expect(() => db.query("INSERT INTO commission_rate_restatement_previews (id,source_allocation_id,source_order_id,idempotency_key,source_rate_rule_version,target_rate_rule_version,source_split_rule_version,target_split_rule_version,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("bad-preview", "missing-allocation", "restatement-order", "bad-preview-key", "commission-rate-v1-100bp", "commission-rate-v2-250bp", "commission-split-v1-50-40-10", "commission-split-v2-50-20-20-10", "EGP", 100_000, 1_000, 2_500, 1_500))
      .toThrow(/restatement preview must match an immutable historical v1 allocation/);
  } finally {
    db.close();
  }
});

test("0134 makes preview headers and components immutable and idempotent", () => {
  const db = createDatabaseWithHistoricalAllocation();
  try {
    insertPreview(db);
    expect(() => insertPreview(db)).toThrow();
    expect(() => db.query("UPDATE commission_rate_restatement_previews SET total_delta_minor=1 WHERE id='restatement-preview'").run())
      .toThrow(/commission restatement previews are immutable/);
    db.query("INSERT INTO commission_rate_restatement_preview_components (id,restatement_id,component_key,reconciliation_role,source_minor,target_minor,delta_minor) VALUES (?,?,?,?,?,?,?)")
      .run("component-project", "restatement-preview", "project", "aggregate", 500, 1_250, 750);
    expect(() => db.query("UPDATE commission_rate_restatement_preview_components SET delta_minor=0 WHERE id='component-project'").run())
      .toThrow(/commission restatement preview components are immutable/);
    expect(() => db.query("DELETE FROM commission_rate_restatement_previews WHERE id='restatement-preview'").run())
      .toThrow(/commission restatement previews cannot be deleted/);
  } finally {
    db.close();
  }
});

test("0134 SQL reconciliation matches the pure calculator across rounding boundaries", () => {
  const grossSamples = ROUNDING_GROSS_SAMPLES;
  const db = createDatabaseWithHistoricalAllocation(grossSamples);
  try {
    for (let index = 0; index < grossSamples.length; index += 1) {
      const grossMinor = grossSamples[index];
      const suffix = "rounding-" + index;
      const sourceCommissionMinor = Number((BigInt(grossMinor) * 100n + 5_000n) / 10_000n);
      const targetCommissionMinor = Number((BigInt(grossMinor) * 250n + 5_000n) / 10_000n);
      const allocationId = "rounding-allocation-" + suffix;
      const orderId = "rounding-order-" + suffix;
      const previewId = "rounding-preview-" + suffix;

      db.query(
        "INSERT INTO commission_rate_restatement_previews (id,source_allocation_id,source_order_id,idempotency_key,source_rate_rule_version,target_rate_rule_version,source_split_rule_version,target_split_rule_version,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        previewId,
        allocationId,
        orderId,
        previewId + "-key",
        "commission-rate-v1-100bp",
        "commission-rate-v2-250bp",
        "commission-split-v1-50-40-10",
        "commission-split-v2-50-20-20-10",
        "EGP",
        grossMinor,
        sourceCommissionMinor,
        targetCommissionMinor,
        targetCommissionMinor - sourceCommissionMinor,
      );

      const sqlComponents = db.query(
        `SELECT component_key AS componentKey,
                reconciliation_role AS reconciliationRole,
                source_minor AS sourceMinor,
                target_minor AS targetMinor,
                delta_minor AS deltaMinor
         FROM commission_rate_restatement_preview_expected_components
         WHERE restatement_id = ?
         ORDER BY CASE component_key
           WHEN 'project' THEN 0
           WHEN 'referral_aggregate' THEN 1
           WHEN 'association' THEN 2
           WHEN 'referral_tree_target' THEN 3
           ELSE 4 END`,
      ).all(previewId);
      const calculated = calculateCommissionRateRestatementPreview({
        allocationId,
        orderId,
        currency: "EGP",
        grossMinor,
        commissionMinor: sourceCommissionMinor,
        commissionRateRuleVersion: "commission-rate-v1-100bp",
        splitRuleVersion: "commission-split-v1-50-40-10",
      });
      expect(sqlComponents).toEqual(calculated.components);

      for (const [componentIndex, component] of sqlComponents.entries()) {
        db.query(
          "INSERT INTO commission_rate_restatement_preview_components (id,restatement_id,component_key,reconciliation_role,source_minor,target_minor,delta_minor) VALUES (?,?,?,?,?,?,?)",
        ).run(
          previewId + "-component-" + componentIndex,
          previewId,
          component.componentKey,
          component.reconciliationRole,
          component.sourceMinor,
          component.targetMinor,
          component.deltaMinor,
        );
      }
      expect(db.query(
        "SELECT component_count,reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE restatement_id=?",
      ).get(previewId)).toEqual({
        component_count: 5,
        reconciliation_state: "balanced",
      });
    }
  } finally {
    db.close();
  }
});

test("0134 failed preview component batch leaves no orphan header and permits a clean idempotent retry", () => {
  const db = createDatabaseWithHistoricalAllocation();
  try {
    const preview = calculateCommissionRateRestatementPreview({
      allocationId: "restatement-source",
      orderId: "restatement-order",
      currency: "EGP",
      grossMinor: 100_000,
      commissionMinor: 1_000,
      commissionRateRuleVersion: "commission-rate-v1-100bp",
      splitRuleVersion: "commission-split-v1-50-40-10",
    });
    const writePreviewBatch = (injectFailure: boolean) => db.transaction(() => {
      db.query(
        "INSERT INTO commission_rate_restatement_previews (id,source_allocation_id,source_order_id,idempotency_key,source_rate_rule_version,target_rate_rule_version,source_split_rule_version,target_split_rule_version,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        "atomic-preview",
        preview.sourceAllocationId,
        preview.sourceOrderId,
        "commission-rate-restatement-preview:restatement-source:commission-rate-v2-250bp",
        preview.sourceRateRuleVersion,
        preview.targetRateRuleVersion,
        preview.sourceSplitRuleVersion,
        preview.targetSplitRuleVersion,
        preview.currency,
        preview.grossMinor,
        preview.sourceCommissionMinor,
        preview.targetCommissionMinor,
        preview.totalDeltaMinor,
      );
      for (const [index, component] of preview.components.entries()) {
        db.query(
          "INSERT INTO commission_rate_restatement_preview_components (id,restatement_id,component_key,reconciliation_role,source_minor,target_minor,delta_minor) VALUES (?,?,?,?,?,?,?)",
        ).run(
          "atomic-component-" + index,
          "atomic-preview",
          component.componentKey,
          component.reconciliationRole,
          component.sourceMinor,
          component.targetMinor,
          injectFailure && index === preview.components.length - 1
            ? (component.deltaMinor ?? 0) + 1
            : component.deltaMinor,
        );
      }
    })();

    expect(() => writePreviewBatch(true)).toThrow(
      /restatement component does not match the versioned source and target splits/,
    );
    expect(db.query("SELECT COUNT(*) AS count FROM commission_rate_restatement_previews").get())
      .toEqual({ count: 0 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_rate_restatement_preview_components").get())
      .toEqual({ count: 0 });

    writePreviewBatch(false);
    expect(db.query(
      "SELECT component_count,reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE restatement_id='atomic-preview'",
    ).get()).toEqual({ component_count: 5, reconciliation_state: "balanced" });
    expect(() => writePreviewBatch(false)).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM commission_rate_restatement_previews").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM commission_rate_restatement_preview_components").get())
      .toEqual({ count: 5 });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
