import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";

const tahawyMigration = readFileSync(new URL("../migrations/0302_commission_snapshot_launch_gate_default_closed.sql", import.meta.url), "utf8");
const v5Migration = readFileSync(new URL("../migrations/0303_default_closed_v5_commission_snapshot_gate.sql", import.meta.url), "utf8");
const rule = "commission-payer-v3-equal-125bp-tahawy";
const hash = "0".repeat(64);

function database() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT,
      commission_snapshot_required INTEGER,
      commission_basis_minor INTEGER,
      total_minor INTEGER,
      unit_price_minor INTEGER,
      quantity INTEGER,
      currency TEXT,
      currency_minor_unit_precision INTEGER,
      currency_definition_version_id TEXT,
      merchant_id TEXT,
      referral_tree_rule_version TEXT,
      referral_distribution_policy_version TEXT,
      commission_destination_policy_version TEXT,
      commission_policy_version TEXT,
      commission_transaction_kind TEXT,
      commission_rate_rule_version TEXT,
      commission_rate_basis_points INTEGER,
      commission_payer_rule_version TEXT,
      commission_payer TEXT,
      commission_split_rule_version TEXT,
      commission_total_minor INTEGER,
      buyer_commission_minor INTEGER,
      seller_commission_minor INTEGER,
      buyer_payable_total_minor INTEGER,
      seller_net_minor INTEGER,
      commission_payer_tahawy_rule_version TEXT,
      commission_total_tahawy TEXT,
      buyer_commission_tahawy TEXT,
      seller_commission_tahawy TEXT,
      budget_surplus_remainder_tahawy TEXT,
      commission_payer_tahawy_snapshot_json TEXT,
      commission_payer_tahawy_snapshot_sha256 TEXT
    );
  `);
  db.exec(tahawyMigration);
  db.exec(v5Migration);
  return db;
}

function exactTahawySnapshot() {
  return JSON.stringify({
    schemaVersion: 1,
    payerRuleVersion: rule,
    lineId: "order-key-on",
    merchantId: "merchant-1",
    unitPriceMinor: 100,
    quantity: 1,
    grossMinor: 100,
    currency: "EGP",
    currencyMinorUnitPrecision: 2,
    currencyDefinitionVersionId: "egp-v1",
    commissionTahawy: "250000000",
    buyerCommissionTahawy: "125000000",
    sellerCommissionTahawy: "125000000",
    budgetSurplusRemainderTahawy: "0",
  });
}

test("default-closed gate permits ordinary commercial snapshots but no commission basis or policy snapshot", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders (
        id,idempotency_key,commission_snapshot_required,total_minor,unit_price_minor,
        quantity,currency,currency_minor_unit_precision,currency_definition_version_id
      ) VALUES ('off-1','order-key-off',0,100,100,1,'EGP',2,'egp-v1')
    `).run();

    for (const [id, extraColumns, extraValues] of [
      ["off-basis", "commission_basis_minor", "100"],
      ["off-v5", "commission_policy_version", "'commission-policy-v5-ordinary-250bp-shared-payers'"],
      ["off-tahawy", "commission_payer_tahawy_rule_version", "'" + rule + "'"],
    ] as const) {
      expect(() => db.exec(`
        INSERT INTO orders (id,idempotency_key,commission_snapshot_required,${extraColumns})
        VALUES ('${id}','${id}',0,${extraValues})
      `)).toThrow();
    }

    expect(() => db.exec(`
      INSERT INTO orders (id,idempotency_key,commission_snapshot_required)
      VALUES ('invalid','order-key-invalid',2)
    `)).toThrow();

    expect(db.query("SELECT commission_snapshot_required,commission_basis_minor,total_minor,currency FROM orders WHERE id='off-1'").get())
      .toEqual({commission_snapshot_required:0,commission_basis_minor:null,total_minor:100,currency:"EGP"});
  } finally {
    db.close();
  }
});

test("explicitly enabled orders retain complete v5 and exact TAHAWY snapshots", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders (
        id,idempotency_key,commission_snapshot_required,commission_basis_minor,total_minor,
        unit_price_minor,quantity,currency,currency_minor_unit_precision,currency_definition_version_id,
        merchant_id,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
        commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,
        commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,
        seller_net_minor,commission_payer_tahawy_rule_version,commission_total_tahawy,
        buyer_commission_tahawy,seller_commission_tahawy,budget_surplus_remainder_tahawy,
        commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256
      ) VALUES (
        'on-1','order-key-on',1,100,100,100,1,'EGP',2,'egp-v1','merchant-1',
        'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',
        250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',
        3,2,1,102,99,?,?,?,?,?,?,?
      )
    `).run(rule,"250000000","125000000","125000000","0",exactTahawySnapshot(),hash);

    expect(() => db.exec(`
      INSERT INTO orders (
        id,idempotency_key,commission_snapshot_required,commission_basis_minor,total_minor,
        unit_price_minor,quantity,currency,currency_minor_unit_precision,currency_definition_version_id,
        merchant_id,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,
        commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,
        commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,
        seller_net_minor,commission_payer_tahawy_rule_version,commission_total_tahawy,
        buyer_commission_tahawy,seller_commission_tahawy,budget_surplus_remainder_tahawy,
        commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256
      ) VALUES (
        'on-bad','order-key-on-bad',1,100,100,100,1,'EGP',2,'egp-v1','merchant-1',
        'commission-policy-v5-ordinary-250bp-shared-payers','ordinary_sale','commission-rate-v2-250bp',
        250,'commission-payer-v2-shared-125bp','shared','commission-split-v2-50-20-20-10',
        3,2,1,102,99,'${rule}','250000000','125000000','125000000','0',
        '${exactTahawySnapshot().replace(/grossMinor":100/, 'grossMinor":101')}','${hash}'
      )
    `)).toThrow();
  } finally {
    db.close();
  }
});
