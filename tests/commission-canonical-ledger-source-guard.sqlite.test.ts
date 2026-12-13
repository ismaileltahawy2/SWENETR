import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

function createGuardDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE commission_ledger_entries (
      id TEXT PRIMARY KEY, source_table TEXT NOT NULL, source_id TEXT NOT NULL,
      order_id TEXT, line_id TEXT, entry_kind TEXT NOT NULL, account_code TEXT NOT NULL,
      component TEXT NOT NULL, recipient_id TEXT, disposition TEXT NOT NULL, reason TEXT,
      unit_domain TEXT NOT NULL, currency TEXT, currency_minor_unit_precision INTEGER,
      currency_definition_version_id TEXT, amount_minor INTEGER, amount_tahawy TEXT,
      direction TEXT NOT NULL, commission_policy_version TEXT, destination_policy_version TEXT,
      source_sha256 TEXT, idempotency_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL,
      source_currency TEXT, source_currency_minor_unit_precision INTEGER,
      source_currency_definition_version_id TEXT, source_amount_minor TEXT,
      UNIQUE(source_table,source_id)
    );
    CREATE TABLE commission_pending_vault (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL, payload_sha256 TEXT NOT NULL,
      state TEXT NOT NULL, currency TEXT NOT NULL, currency_minor_unit_precision INTEGER NOT NULL,
      currency_definition_version_id TEXT NOT NULL, commission_total_minor INTEGER NOT NULL,
      buyer_commission_minor INTEGER NOT NULL, seller_commission_minor INTEGER NOT NULL,
      commission_policy_version TEXT NOT NULL, destination_policy_version TEXT NOT NULL,
      commission_tahawy TEXT, gross_minor INTEGER NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE commission_pending_destination_lines (
      id TEXT PRIMARY KEY, vault_id TEXT NOT NULL, order_id TEXT NOT NULL,
      policy_version TEXT NOT NULL, source_component TEXT NOT NULL, destination TEXT NOT NULL,
      recipient_id TEXT, disposition TEXT NOT NULL, reason TEXT, currency TEXT NOT NULL,
      currency_minor_unit_precision INTEGER NOT NULL, currency_definition_version_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE commission_pending_tahawy_lines (
      id TEXT PRIMARY KEY, vault_id TEXT NOT NULL, order_id TEXT NOT NULL, component TEXT NOT NULL, destination TEXT NOT NULL,
      recipient_id TEXT, disposition TEXT NOT NULL, reason TEXT, amount_tahawy TEXT NOT NULL,
      created_at TEXT NOT NULL, idempotency_key TEXT NOT NULL
    );
  `);
  const migration = readFileSync(new URL("../migrations/0293_canonical_commission_ledger_pending_source_guard.sql", import.meta.url), "utf8");
  applyTestMigration(db, "0293_canonical_commission_ledger_pending_source_guard.sql", migration);
  db.exec(`
    ALTER TABLE commission_pending_vault ADD COLUMN effective_payer_snapshot_sha256 TEXT;
    ALTER TABLE commission_pending_vault ADD COLUMN effective_payer_commission_total_tahawy TEXT;
    ALTER TABLE commission_pending_vault ADD COLUMN effective_payer_buyer_commission_tahawy TEXT;
    ALTER TABLE commission_pending_vault ADD COLUMN effective_payer_seller_commission_tahawy TEXT;
  `);
  const sourceProjection = readFileSync(new URL("../migrations/0392_pending_commission_ledger_source_projection.sql", import.meta.url), "utf8");
  applyTestMigration(db, "0392_pending_commission_ledger_source_projection.sql", sourceProjection);
  const replaceGuard = readFileSync(new URL("../migrations/0374_block_replace_on_canonical_commission_ledger.sql", import.meta.url), "utf8");
  applyTestMigration(db, "0374_block_replace_on_canonical_commission_ledger.sql", replaceGuard);
  return db;
}

test("canonical journal guard accepts exact vault and destination projections only", () => {
  const db = createGuardDatabase();
  try {
    db.query(`INSERT INTO commission_pending_vault (
        id,order_id,payload_sha256,state,currency,currency_minor_unit_precision,
        currency_definition_version_id,commission_total_minor,buyer_commission_minor,
        seller_commission_minor,commission_policy_version,destination_policy_version,
        commission_tahawy,gross_minor,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run("vault-1", "order-1", "a".repeat(64), "policy_review", "EGP", 2, "egp-v1", 250, 125, 125,
        "commission-policy-v5", "destination-v2", "1000000", 10000, "2026-11-26T12:00:00.000Z");

    const insertVaultHold = (amount: number, key = "commission-ledger:hold:vault-1", includeTahawySource = false) => db.query(`
      INSERT INTO commission_ledger_entries (
        id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
        unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
        amount_minor,direction,commission_policy_version,destination_policy_version,
        source_sha256,idempotency_key,created_at,source_currency,
        source_currency_minor_unit_precision,source_currency_definition_version_id,source_amount_minor
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run("commission-hold:vault-1", "commission_pending_vault", "vault-1", "order-1",
      "commission_hold", "commission_pending", "commission_total", "policy_review", "currency_minor",
      "EGP", 2, "egp-v1", amount, "memo", "commission-policy-v5", "destination-v2",
      "a".repeat(64), key, "2026-11-26T12:00:00.000Z", includeTahawySource ? "USD" : null,
      includeTahawySource ? 2 : null, includeTahawySource ? "usd-v1" : null, includeTahawySource ? "10000" : null);

    expect(() => insertVaultHold(249)).toThrow();
    expect(() => insertVaultHold(250, "forged-idempotency-key")).toThrow();
    expect(() => insertVaultHold(250, "commission-ledger:hold:vault-1", true)).toThrow();
    insertVaultHold(250);

    const insertPayer = (
      side: "buyer" | "seller",
      amount: number,
      key = `commission-ledger:${side}-payer:vault-1`,
      includeTahawySource = false,
    ) => {
      const buyer = side === "buyer";
      db.query(`
        INSERT INTO commission_ledger_entries (
          id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
          unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
          amount_minor,direction,commission_policy_version,destination_policy_version,
          source_sha256,idempotency_key,created_at,source_currency,
          source_currency_minor_unit_precision,source_currency_definition_version_id,source_amount_minor
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        `commission-${side}-payer:vault-1`, "commission_pending_vault",
        `vault-1:${side}`, "order-1", "entitlement",
        buyer ? "buyer_commission" : "seller_commission",
        buyer ? "buyer_payer" : "seller_payer", "policy_review", "currency_minor",
        "EGP", 2, "egp-v1", amount, "memo", "commission-policy-v5", "destination-v2",
        "a".repeat(64), key, "2026-11-26T12:00:00.000Z",
        includeTahawySource ? "USD" : null, includeTahawySource ? 2 : null,
        includeTahawySource ? "usd-v1" : null, includeTahawySource ? "10000" : null,
      );
    };

    expect(() => insertPayer("buyer", 124)).toThrow();
    expect(() => insertPayer("buyer", 125, "forged-buyer-payer-key")).toThrow();
    expect(() => insertPayer("seller", 126)).toThrow();
    expect(() => insertPayer("buyer", 125, "commission-ledger:buyer-payer:vault-1", true)).toThrow();
    expect(() => insertPayer("seller", 125, "commission-ledger:seller-payer:vault-1", true)).toThrow();
    insertPayer("buyer", 125);
    insertPayer("seller", 125);
    expect(db.query("SELECT COUNT(*) AS count FROM commission_ledger_entries").get()).toEqual({ count: 3 });

    const payerSnapshotSha = "b".repeat(64);
    db.query(`UPDATE commission_pending_vault SET
      effective_payer_snapshot_sha256=?,
      effective_payer_commission_total_tahawy='1000000',
      effective_payer_buyer_commission_tahawy='500000',
      effective_payer_seller_commission_tahawy='500000'
      WHERE id='vault-1'`).run(payerSnapshotSha);
    const insertTahawyPayer = (
      side: "hold" | "buyer" | "seller",
      amount: string,
      sourceHash = payerSnapshotSha,
      reason = "exact_equal_125bp_tahawy_payer_snapshot",
    ) => {
      const hold = side === "hold";
      const buyer = side === "buyer";
      const idPrefix = hold ? "commission-hold-tahawy" : `commission-${side}-payer-tahawy`;
      const sourceSuffix = hold ? "commission-total-tahawy" : `${side}-payer-tahawy`;
      const keyPrefix = hold ? "hold-tahawy" : `${side}-payer-tahawy`;
      db.query(`
        INSERT INTO commission_ledger_entries (
          id,source_table,source_id,order_id,entry_kind,account_code,component,
          disposition,reason,unit_domain,amount_tahawy,direction,
          commission_policy_version,destination_policy_version,source_sha256,
          idempotency_key,created_at,source_currency,
          source_currency_minor_unit_precision,source_currency_definition_version_id,source_amount_minor
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        `${idPrefix}:vault-1`, "commission_pending_vault", `vault-1:${sourceSuffix}`, "order-1",
        hold ? "commission_hold" : "entitlement",
        hold ? "commission_pending" : buyer ? "buyer_commission" : "seller_commission",
        hold ? "commission_total" : buyer ? "buyer_payer" : "seller_payer",
        "policy_review", reason, "tahawy_units", amount, "memo",
        "commission-policy-v5", "destination-v2", sourceHash,
        `commission-ledger:${keyPrefix}:vault-1`, "2026-11-26T12:00:00.000Z",
        "EGP", 2, "egp-v1", "10000",
      );
    };
    expect(() => insertTahawyPayer("buyer", "500001")).toThrow();
    expect(() => insertTahawyPayer("seller", "500000", "c".repeat(64))).toThrow();
    insertTahawyPayer("hold", "1000000");
    insertTahawyPayer("buyer", "500000");
    insertTahawyPayer("seller", "500000");
    expect(db.query("SELECT COUNT(*) AS count FROM commission_ledger_entries").get()).toEqual({ count: 6 });

    db.query(`INSERT INTO commission_pending_destination_lines VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run("line-1", "vault-1", "order-1", "destination-v2", "project", "project", "swenetr_project",
        "retained", "project_share", "EGP", 2, "egp-v1", 125, "2026-11-26T12:01:00.000Z");

    const insertDestination = (key: string, overrides: { sourceHash?: string; direction?: string; account?: string; recipient?: string; includeTahawySource?: boolean } = {}) => db.query(`
      INSERT INTO commission_ledger_entries (
        id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,recipient_id,
        disposition,reason,unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
        amount_minor,direction,destination_policy_version,source_sha256,idempotency_key,created_at,
        source_currency,source_currency_minor_unit_precision,source_currency_definition_version_id,source_amount_minor
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run("commission-entry:line-1", "commission_pending_destination_lines", "line-1", "order-1", "line-1",
      "entitlement", overrides.account ?? "swenetr_project", "project", overrides.recipient ?? "swenetr_project", "retained", "project_share",
      "currency_minor", "EGP", 2, "egp-v1", 125, overrides.direction ?? "memo", "destination-v2", overrides.sourceHash ?? "a".repeat(64),
      key, "2026-11-26T12:01:00.000Z", overrides.includeTahawySource ? "USD" : null,
      overrides.includeTahawySource ? 2 : null, overrides.includeTahawySource ? "usd-v1" : null,
      overrides.includeTahawySource ? "10000" : null);

    expect(() => insertDestination("forged-destination-key")).toThrow();
    expect(() => insertDestination("commission-ledger:entitlement:line-1", { sourceHash: "b".repeat(64) })).toThrow();
    expect(() => insertDestination("commission-ledger:entitlement:line-1", { direction: "credit" })).toThrow();
    expect(() => insertDestination("commission-ledger:entitlement:line-1", { account: "commission_payable" })).toThrow();
    expect(() => insertDestination("commission-ledger:entitlement:line-1", { recipient: "forged-recipient" })).toThrow();
    expect(() => insertDestination("commission-ledger:entitlement:line-1", { includeTahawySource: true })).toThrow();
    insertDestination("commission-ledger:entitlement:line-1");
    expect(db.query("SELECT COUNT(*) AS count FROM commission_ledger_entries").get()).toEqual({ count: 7 });

    const insertTahawyHold = (sourceAmount: string, precision = 2) => db.query(`
      INSERT INTO commission_ledger_entries (
        id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
        unit_domain,amount_tahawy,direction,commission_policy_version,destination_policy_version,
        source_sha256,idempotency_key,created_at,source_currency,
        source_currency_minor_unit_precision,source_currency_definition_version_id,source_amount_minor
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run("commission-tahawy-hold:vault-1", "commission_pending_vault", "vault-1:tahawy:hold",
      "order-1", "commission_hold", "commission_pending", "tahawy", "policy_review",
      "tahawy_units", "1000000", "memo", "commission-policy-v5", "destination-v2",
      "a".repeat(64), "commission-ledger:tahawy-hold:vault-1", "2026-11-26T12:00:00.000Z",
      "EGP", precision, "egp-v1", sourceAmount);

    expect(() => insertTahawyHold("10001")).toThrow();
    expect(() => insertTahawyHold("10000", 3)).toThrow();
    insertTahawyHold("10000");
    expect(db.query("SELECT COUNT(*) AS count FROM commission_ledger_entries").get()).toEqual({ count: 8 });

    db.query(`INSERT INTO commission_pending_tahawy_lines
      (id,vault_id,order_id,component,destination,recipient_id,disposition,reason,amount_tahawy,created_at,idempotency_key)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run("tahawy-line-1", "vault-1", "order-1", "project", "project", "swenetr_project", "retained",
        "project_share", "500000", "2026-11-26T12:02:00.000Z", "commission-pending-tahawy:vault-1:0");

    const insertTahawyLine = (amount: string, recipient: string | null, orderId = "order-1") => db.query(`
      INSERT INTO commission_ledger_entries (
        id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,recipient_id,
        disposition,reason,unit_domain,amount_tahawy,direction,commission_policy_version,
        destination_policy_version,source_sha256,idempotency_key,created_at,
        source_currency,source_currency_minor_unit_precision,source_currency_definition_version_id,source_amount_minor
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run("commission-tahawy-entry:tahawy-line-1", "commission_pending_vault",
      "vault-1:tahawy:line:tahawy-line-1", orderId, "tahawy-line-1", "entitlement",
      "swenetr_project", "project", recipient, "retained", "project_share", "tahawy_units",
      amount, "memo", "commission-policy-v5", "destination-v2", "a".repeat(64),
      "commission-pending-tahawy:vault-1:0", "2026-11-26T12:02:00.000Z",
      "EGP", 2, "egp-v1", "10000");

    expect(() => insertTahawyLine("500001", "swenetr_project")).toThrow();
    expect(() => insertTahawyLine("500000", "forged-recipient")).toThrow();
    expect(() => insertTahawyLine("500000", "swenetr_project", "forged-order")).toThrow();
    insertTahawyLine("500000", "swenetr_project");
    expect(db.query("SELECT COUNT(*) AS count FROM commission_ledger_entries").get()).toEqual({ count: 9 });
  } finally {
    db.close();
  }
});


test("canonical commission ledger rejects SQLite REPLACE on every durable identity key", () => {
  const db = createGuardDatabase();
  try {
    const payloadHash = "a".repeat(64);
    db.query(`INSERT INTO commission_pending_vault (
        id,order_id,payload_sha256,state,currency,currency_minor_unit_precision,
        currency_definition_version_id,commission_total_minor,buyer_commission_minor,
        seller_commission_minor,commission_policy_version,destination_policy_version,
        commission_tahawy,gross_minor,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run("vault-replace-a","order-replace-a",payloadHash,"policy_review","EGP",2,"egp-v1",
        250,125,125,"commission-policy-v5","destination-v2",null,10000,
        "2026-12-11T00:00:00.000Z");
    const insertHold = () => db.query(`
      INSERT INTO commission_ledger_entries
        (id,source_table,source_id,order_id,entry_kind,account_code,component,disposition,
         unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,
         amount_minor,direction,commission_policy_version,destination_policy_version,
         source_sha256,idempotency_key,created_at)
      VALUES ('commission-hold:vault-replace-a','commission_pending_vault','vault-replace-a',
        'order-replace-a','commission_hold','commission_pending','commission_total','policy_review',
        'currency_minor','EGP',2,'egp-v1',250,'memo','commission-policy-v5','destination-v2',
        ?,'commission-ledger:hold:vault-replace-a','2026-12-11T00:00:00.000Z')
    `).run(payloadHash);
    insertHold();

    expect(() => insertHold()).toThrow(/cannot be replaced/);
    expect(db.query(
      "SELECT id,source_id,idempotency_key FROM commission_ledger_entries WHERE source_table='commission_pending_vault'",
    ).get()).toEqual({
      id:"commission-hold:vault-replace-a",
      source_id:"vault-replace-a",
      idempotency_key:"commission-ledger:hold:vault-replace-a",
    });
  } finally {
    db.close();
  }
});
