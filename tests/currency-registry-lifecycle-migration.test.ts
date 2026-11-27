import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration282 = readFileSync(join(import.meta.dir, "../migrations/0282_currency_definition_precision_snapshots.sql"), "utf8");
const migration283 = readFileSync(join(import.meta.dir, "../migrations/0283_all_orders_require_approved_currency_snapshot.sql"), "utf8");
const migration284 = readFileSync(join(import.meta.dir, "../migrations/0284_currency_registry_current_version_and_lifecycle.sql"), "utf8");

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE products (id TEXT PRIMARY KEY,currency TEXT NOT NULL DEFAULT 'EGP');
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,product_id TEXT NOT NULL,idempotency_key TEXT,
      commission_snapshot_required INTEGER NOT NULL DEFAULT 0,currency TEXT NOT NULL DEFAULT 'EGP'
    );
    CREATE TABLE commission_pending_vault (id TEXT PRIMARY KEY,order_id TEXT NOT NULL,currency TEXT NOT NULL,payload_json TEXT NOT NULL);
    CREATE TABLE commission_pending_destination_lines (id TEXT PRIMARY KEY,order_id TEXT NOT NULL,currency TEXT NOT NULL);
    CREATE TABLE commission_pending_budget_surplus_entries (id TEXT PRIMARY KEY,destination_line_id TEXT NOT NULL,currency TEXT NOT NULL);
    CREATE TABLE commission_pending_destination_plan_commits (id TEXT PRIMARY KEY,vault_id TEXT NOT NULL,order_id TEXT NOT NULL);
    INSERT INTO products (id,currency) VALUES ('merchant-product','EGP');
  `);
  db.exec(migration282);
  db.query(`
    INSERT INTO currency_definition_versions (
      id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,source_uri,
      source_release,source_evidence_reference,approval_status,effective_at,approved_by,approved_at,approval_reason
    ) VALUES (
      'egp-v1','EGP','818',2,'SIX_ISO_4217_MAINTENANCE_AGENCY','https://six-group.example/list-one.xml',
      'SIX-LIST-ONE-2026-11-25','sha256:initial','approved','2026-11-25T00:00:00Z',
      'owner-user','2026-11-25T00:00:00Z','Initial owner approval for lifecycle test'
    )
  `).run();
  db.query("UPDATE products SET currency_minor_unit_precision=2,currency_definition_version_id='egp-v1' WHERE id='merchant-product'").run();
  db.exec(migration283);
  db.exec(migration284);
  return db;
}

test("0284 keeps immutable versions while superseding only the current registry pointer", () => {
  const db = setup();
  try {
    expect(db.query("SELECT definition_version_id,registry_status FROM currency_definition_registry_current WHERE currency_code='EGP'").get())
      .toEqual({ definition_version_id: "egp-v1", registry_status: "active" });
    expect(() => db.query("UPDATE currency_definition_versions SET approval_reason='rewritten' WHERE id='egp-v1'").run())
      .toThrow(/currency definition versions are immutable/);
    expect(() => db.query("UPDATE currency_definition_registry_current SET changed_by='unaudited' WHERE currency_code='EGP'").run())
      .toThrow(/matching immutable lifecycle evidence/);
    expect(() => db.query("DELETE FROM currency_definition_registry_current WHERE currency_code='EGP'").run())
      .toThrow(/must be withdrawn, not deleted/);
    db.query(`
      INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency,
        currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('old-order','merchant-product','old-order-key',0,'EGP',2,'egp-v1')
    `).run();
    db.query(`
      INSERT INTO currency_definition_versions (
        id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,source_uri,
        source_release,source_evidence_reference,approval_status,effective_at,approved_by,approved_at,approval_reason
      ) VALUES (
        'egp-v2','EGP','818',0,'SIX_ISO_4217_MAINTENANCE_AGENCY','https://six-group.example/list-one.xml',
        'SIX-LIST-ONE-2026-12-01','sha256:changed-precision','approved','2026-12-01T00:00:00Z',
        'owner-user','2026-12-01T00:00:00Z','Owner-approved revised ISO precision definition'
      )
    `).run();
    db.query(`
      INSERT INTO currency_definition_registry_events (
        id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
        source_release,source_sha256,actor_user_id,reason,created_at
      ) VALUES (
        'egp-supersede-event','EGP','superseded','egp-v1','egp-v2',
        'SIX-LIST-ONE-2026-12-01',lower(hex(zeroblob(32))),'owner-user',
        'Owner-approved revised ISO precision definition','2026-12-01T00:00:00Z'
      )
    `).run();
    db.query(`
      UPDATE currency_definition_registry_current SET definition_version_id='egp-v2',
        source_release='SIX-LIST-ONE-2026-12-01',source_sha256=lower(hex(zeroblob(32))),
        changed_by='owner-user',change_reason='Owner-approved revised ISO precision definition',
        changed_at='2026-12-01T00:00:00Z'
      WHERE currency_code='EGP'
    `).run();
    expect(db.query("SELECT currency_definition_version_id,currency_minor_unit_precision FROM orders WHERE id='old-order'").get())
      .toEqual({ currency_definition_version_id: "egp-v1", currency_minor_unit_precision: 2 });
    expect(() => db.query(`
      INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency,
        currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('blocked-stale-order','merchant-product','stale-key',0,'EGP',2,'egp-v1')
    `).run()).toThrow(/current approved product currency precision snapshot/);
    db.query("UPDATE products SET currency_minor_unit_precision=0,currency_definition_version_id='egp-v2' WHERE id='merchant-product'").run();
    db.query(`
      INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency,
        currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('new-order','merchant-product','new-key',0,'EGP',0,'egp-v2')
    `).run();
    expect(db.query("SELECT currency_definition_version_id,currency_minor_unit_precision FROM orders WHERE id='new-order'").get())
      .toEqual({ currency_definition_version_id: "egp-v2", currency_minor_unit_precision: 0 });
  } finally {
    db.close();
  }
});

test("0284 withdrawals disable new orders without rewriting immutable order snapshots", () => {
  const db = setup();
  try {
    db.query(`
      INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency,
        currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('before-withdrawal','merchant-product','before-withdrawal-key',0,'EGP',2,'egp-v1')
    `).run();
    db.query(`
      INSERT INTO currency_definition_registry_events (
        id,currency_code,event_type,previous_definition_version_id,new_definition_version_id,
        source_release,source_sha256,actor_user_id,reason,created_at
      ) VALUES (
        'egp-withdraw-event','EGP','withdrawn','egp-v1',NULL,
        'SIX-LIST-ONE-2026-12-01',lower(hex(zeroblob(32))),'owner-user',
        'Owner confirmed currency removal from official current list','2026-12-01T00:00:00Z'
      )
    `).run();
    db.query(`
      UPDATE currency_definition_registry_current SET definition_version_id=NULL,registry_status='withdrawn',
        source_release='SIX-LIST-ONE-2026-12-01',source_sha256=lower(hex(zeroblob(32))),
        changed_by='owner-user',change_reason='Owner confirmed currency removal from official current list',
        changed_at='2026-12-01T00:00:00Z'
      WHERE currency_code='EGP'
    `).run();
    expect(() => db.query(`
      INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency,
        currency_minor_unit_precision,currency_definition_version_id)
      VALUES ('after-withdrawal','merchant-product','after-withdrawal-key',0,'EGP',2,'egp-v1')
    `).run()).toThrow(/current approved product currency precision snapshot/);
    expect(db.query("SELECT currency_definition_version_id FROM orders WHERE id='before-withdrawal'").get())
      .toEqual({ currency_definition_version_id: "egp-v1" });
    expect(db.query("SELECT registry_status,definition_version_id FROM currency_definition_registry_current WHERE currency_code='EGP'").get())
      .toEqual({ registry_status: "withdrawn", definition_version_id: null });
    expect(() => db.query("UPDATE currency_definition_registry_current SET change_reason='unaudited withdrawn metadata edit' WHERE currency_code='EGP'").run())
      .toThrow(/matching immutable lifecycle evidence/);
  } finally {
    db.close();
  }
});
