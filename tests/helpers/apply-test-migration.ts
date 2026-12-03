import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { snapshotCommissionPayerTahawyOrderLine } from "../../src/lib/commerce/commission-payer-tahawy";

type TriggerRow = {
  name: string;
  sql: string;
};

/**
 * Apply one migration in the Bun SQLite test harness.
 *
 * Bun SQLite reparses triggers attached to other tables while 0133 rebuilds
 * commission_allocations. Temporarily detach every external trigger whose SQL
 * references that table, run the transactional rebuild, then restore the exact
 * stored trigger SQL. This is a test-harness compatibility shim only; it does
 * not alter the production migration or its D1 execution path.
 */

/**
 * Full-chain commerce tests need an explicitly approved EGP registry fixture.
 * Migration 0282 intentionally leaves the bootstrap definition pending; tests
 * must model the separate owner approval and registry activation instead of
 * weakening the production product/order currency guards.
 *
 * This fixture is test-only and is never applied by production migrations.
 */
export function seedApprovedEgpCurrencyFixture(db: Database): string {
  const sourceRelease = "TEST-SIX-LIST-ONE-EGP-818";
  const canonicalDefinitionId = "egp-owner-approved-v1";
  const sourceSha256 = "0".repeat(64);
  const actor = "test-owner";
  const reason = "Test fixture for explicit owner approval of EGP ISO 4217 818 at two decimal places";
  const timestamp = "2026-11-27T00:00:00.000Z";

  const current = db.query(`
    SELECT c.definition_version_id,c.registry_status,d.minor_unit_precision
    FROM currency_definition_registry_current c
    LEFT JOIN currency_definition_versions d ON d.id=c.definition_version_id
    WHERE c.currency_code='EGP'
  `).get() as { definition_version_id: string | null; registry_status: string; minor_unit_precision: number | null } | null;

  if (current?.registry_status === "active" && current.minor_unit_precision === 2 && current.definition_version_id === canonicalDefinitionId) {
    const definitionId = current.definition_version_id;
    db.query(`
      UPDATE products SET currency_minor_unit_precision=2,currency_definition_version_id=?
      WHERE currency='EGP'
    `).run(definitionId);
    const escapedId = definitionId.replaceAll("'", "''");
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS test_products_seed_approved_egp_currency
      BEFORE INSERT ON products
      WHEN NEW.currency='EGP' AND NEW.currency_definition_version_id IS NULL
      BEGIN
        INSERT INTO products (
          id,owner_id,title,description,category,price_minor,currency,stock,status,
          created_at,canonical_product_id,deleted_at,currency_minor_unit_precision,currency_definition_version_id
        ) VALUES (
          NEW.id,NEW.owner_id,NEW.title,NEW.description,NEW.category,NEW.price_minor,
          NEW.currency,NEW.stock,NEW.status,NEW.created_at,NEW.canonical_product_id,NEW.deleted_at,2,
          '${escapedId}'
        );
        SELECT RAISE(IGNORE);
      END;
    `);
    return definitionId;
  }

  let definition = db.query(`
    SELECT id,minor_unit_precision FROM currency_definition_versions
    WHERE id=? AND currency_code='EGP' AND approval_status='approved' AND minor_unit_precision=2
  `).get(canonicalDefinitionId) as { id: string; minor_unit_precision: number } | null;
  if (!definition) {
    const proposedId = canonicalDefinitionId;
    db.query(`
      INSERT OR IGNORE INTO currency_definition_versions (
        id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,
        source_uri,source_release,source_evidence_reference,approval_status,
        effective_at,approved_by,approved_at,approval_reason
      ) VALUES (
        ?, 'EGP', '818', 2, 'SIX_ISO_4217_MAINTENANCE_AGENCY',
        'https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html',
        ?, 'test-only owner approval fixture; ISO 4217 EGP 818 precision 2',
        'approved', ?, ?, ?, ?
      )
    `).run(proposedId, sourceRelease, timestamp, actor, timestamp, reason);
    definition = db.query(`
      SELECT id,minor_unit_precision FROM currency_definition_versions
      WHERE id=? AND currency_code='EGP' AND approval_status='approved' AND minor_unit_precision=2
    `).get(proposedId) as { id: string; minor_unit_precision: number } | null;
  }
  if (!definition) throw new Error("No approved two-decimal EGP currency definition is available to the test harness.");

  const definitionId = definition.id;
  if (!current) {
    db.query(`
      INSERT OR IGNORE INTO currency_definition_registry_events (
        id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
        source_release,source_sha256,actor_user_id,reason,created_at
      ) VALUES (?,?, 'activated',NULL,?,?,?,?,?,?)
    `).run("test-owner-egp-activation-" + definitionId, "EGP", definitionId, sourceRelease, sourceSha256, actor, reason, timestamp);
    db.query(`
      INSERT OR IGNORE INTO currency_definition_registry_current (
        currency_code,definition_version_id,registry_status,source_release,source_sha256,
        changed_by,change_reason,changed_at
      ) VALUES ('EGP',?,'active',?,?,?,?,?)
    `).run(definitionId, sourceRelease, sourceSha256, actor, reason, timestamp);
  } else if (current.registry_status === "withdrawn") {
    db.query(`
      INSERT OR IGNORE INTO currency_definition_registry_events (
        id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
        source_release,source_sha256,actor_user_id,reason,created_at
      ) VALUES (?,?, 'activated',NULL,?,?,?,?,?,?)
    `).run("test-owner-egp-reactivation-" + definitionId, "EGP", definitionId, sourceRelease, sourceSha256, actor, reason, timestamp);
    db.query(`
      UPDATE currency_definition_registry_current SET definition_version_id=?,registry_status='active',
        source_release=?,source_sha256=?,changed_by=?,change_reason=?,changed_at=? WHERE currency_code='EGP'
    `).run(definitionId, sourceRelease, sourceSha256, actor, reason, timestamp);
  } else if (current.registry_status === "active" && current.definition_version_id !== definitionId) {
    db.query(`
      INSERT OR IGNORE INTO currency_definition_registry_events (
        id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
        source_release,source_sha256,actor_user_id,reason,created_at
      ) VALUES (?,?, 'superseded',?,?,?,?,?,?,?)
    `).run("test-owner-egp-superseded-" + definitionId, "EGP", current.definition_version_id, definitionId, sourceRelease, sourceSha256, actor, reason, timestamp);
    db.query(`
      UPDATE currency_definition_registry_current SET definition_version_id=?,registry_status='active',
        source_release=?,source_sha256=?,changed_by=?,change_reason=?,changed_at=? WHERE currency_code='EGP'
    `).run(definitionId, sourceRelease, sourceSha256, actor, reason, timestamp);
  } else {
    throw new Error("EGP test currency registry is in an unsupported lifecycle state.");
  }

  db.query(`
    UPDATE products SET currency_minor_unit_precision=2,currency_definition_version_id=?
    WHERE currency='EGP'
  `).run(definitionId);
  const escapedId = definitionId.replaceAll("'", "''");
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS test_products_seed_approved_egp_currency
    BEFORE INSERT ON products
    WHEN NEW.currency='EGP' AND NEW.currency_definition_version_id IS NULL
    BEGIN
      INSERT INTO products (
        id,owner_id,title,description,category,price_minor,currency,stock,status,
        created_at,canonical_product_id,deleted_at,currency_minor_unit_precision,currency_definition_version_id
      ) VALUES (
        NEW.id,NEW.owner_id,NEW.title,NEW.description,NEW.category,NEW.price_minor,
        NEW.currency,NEW.stock,NEW.status,NEW.created_at,NEW.canonical_product_id,NEW.deleted_at,2,
        '${escapedId}'
      );
      SELECT RAISE(IGNORE);
    END;
  `);
  return definitionId;
}

