import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { snapshotCommissionPayerTahawyOrderLine } from "../../src/lib/commerce/commission-payer-tahawy";

type TriggerRow = {
  name: string;
  sql: string;
};

export function seedTestApprovedEgpCurrency(db: Database): void {
  const registryExists = db.query(
    "SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name='currency_definition_registry_current'",
  ).get() as { present: number } | null;
  const productCurrencyColumns = db.query("PRAGMA table_info(products)").all() as Array<{ name: string }>;
  if (!registryExists || !productCurrencyColumns.some((column) => column.name === "currency_minor_unit_precision")
    || !productCurrencyColumns.some((column) => column.name === "currency_definition_version_id")) return;

  let current = db.query(
    "SELECT c.definition_version_id AS id,d.minor_unit_precision FROM currency_definition_registry_current c JOIN currency_definition_versions d ON d.id=c.definition_version_id WHERE c.currency_code='EGP' AND c.registry_status='active' AND d.approval_status='approved' LIMIT 1",
  ).get() as { id: string; minor_unit_precision: number } | null;

  if (!current) {
    let approved = db.query(
      "SELECT id,minor_unit_precision,source_release FROM currency_definition_versions WHERE currency_code='EGP' AND approval_status='approved' ORDER BY created_at DESC,id DESC LIMIT 1",
    ).get() as { id: string; minor_unit_precision: number; source_release: string } | null;

    if (!approved) {
      db.query(`
        INSERT INTO currency_definition_versions (
          id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,
          source_uri,source_release,source_evidence_reference,approval_status,
          effective_at,approved_by,approved_at,approval_reason
        )
        SELECT
          'test-owner-approved-egp-818-minor2-v1',currency_code,iso_numeric_code,
          minor_unit_precision,source_authority,source_uri,source_release,
          source_evidence_reference,'approved','2026-11-25T00:00:00Z',
          'test-owner','2026-11-25T00:00:00Z',
          'Explicit owner-approved EGP definition for isolated SQLite test fixtures'
        FROM currency_definition_versions
        WHERE id='iso4217-egp-818-minor2-v1'
          AND approval_status='source_verified_pending_owner_approval'
      `).run();

      approved = db.query(
        "SELECT id,minor_unit_precision,source_release FROM currency_definition_versions WHERE id='test-owner-approved-egp-818-minor2-v1' AND approval_status='approved'",
      ).get() as { id: string; minor_unit_precision: number; source_release: string } | null;
    }
    if (!approved) {
      throw new Error("SQLite test fixture could not establish an explicit approved EGP currency definition");
    }

    const sourceSha256 = "0".repeat(64);
    const reason = "Explicit owner-approved EGP definition for isolated SQLite test fixtures";
    const existingPointer = db.query(
      "SELECT currency_code,registry_status FROM currency_definition_registry_current WHERE currency_code='EGP' LIMIT 1",
    ).get() as { currency_code: string; registry_status: string } | null;

    if (!existingPointer) {
      db.query(`
        INSERT INTO currency_definition_registry_events (
          id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
          source_release,source_sha256,actor_user_id,reason,created_at
        ) VALUES (
          'test-egp-currency-activation','EGP','activated',NULL,?,?,?,?,?, '2026-11-25T00:00:00Z'
        )
      `).run(approved.id, approved.source_release, sourceSha256, "test-owner", reason);
      db.query(`
        INSERT INTO currency_definition_registry_current (
          currency_code,definition_version_id,registry_status,source_release,source_sha256,
          changed_by,change_reason,changed_at
        ) VALUES ('EGP',?,'active',?,?,? ,?,'2026-11-25T00:00:00Z')
      `).run(approved.id, approved.source_release, sourceSha256, "test-owner", reason);
    } else {
      db.query(`
        INSERT INTO currency_definition_registry_events (
          id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
          source_release,source_sha256,actor_user_id,reason,created_at
        ) VALUES (
          'test-egp-currency-reactivation','EGP','activated',NULL,?,?,?,?,?, '2026-11-25T00:00:00Z'
        )
      `).run(approved.id, approved.source_release, sourceSha256, "test-owner", reason);
      db.query(`
        UPDATE currency_definition_registry_current SET
          definition_version_id=?,registry_status='active',source_release=?,source_sha256=?,
          changed_by='test-owner',change_reason=?,changed_at='2026-11-25T00:00:00Z'
        WHERE currency_code='EGP'
      `).run(approved.id, approved.source_release, sourceSha256, reason);
    }
    current = { id: approved.id, minor_unit_precision: approved.minor_unit_precision };
  }

  // Existing pre-registry fixture products receive a real immutable current
  // snapshot. New fixture inserts may omit the two columns only because the
  // test-only AFTER INSERT trigger below binds them to this approved pointer.
  db.query(`
    UPDATE products
    SET currency_minor_unit_precision=?,currency_definition_version_id=?
    WHERE currency='EGP'
      AND (currency_minor_unit_precision IS NOT ? OR currency_definition_version_id IS NOT ?)
  `).run(current.minor_unit_precision, current.id, current.minor_unit_precision, current.id);

  // Preserve the production invariant in tests: a current approved definition
  // must exist and any caller-supplied snapshot values must match it exactly.
  // This adapter only fills omitted metadata for legacy fixture INSERT statements.
  db.exec("DROP TRIGGER IF EXISTS trg_products_currency_definition_insert_guard");
  db.exec(`
    CREATE TRIGGER trg_products_currency_definition_insert_guard
    BEFORE INSERT ON products
    WHEN NOT EXISTS (
      SELECT 1 FROM currency_definition_registry_current c
      JOIN currency_definition_versions d ON d.id=c.definition_version_id
      WHERE c.currency_code=NEW.currency AND c.registry_status='active'
        AND d.currency_code=NEW.currency AND d.approval_status='approved'
        AND (NEW.currency_minor_unit_precision IS NULL OR NEW.currency_minor_unit_precision=d.minor_unit_precision)
        AND (NEW.currency_definition_version_id IS NULL OR NEW.currency_definition_version_id=d.id)
    )
    BEGIN
      SELECT RAISE(ABORT,'product currency must use the current approved immutable registry definition');
    END;
  `);
  db.exec("DROP TRIGGER IF EXISTS trg_test_products_currency_snapshot_default");
  db.exec(`
    CREATE TRIGGER trg_test_products_currency_snapshot_default
    AFTER INSERT ON products
    WHEN NEW.currency_minor_unit_precision IS NULL OR NEW.currency_definition_version_id IS NULL
    BEGIN
      UPDATE products
      SET currency_minor_unit_precision=(
        SELECT d.minor_unit_precision
        FROM currency_definition_registry_current c
        JOIN currency_definition_versions d ON d.id=c.definition_version_id
        WHERE c.currency_code=NEW.currency AND c.registry_status='active'
          AND d.approval_status='approved'
      ),
      currency_definition_version_id=(
        SELECT d.id
        FROM currency_definition_registry_current c
        JOIN currency_definition_versions d ON d.id=c.definition_version_id
        WHERE c.currency_code=NEW.currency AND c.registry_status='active'
          AND d.approval_status='approved'
      )
      WHERE id=NEW.id;
    END;
  `);

  // Test fixtures written before currency snapshots existed may omit both order
  // metadata fields. Resolve that shorthand only from the referenced product's
  // current approved registry pointer. Explicit partial or mismatched snapshots
  // remain rejected, and the completed snapshot is immutable thereafter.
  db.exec("DROP TRIGGER IF EXISTS trg_orders_currency_snapshot_insert_guard");
  db.exec("DROP TRIGGER IF EXISTS trg_orders_require_approved_currency_snapshot");
  db.exec("DROP TRIGGER IF EXISTS trg_orders_currency_snapshot_immutable");
  db.exec("DROP TRIGGER IF EXISTS trg_test_orders_currency_snapshot_default");
  db.exec(`
    CREATE TRIGGER trg_orders_require_approved_currency_snapshot
    BEFORE INSERT ON orders
    WHEN NOT EXISTS (
      SELECT 1
      FROM products p
      JOIN currency_definition_registry_current c
        ON c.currency_code=p.currency AND c.registry_status='active'
      JOIN currency_definition_versions d
        ON d.id=c.definition_version_id AND d.id=p.currency_definition_version_id
      WHERE p.id=NEW.product_id
        AND p.currency=NEW.currency
        AND p.currency_minor_unit_precision=d.minor_unit_precision
        AND d.currency_code=NEW.currency
        AND d.approval_status='approved'
        AND (
          (NEW.currency_minor_unit_precision IS NULL AND NEW.currency_definition_version_id IS NULL)
          OR (NEW.currency_minor_unit_precision=d.minor_unit_precision
            AND NEW.currency_definition_version_id=d.id)
        )
    )
    BEGIN
      SELECT RAISE(ABORT,'every new order requires the current approved product currency precision snapshot');
    END;
  `);
  db.exec(`
    CREATE TRIGGER trg_orders_currency_snapshot_immutable
    BEFORE UPDATE OF currency_minor_unit_precision,currency_definition_version_id ON orders
    WHEN (
      OLD.currency_minor_unit_precision IS NOT NEW.currency_minor_unit_precision
      OR OLD.currency_definition_version_id IS NOT NEW.currency_definition_version_id
    )
    AND NOT (
      OLD.currency_minor_unit_precision IS NULL
      AND OLD.currency_definition_version_id IS NULL
      AND EXISTS (
        SELECT 1
        FROM products p
        JOIN currency_definition_registry_current c
          ON c.currency_code=p.currency AND c.registry_status='active'
        JOIN currency_definition_versions d
          ON d.id=c.definition_version_id AND d.id=p.currency_definition_version_id
        WHERE p.id=NEW.product_id
          AND p.currency=NEW.currency
          AND p.currency_minor_unit_precision=d.minor_unit_precision
          AND NEW.currency_minor_unit_precision=d.minor_unit_precision
          AND NEW.currency_definition_version_id=d.id
          AND d.approval_status='approved'
      )
    )
    BEGIN
      SELECT RAISE(ABORT,'order currency precision snapshot is immutable');
    END;
  `);
  db.exec(`
    CREATE TRIGGER trg_test_orders_currency_snapshot_default
    AFTER INSERT ON orders
    WHEN NEW.currency_minor_unit_precision IS NULL
      AND NEW.currency_definition_version_id IS NULL
    BEGIN
      UPDATE orders
      SET currency_minor_unit_precision=(
        SELECT p.currency_minor_unit_precision
        FROM products p
        JOIN currency_definition_registry_current c
          ON c.currency_code=p.currency AND c.registry_status='active'
        JOIN currency_definition_versions d
          ON d.id=c.definition_version_id AND d.id=p.currency_definition_version_id
        WHERE p.id=NEW.product_id AND p.currency=NEW.currency
          AND p.currency_minor_unit_precision=d.minor_unit_precision
          AND d.approval_status='approved'
      ),
      currency_definition_version_id=(
        SELECT d.id
        FROM products p
        JOIN currency_definition_registry_current c
          ON c.currency_code=p.currency AND c.registry_status='active'
        JOIN currency_definition_versions d
          ON d.id=c.definition_version_id AND d.id=p.currency_definition_version_id
        WHERE p.id=NEW.product_id AND p.currency=NEW.currency
          AND p.currency_minor_unit_precision=d.minor_unit_precision
          AND d.approval_status='approved'
      )
      WHERE id=NEW.id;
    END;
  `);

}


/**
 * Fill the exact TAHAWY payer snapshot on legacy-shaped idempotent fixtures.
 * This adapter is opt-in for the stockout migration test suite only. It uses
 * the production snapshot constructor and SHA-256 digest, while still rejecting
 * partial, malformed, or mismatched caller-supplied snapshots.
 */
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


/**
 * Apply one migration in the Bun SQLite test harness.
 *
 * Bun SQLite reparses triggers attached to other tables while 0133 rebuilds
 * commission_allocations. Temporarily detach every external trigger whose SQL
 * references that table, run the transactional rebuild, then restore the exact
 * stored trigger SQL. This is a test-harness compatibility shim only; it does
 * not alter the production migration or its D1 execution path.
 */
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
      if (options.seedApprovedEgpCurrency
        && filename === "0284_currency_registry_current_version_and_lifecycle.sql") {
        seedTestApprovedEgpCurrency(db);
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
