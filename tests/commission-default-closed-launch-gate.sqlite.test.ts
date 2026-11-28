import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/0302_default_closed_commission_snapshot_gate.sql", import.meta.url), "utf8");
const rule = "commission-payer-v3-equal-125bp-tahawy";
const hash = "0".repeat(64);

function database() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT,
      commission_snapshot_required INTEGER,
      commission_payer_tahawy_rule_version TEXT,
      commission_total_tahawy TEXT,
      buyer_commission_tahawy TEXT,
      seller_commission_tahawy TEXT,
      budget_surplus_remainder_tahawy TEXT,
      commission_payer_tahawy_snapshot_json TEXT,
      commission_payer_tahawy_snapshot_sha256 TEXT,
      unit_price_minor INTEGER,
      quantity INTEGER,
      commission_basis_minor INTEGER,
      currency TEXT,
      currency_minor_unit_precision INTEGER,
      currency_definition_version_id TEXT,
      merchant_id TEXT
    );
  `);
  db.exec(migration);
  return db;
}

function exactSnapshot() {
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

test("default-closed trigger permits only fully snapshotless idempotent orders", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders (
        id,idempotency_key,commission_snapshot_required,commission_payer_tahawy_rule_version,
        commission_total_tahawy,buyer_commission_tahawy,seller_commission_tahawy,
        budget_surplus_remainder_tahawy,commission_payer_tahawy_snapshot_json,
        commission_payer_tahawy_snapshot_sha256
      ) VALUES ('off-1','order-key-off',0,NULL,NULL,NULL,NULL,NULL,NULL,NULL)
    `).run();
    expect(() => db.query(`
      INSERT INTO orders (
        id,idempotency_key,commission_snapshot_required,commission_payer_tahawy_rule_version
      ) VALUES ('off-2','order-key-off-2',0,?)
    `).run(rule)).toThrow();
    expect(() => db.query(`
      INSERT INTO orders (id,idempotency_key,commission_snapshot_required)
      VALUES ('invalid','order-key-invalid',2)
    `).run()).toThrow();
    expect(db.query("SELECT commission_snapshot_required FROM orders WHERE id='off-1'").get()).toEqual({ commission_snapshot_required: 0 });
  } finally {
    db.close();
  }
});

test("explicitly enabled orders retain the complete exact TAHAWY snapshot contract", () => {
  const db = database();
  try {
    db.query(`
      INSERT INTO orders (
        id,idempotency_key,commission_snapshot_required,commission_payer_tahawy_rule_version,
        commission_total_tahawy,buyer_commission_tahawy,seller_commission_tahawy,
        budget_surplus_remainder_tahawy,commission_payer_tahawy_snapshot_json,
        commission_payer_tahawy_snapshot_sha256,unit_price_minor,quantity,commission_basis_minor,
        currency,currency_minor_unit_precision,currency_definition_version_id,merchant_id
      ) VALUES (
        'on-1','order-key-on',1,?,?,?,?,?,?,?,?,?,?,?,?,?,?
      )
    `).run(
      rule,"250000000","125000000","125000000","0",exactSnapshot(),hash,
      100,1,100,"EGP",2,"egp-v1","merchant-1"
    );
    expect(() => db.query(`
      INSERT INTO orders (
        id,idempotency_key,commission_snapshot_required,commission_payer_tahawy_rule_version,
        commission_total_tahawy,buyer_commission_tahawy,seller_commission_tahawy,
        budget_surplus_remainder_tahawy,commission_payer_tahawy_snapshot_json,
        commission_payer_tahawy_snapshot_sha256,unit_price_minor,quantity,commission_basis_minor,
        currency,currency_minor_unit_precision,currency_definition_version_id,merchant_id
      ) VALUES (
        'on-bad','order-key-on-bad',1,?,?,?,?,?,?,?,?,?,?,?,?,?,?
      )
    `).run(
      rule,"250000000","125000000","125000000","0",exactSnapshot().replace('"grossMinor":100','"grossMinor":101'),hash,
      100,1,100,"EGP",2,"egp-v1","merchant-1"
    )).toThrow();
  } finally {
    db.close();
  }
});
