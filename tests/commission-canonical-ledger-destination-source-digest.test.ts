import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const canonicalMigration = readFileSync(new URL("../migrations/0286_canonical_commission_ledger.sql", import.meta.url), "utf8");
const pendingSourceGuard = readFileSync(new URL("../migrations/0293_canonical_commission_ledger_pending_source_guard.sql", import.meta.url), "utf8");
const repairMigration = readFileSync(new URL("../migrations/0309_canonical_destination_journal_source_digest.sql", import.meta.url), "utf8");

test("destination journal projection supplies the immutable vault digest required by the source guard", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders(id TEXT PRIMARY KEY);
      CREATE TABLE commission_pending_vault(
        id TEXT PRIMARY KEY,order_id TEXT NOT NULL,state TEXT NOT NULL,currency TEXT NOT NULL,
        currency_minor_unit_precision INTEGER NOT NULL,currency_definition_version_id TEXT NOT NULL,
        commission_total_minor INTEGER NOT NULL,buyer_commission_minor INTEGER NOT NULL,
        seller_commission_minor INTEGER NOT NULL,commission_policy_version TEXT NOT NULL,
        destination_policy_version TEXT NOT NULL,payload_sha256 TEXT NOT NULL,gross_minor INTEGER NOT NULL,
        commission_tahawy TEXT,created_at TEXT NOT NULL
      );
      CREATE TABLE commission_pending_destination_lines(
        id TEXT PRIMARY KEY,vault_id TEXT NOT NULL,order_id TEXT NOT NULL,source_component TEXT NOT NULL,
        destination TEXT NOT NULL,recipient_id TEXT,disposition TEXT NOT NULL,reason TEXT,
        policy_version TEXT NOT NULL,currency TEXT NOT NULL,currency_minor_unit_precision INTEGER NOT NULL,
        currency_definition_version_id TEXT NOT NULL,amount_minor INTEGER NOT NULL,created_at TEXT NOT NULL
      );
      CREATE TABLE commission_pending_tahawy_lines(
        id TEXT PRIMARY KEY,vault_id TEXT NOT NULL,order_id TEXT NOT NULL,component TEXT NOT NULL,
        destination TEXT NOT NULL,recipient_id TEXT,disposition TEXT NOT NULL,reason TEXT,
        amount_tahawy TEXT NOT NULL,depth_from_root INTEGER,idempotency_key TEXT NOT NULL,created_at TEXT NOT NULL
      );
    `);
    db.exec(canonicalMigration);
    db.exec(`
      ALTER TABLE commission_ledger_entries ADD COLUMN source_currency TEXT;
      ALTER TABLE commission_ledger_entries ADD COLUMN source_currency_minor_unit_precision INTEGER;
      ALTER TABLE commission_ledger_entries ADD COLUMN source_currency_definition_version_id TEXT;
      ALTER TABLE commission_ledger_entries ADD COLUMN source_amount_minor TEXT;
    `);
    db.query(`INSERT INTO commission_pending_vault(
      id,order_id,state,currency,currency_minor_unit_precision,currency_definition_version_id,
      commission_total_minor,buyer_commission_minor,seller_commission_minor,commission_policy_version,
      destination_policy_version,payload_sha256,gross_minor,created_at
    ) VALUES ('vault-1','order-1','policy_review','EGP',2,'egp-v1',200,100,100,
      'commission-policy-v5','commission-destination-v2',? ,8000,'2026-11-28T00:00:00Z')`).run("a".repeat(64));
    db.exec(pendingSourceGuard);

    const insertLine = (id: string, orderId = "order-1") => db.query(`INSERT INTO commission_pending_destination_lines(
      id,vault_id,order_id,source_component,destination,recipient_id,disposition,reason,
      policy_version,currency,currency_minor_unit_precision,currency_definition_version_id,
      amount_minor,created_at
    ) VALUES (?, 'vault-1',?,'vertical','vertical_merchant','referrer','reward',
      'eligible_beneficiary','commission-destination-v2','EGP',2,'egp-v1',100,'2026-11-28T00:00:01Z')`).run(id,orderId);

    expect(() => insertLine("line-before-repair")).toThrow(/canonical commission journal rows must exactly project/);
    db.exec(repairMigration);
    insertLine("line-after-repair");
    expect(() => insertLine("line-wrong-order","different-order")).toThrow(/source vault or digest is missing/);

    const entry = db.query(`SELECT id,source_table,source_id,order_id,line_id,entry_kind,account_code,
      component,recipient_id,disposition,reason,unit_domain,currency,amount_minor,amount_tahawy,
      direction,commission_policy_version,destination_policy_version,source_sha256,idempotency_key
      FROM commission_ledger_entries WHERE source_id='line-after-repair'`).get() as Record<string,unknown>;
    expect(entry).toEqual({
      id:"commission-entry:line-after-repair",
      source_table:"commission_pending_destination_lines",source_id:"line-after-repair",
      order_id:"order-1",line_id:"line-after-repair",entry_kind:"entitlement",
      account_code:"vertical_merchant",component:"vertical",recipient_id:"referrer",
      disposition:"reward",reason:"eligible_beneficiary",unit_domain:"currency_minor",
      currency:"EGP",amount_minor:100,amount_tahawy:null,direction:"memo",
      commission_policy_version:null,destination_policy_version:"commission-destination-v2",
      source_sha256:"a".repeat(64),
      idempotency_key:"commission-ledger:entitlement:line-after-repair",
    });
    expect(() => db.query("UPDATE commission_ledger_entries SET disposition='posted' WHERE source_id='line-after-repair'").run())
      .toThrow(/append-only/);
  } finally {
    db.close();
  }
});
