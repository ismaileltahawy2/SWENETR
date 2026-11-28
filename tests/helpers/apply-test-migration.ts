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
