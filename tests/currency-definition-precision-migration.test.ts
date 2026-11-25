import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(join(import.meta.dir, "../migrations/0282_currency_definition_precision_snapshots.sql"), "utf8");
const allOrdersMigration = readFileSync(join(import.meta.dir, "../migrations/0283_all_orders_require_approved_currency_snapshot.sql"), "utf8");

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE products (
      id TEXT PRIMARY KEY,
      currency TEXT NOT NULL DEFAULT 'EGP'
    );
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      idempotency_key TEXT,
      commission_snapshot_required INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'EGP'
    );
    CREATE TABLE commission_pending_vault (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      currency TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE TABLE commission_pending_destination_lines (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      currency TEXT NOT NULL
    );
    CREATE TABLE commission_pending_budget_surplus_entries (
      id TEXT PRIMARY KEY,
      destination_line_id TEXT NOT NULL,
      currency TEXT NOT NULL
    );
    INSERT INTO products (id,currency) VALUES ('legacy-product','EGP');
    INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency)
      VALUES ('legacy-order','legacy-product','legacy-key',1,'EGP');
  `);
  db.exec(migration);
  return db;
}

test("0282 records EGP source provenance without rewriting legacy order snapshots", () => {
  const db = setup();
  const definition = db.query(`
    SELECT currency_code,iso_numeric_code,minor_unit_precision,source_authority,
      approval_status,approved_by,approved_at
    FROM currency_definition_versions WHERE id='iso4217-egp-818-minor2-v1'
  `).get() as Record<string, unknown>;
  expect(definition).toMatchObject({
    currency_code: "EGP",
    iso_numeric_code: "818",
    minor_unit_precision: 2,
    source_authority: "SIX_ISO_4217_MAINTENANCE_AGENCY",
    approval_status: "source_verified_pending_owner_approval",
    approved_by: null,
    approved_at: null,
  });
  const product = db.query("SELECT currency_minor_unit_precision,currency_definition_version_id FROM products WHERE id='legacy-product'").get() as Record<string, unknown>;
  expect(product).toEqual({ currency_minor_unit_precision: 2, currency_definition_version_id: "iso4217-egp-818-minor2-v1" });
  const order = db.query("SELECT currency_minor_unit_precision,currency_definition_version_id FROM orders WHERE id='legacy-order'").get() as Record<string, unknown>;
  expect(order).toEqual({ currency_minor_unit_precision: null, currency_definition_version_id: null });
  db.close();
});

test("0282 rejects product and order writes until the owner approves the source-verified definition", () => {
  const db = setup();
  expect(() => db.query(`
    INSERT INTO products (id,currency,currency_minor_unit_precision,currency_definition_version_id)
    VALUES ('blocked-product','EGP',2,'iso4217-egp-818-minor2-v1')
  `).run()).toThrow(/approved immutable currency definition/);
  expect(() => db.query(`
    INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency,
      currency_minor_unit_precision,currency_definition_version_id)
    VALUES ('blocked-order','legacy-product','blocked-key',1,'EGP',2,'iso4217-egp-818-minor2-v1')
  `).run()).toThrow(/approved currency precision snapshot/);
  db.close();
});

test("0282 accepts a new product and order only after an append-only owner approval record exists", () => {
  const db = setup();
  db.query(`
    INSERT INTO currency_definition_versions (
      id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,
      source_uri,source_release,source_evidence_reference,approval_status,
      effective_at,approved_by,approved_at,approval_reason
    )
    SELECT 'egp-owner-approved-v1',currency_code,iso_numeric_code,minor_unit_precision,
      source_authority,source_uri,source_release,source_evidence_reference,'approved',
      datetime('now'),'owner-user','2026-11-25T00:00:00Z','Owner-approved initial EGP definition'
    FROM currency_definition_versions WHERE id='iso4217-egp-818-minor2-v1'
      AND approval_status='source_verified_pending_owner_approval'
  `).run();
  db.query(`
    INSERT INTO products (id,currency,currency_minor_unit_precision,currency_definition_version_id)
    VALUES ('approved-product','EGP',2,'egp-owner-approved-v1')
  `).run();
  db.query(`
    INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency,
      currency_minor_unit_precision,currency_definition_version_id)
    VALUES ('approved-order','approved-product','approved-key',1,'EGP',2,'egp-owner-approved-v1')
  `).run();
  expect(db.query("SELECT currency_definition_version_id FROM orders WHERE id='approved-order'").get())
    .toEqual({ currency_definition_version_id: "egp-owner-approved-v1" });
  db.close();
});

test("0282 requires pending vault payload and columns to preserve the exact order currency snapshot", () => {
  const db = setup();
  db.query(`
    INSERT INTO currency_definition_versions (
      id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,
      source_uri,source_release,source_evidence_reference,approval_status,
      effective_at,approved_by,approved_at,approval_reason
    )
    SELECT 'egp-owner-approved-v1',currency_code,iso_numeric_code,minor_unit_precision,
      source_authority,source_uri,source_release,source_evidence_reference,'approved',
      datetime('now'),'owner-user','2026-11-25T00:00:00Z','Owner-approved initial EGP definition'
    FROM currency_definition_versions WHERE id='iso4217-egp-818-minor2-v1'
  `).run();
  db.query(`
    INSERT INTO products (id,currency,currency_minor_unit_precision,currency_definition_version_id)
    VALUES ('approved-product','EGP',2,'egp-owner-approved-v1')
  `).run();
  db.query(`
    INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency,
      currency_minor_unit_precision,currency_definition_version_id)
    VALUES ('approved-order','approved-product','approved-key',1,'EGP',2,'egp-owner-approved-v1')
  `).run();
  expect(() => db.query(`
    INSERT INTO commission_pending_vault (id,order_id,currency,currency_minor_unit_precision,currency_definition_version_id,payload_json)
    VALUES ('bad-vault','approved-order','EGP',2,'egp-owner-approved-v1','{"snapshot":{"currencyMinorUnitPrecision":0,"currencyDefinitionVersionId":"egp-owner-approved-v1"}}')
  `).run()).toThrow(/pending commission vault must preserve/);
  db.query(`
    INSERT INTO commission_pending_vault (id,order_id,currency,currency_minor_unit_precision,currency_definition_version_id,payload_json)
    VALUES ('good-vault','approved-order','EGP',2,'egp-owner-approved-v1','{"snapshot":{"currencyMinorUnitPrecision":2,"currencyDefinitionVersionId":"egp-owner-approved-v1"}}')
  `).run();
  db.close();
});


test("0283 requires an approved currency snapshot for every new order, including non-commission orders", () => {
  const db = setup();
  db.exec(allOrdersMigration);
  expect(() => db.query(`
    INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency)
    VALUES ('unapproved-order','legacy-product','unapproved-key',0,'EGP')
  `).run()).toThrow(/every new order requires/);
  db.query(`
    INSERT INTO currency_definition_versions (
      id,currency_code,iso_numeric_code,minor_unit_precision,source_authority,
      source_uri,source_release,source_evidence_reference,approval_status,
      effective_at,approved_by,approved_at,approval_reason
    )
    SELECT 'egp-approved-for-all-orders',currency_code,iso_numeric_code,minor_unit_precision,
      source_authority,source_uri,source_release,source_evidence_reference,'approved',
      datetime('now'),'owner-user','2026-11-25T00:00:00Z','Owner-approved currency definition for all commerce orders'
    FROM currency_definition_versions WHERE id='iso4217-egp-818-minor2-v1'
  `).run();
  db.query(`
    UPDATE products
    SET currency_minor_unit_precision=2,currency_definition_version_id='egp-approved-for-all-orders'
    WHERE id='legacy-product'
  `).run();
  db.query(`
    INSERT INTO orders (id,product_id,idempotency_key,commission_snapshot_required,currency,
      currency_minor_unit_precision,currency_definition_version_id)
    VALUES ('approved-non-commission-order','legacy-product','approved-non-commission-key',0,
      'EGP',2,'egp-approved-for-all-orders')
  `).run();
  expect(db.query(`
    SELECT currency_minor_unit_precision,currency_definition_version_id
    FROM orders WHERE id='approved-non-commission-order'
  `).get()).toEqual({
    currency_minor_unit_precision: 2,
    currency_definition_version_id: "egp-approved-for-all-orders",
  });
  db.close();
});
