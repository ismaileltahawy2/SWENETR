import type { Database } from "bun:sqlite";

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
export function seedApprovedEgpCurrencyFixture(db: Database): void {
  const definitionId = "test-owner-approved-egp-818-2dp-v1";
  const sourceRelease = "TEST-SIX-LIST-ONE-EGP-818";
  const sourceSha256 = "0000000000000000000000000000000000000000000000000000000000000000";
  const actor = "test-owner";
  const reason = "Test fixture for explicit owner approval of EGP ISO 4217 818 at two decimal places";
  const timestamp = "2026-11-27T00:00:00.000Z";

  db.transaction(() => {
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
    `).run(definitionId, sourceRelease, timestamp, actor, timestamp, reason);

    db.query(`
      INSERT OR IGNORE INTO currency_definition_registry_events (
        id,currency_code,event_type,previous_definition_version_id,
        new_definition_version_id,source_release,source_sha256,
        actor_user_id,reason,created_at
      ) VALUES (
        'test-owner-approved-egp-activation-v1','EGP','activated',NULL,?,?,?,
        ?,?,?
      )
    `).run(definitionId, sourceRelease, sourceSha256, actor, reason, timestamp);

    db.query(`
      INSERT OR IGNORE INTO currency_definition_registry_current (
        currency_code,definition_version_id,registry_status,source_release,
        source_sha256,changed_by,change_reason,changed_at
      ) VALUES ('EGP',?,'active',?,?,?,?,?)
    `).run(definitionId, sourceRelease, sourceSha256, actor, reason, timestamp);

    db.query(`
      UPDATE products
      SET currency_minor_unit_precision=2,currency_definition_version_id=?
      WHERE currency='EGP'
    `).run(definitionId);

    // Legacy SQLite fixtures insert EGP products without the new immutable
    // registry columns. In this test-only harness, model the already-approved
    // owner fixture at the insert boundary without weakening production SQL.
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
          'test-owner-approved-egp-818-2dp-v1'
        );
        SELECT RAISE(IGNORE);
      END;
    `);
  })();
}

export function applyTestMigration(db: Database, filename: string, sql: string): void {
  if (!sql.replace(/--.*$/gm, "").trim()) return;

  if (filename !== "0133_versioned_commission_rate_rebuild.sql") {
    try {
      db.transaction(() => db.exec(sql))();
      if (filename === "0284_currency_registry_current_version_and_lifecycle.sql") {
        seedApprovedEgpCurrencyFixture(db);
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