/**
 * These ledger lifecycle suites model pre-launch historical V4 orders. The
 * fixture trigger upgrades only their test rows to a complete immutable V4
 * snapshot so fulfillment guards remain exercised; production code never uses it.
 */
export function installLegacyV4OrderFixtureTrigger(db: Database): void {
  const columns = new Set((db.query("PRAGMA table_info(orders)").all() as Array<{ name: string }>).map(row => row.name));
  const required = [
    "commission_snapshot_required","commission_basis_minor","currency_minor_unit_precision",
    "currency_definition_version_id","commission_policy_version","commission_transaction_kind",
    "commission_rate_rule_version","commission_rate_basis_points","commission_payer_rule_version",
    "commission_payer","commission_split_rule_version","commission_total_minor",
    "buyer_commission_minor","seller_commission_minor","buyer_payable_total_minor","seller_net_minor",
  ];
  if (!required.every(column => columns.has(column))) return;
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS test_legacy_v4_order_snapshot_fixture
    BEFORE INSERT ON orders
    WHEN NEW.idempotency_key IS NULL AND NEW.commission_snapshot_required=0
      AND NEW.merchant_id IS NOT NULL
    BEGIN
      INSERT INTO orders (
        id,product_id,merchant_id,customer_name,customer_phone,delivery_address,
        quantity,unit_price_minor,total_minor,commission_basis_minor,currency,canonical_product_id,
        referral_code,customer_user_id,commission_status,
        currency_minor_unit_precision,currency_definition_version_id,status,
        commission_snapshot_required,commission_policy_version,commission_transaction_kind,
        commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
        commission_payer,commission_split_rule_version,commission_total_minor,
        buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor
      )
      SELECT NEW.id,NEW.product_id,NEW.merchant_id,NEW.customer_name,NEW.customer_phone,
        NEW.delivery_address,NEW.quantity,NEW.unit_price_minor,NEW.total_minor,NEW.total_minor,
        NEW.currency,NEW.canonical_product_id,NEW.referral_code,NEW.customer_user_id,NEW.commission_status,
        p.currency_minor_unit_precision,p.currency_definition_version_id,NEW.status,
        1,'commission-policy-v4-ordinary-250bp-buyer-pays','ordinary_sale',
        'commission-rate-v2-250bp',250,'commission-payer-v1-buyer-full-fee','buyer',
        'commission-split-v2-50-20-20-10',
        CAST((NEW.total_minor*250+5000)/10000 AS INTEGER),
        CAST((NEW.total_minor*250+5000)/10000 AS INTEGER),0,
        NEW.total_minor+CAST((NEW.total_minor*250+5000)/10000 AS INTEGER),NEW.total_minor
      FROM products p WHERE p.id=NEW.product_id AND p.owner_id=NEW.merchant_id;
      SELECT RAISE(IGNORE);
    END;
  `);
}

export function seedTestExactTahawyOrderSnapshots(db: Database): void {
  const columns = new Set(
    (db.query("PRAGMA table_info(orders)").all() as Array<{ name: string }>).map(({ name }) => name),
  );
  const required = [
    "idempotency_key",
    "merchant_id",
    "unit_price_minor",
    "quantity",
    "currency",
    "currency_minor_unit_precision",
    "currency_definition_version_id",
    "commission_snapshot_required",
    "commission_payer_tahawy_rule_version",
    "commission_total_tahawy",
    "buyer_commission_tahawy",
    "seller_commission_tahawy",
    "budget_surplus_remainder_tahawy",
    "commission_payer_tahawy_snapshot_json",
    "commission_payer_tahawy_snapshot_sha256",
  ];
  if (required.some((column) => !columns.has(column))) {
    throw new Error("Exact TAHAWY test adapter requires the complete current order snapshot schema");
  }

  const makeSnapshotJson = (
    lineId: string,
    merchantId: string,
    unitPriceMinor: number,
    quantity: number,
    currency: string,
    currencyMinorUnitPrecision: number,
    currencyDefinitionVersionId: string,
  ): string => JSON.stringify(snapshotCommissionPayerTahawyOrderLine({
    lineId,
    merchantId,
    unitPriceMinor,
    quantity,
    currency,
    currencyMinorUnitPrecision,
    currencyDefinitionVersionId,
  }));
  const sha256 = (value: string): string => createHash("sha256").update(value, "utf8").digest("hex");

  db.function("test_exact_tahawy_order_snapshot_json", makeSnapshotJson);
  db.function("test_exact_tahawy_order_snapshot_sha256", sha256);

  db.exec("DROP TRIGGER IF EXISTS trg_orders_require_exact_tahawy_payer_snapshot");
  db.exec("DROP TRIGGER IF EXISTS trg_orders_exact_tahawy_payer_snapshot_immutable");
  db.exec("DROP TRIGGER IF EXISTS trg_test_orders_exact_tahawy_payer_snapshot_default");

  const expectedJson = `test_exact_tahawy_order_snapshot_json(
    NEW.idempotency_key,NEW.merchant_id,NEW.unit_price_minor,NEW.quantity,NEW.currency,
    (SELECT p.currency_minor_unit_precision FROM products p WHERE p.id=NEW.product_id),
    (SELECT p.currency_definition_version_id FROM products p WHERE p.id=NEW.product_id)
  )`;
  const allSnapshotFieldsNull = `
    NEW.commission_payer_tahawy_rule_version IS NULL
    AND NEW.commission_total_tahawy IS NULL
    AND NEW.buyer_commission_tahawy IS NULL
    AND NEW.seller_commission_tahawy IS NULL
    AND NEW.budget_surplus_remainder_tahawy IS NULL
    AND NEW.commission_payer_tahawy_snapshot_json IS NULL
    AND NEW.commission_payer_tahawy_snapshot_sha256 IS NULL
  `;
  const completeSnapshotMatches = `
    NEW.commission_payer_tahawy_rule_version IS 'commission-payer-v3-equal-125bp-tahawy'
    AND NEW.commission_payer_tahawy_snapshot_json IS ${expectedJson}
    AND NEW.commission_payer_tahawy_snapshot_sha256 IS
      test_exact_tahawy_order_snapshot_sha256(NEW.commission_payer_tahawy_snapshot_json)
    AND NEW.commission_total_tahawy IS json_extract(${expectedJson},'$.commissionTahawy')
    AND NEW.buyer_commission_tahawy IS json_extract(${expectedJson},'$.buyerCommissionTahawy')
    AND NEW.seller_commission_tahawy IS json_extract(${expectedJson},'$.sellerCommissionTahawy')
    AND NEW.budget_surplus_remainder_tahawy IS '0'
    AND NEW.buyer_commission_tahawy IS NEW.seller_commission_tahawy
  `;

  db.exec(`
    CREATE TRIGGER trg_orders_require_exact_tahawy_payer_snapshot
    BEFORE INSERT ON orders
    WHEN NEW.idempotency_key IS NOT NULL AND (
      NEW.commission_snapshot_required IS NOT 1
      OR NOT (
        (${allSnapshotFieldsNull})
        OR (
          NEW.commission_payer_tahawy_rule_version IS NOT NULL
          AND NEW.commission_total_tahawy IS NOT NULL
          AND NEW.buyer_commission_tahawy IS NOT NULL
          AND NEW.seller_commission_tahawy IS NOT NULL
          AND NEW.budget_surplus_remainder_tahawy IS NOT NULL
          AND NEW.commission_payer_tahawy_snapshot_json IS NOT NULL
          AND NEW.commission_payer_tahawy_snapshot_sha256 IS NOT NULL
          AND (${completeSnapshotMatches})
        )
      )
    )
    BEGIN
      SELECT RAISE(ABORT,'new idempotent orders require a complete exact equal TAHAWY payer snapshot');
    END;
  `);

  db.exec(`
    CREATE TRIGGER trg_orders_exact_tahawy_payer_snapshot_immutable
    BEFORE UPDATE ON orders
    WHEN (
      NEW.commission_payer_tahawy_rule_version IS NOT OLD.commission_payer_tahawy_rule_version
      OR NEW.commission_total_tahawy IS NOT OLD.commission_total_tahawy
      OR NEW.buyer_commission_tahawy IS NOT OLD.buyer_commission_tahawy
      OR NEW.seller_commission_tahawy IS NOT OLD.seller_commission_tahawy
      OR NEW.budget_surplus_remainder_tahawy IS NOT OLD.budget_surplus_remainder_tahawy
      OR NEW.commission_payer_tahawy_snapshot_json IS NOT OLD.commission_payer_tahawy_snapshot_json
      OR NEW.commission_payer_tahawy_snapshot_sha256 IS NOT OLD.commission_payer_tahawy_snapshot_sha256
    )
    AND NOT (
      (${allSnapshotFieldsNull.replaceAll("NEW.", "OLD.")})
      AND ${completeSnapshotMatches}
    )
    BEGIN
      SELECT RAISE(ABORT,'exact TAHAWY payer order snapshot is immutable');
    END;
  `);

  db.exec(`
    CREATE TRIGGER trg_test_orders_exact_tahawy_payer_snapshot_default
    AFTER INSERT ON orders
    WHEN NEW.idempotency_key IS NOT NULL
      AND NEW.commission_snapshot_required=1
      AND (${allSnapshotFieldsNull})
    BEGIN
      UPDATE orders SET
        commission_payer_tahawy_rule_version=json_extract(${expectedJson},'$.payerRuleVersion'),
        commission_total_tahawy=json_extract(${expectedJson},'$.commissionTahawy'),
        buyer_commission_tahawy=json_extract(${expectedJson},'$.buyerCommissionTahawy'),
        seller_commission_tahawy=json_extract(${expectedJson},'$.sellerCommissionTahawy'),
        budget_surplus_remainder_tahawy=json_extract(${expectedJson},'$.budgetSurplusRemainderTahawy'),
        commission_payer_tahawy_snapshot_json=${expectedJson},
        commission_payer_tahawy_snapshot_sha256=
          test_exact_tahawy_order_snapshot_sha256(${expectedJson})
      WHERE id=NEW.id;
    END;
  `);
}

export function applyTestMigration(
  db: Database,
  filename: string,
  sql: string,
  options: { seedApprovedEgpCurrency?: boolean; seedTestExactTahawyOrderSnapshots?: boolean } = {},
): void {
  if (!sql.replace(/--.*$/gm, "").trim()) return;

  if (filename !== "0133_versioned_commission_rate_rebuild.sql") {
    try {
      db.transaction(() => db.exec(sql))();
      if (filename === "0284_currency_registry_current_version_and_lifecycle.sql") {
        seedApprovedEgpCurrencyFixture(db);
      }
      if (options.seedTestExactTahawyOrderSnapshots
        && filename === "0296_exact_tahawy_payer_order_snapshots.sql") {
        seedTestExactTahawyOrderSnapshots(db);
      }
    } catch (error) {
      throw new Error(
        `Test migration ${filename} failed: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
    return;
  }

  const dependentTriggers = db.query(
    "SELECT name,sql FROM sqlite_schema WHERE type='trigger' AND tbl_name<>'commission_allocations' AND lower(sql) LIKE '%commission_allocations%' ORDER BY name",
  ).all() as TriggerRow[];

  const quoteIdentifier = (value: string) => '"' + value.replaceAll('"', '""') + '"';
  for (const trigger of dependentTriggers) {
    db.exec("DROP TRIGGER IF EXISTS " + quoteIdentifier(trigger.name));
  }

  let migrationError: unknown = null;
  try {
    db.transaction(() => db.exec(sql))();
  } catch (error) {
    migrationError = error;
  }

  let restoreError: unknown = null;
  for (const trigger of dependentTriggers) {
    try {
      // Migration 0133 may recreate an external guard under its original name.
      // Replace that temporary definition with the exact pre-rebuild SQL.
      db.exec("DROP TRIGGER IF EXISTS " + quoteIdentifier(trigger.name));
      db.exec(trigger.sql);
    } catch (error) {
      restoreError ??= error;
    }
  }

  if (migrationError) {
    throw new Error(
      "0133 failed while rebuilding commission_allocations: "
        + (migrationError instanceof Error ? migrationError.message : String(migrationError)),
      { cause: migrationError },
    );
  }
  if (restoreError) {
    throw new Error(
      "0133 applied but an external commission_allocations trigger could not be restored: "
        + (restoreError instanceof Error ? restoreError.message : String(restoreError)),
      { cause: restoreError },
    );
  }
}
