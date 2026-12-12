import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../migrations/0343_exact_tahawy_gate_activation_gross_arithmetic.sql", import.meta.url),
  "utf8",
);
const failClosedRuleMigration = readFileSync(
  new URL("../migrations/0344_fail_closed_tahawy_activation_rule_version.sql", import.meta.url),
  "utf8",
);

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      commission_snapshot_required INTEGER NOT NULL,
      total_minor INTEGER NOT NULL,
      commission_basis_minor INTEGER,
      commission_payer_tahawy_rule_version TEXT,
      buyer_commission_tahawy TEXT,
      seller_commission_tahawy TEXT,
      commission_total_tahawy TEXT,
      budget_surplus_remainder_tahawy TEXT
    );
  `);
  db.exec(migration);
  db.exec(failClosedRuleMigration);
  return db;
}

function insertGateOffOrder(db: Database, id: string, grossMinor: number) {
  db.query(`
    INSERT INTO orders(id,commission_snapshot_required,total_minor,commission_basis_minor)
    VALUES (?,0,?,0)
  `).run(id,grossMinor);
}

const payerShare = (grossMinor: bigint) => (grossMinor * 1_250_000n).toString();

function activate(
  db: Database,
  id: string,
  grossMinor: number,
  buyer: string,
  seller: string,
  total: string,
  payerRuleVersion: string | null = "commission-payer-v3-equal-125bp-tahawy",
) {
  db.query(`
    UPDATE orders SET commission_snapshot_required=1,commission_basis_minor=?,
      commission_payer_tahawy_rule_version=?,
      buyer_commission_tahawy=?,seller_commission_tahawy=?,commission_total_tahawy=?,
      budget_surplus_remainder_tahawy='0'
    WHERE id=?
  `).run(grossMinor,payerRuleVersion,buyer,seller,total,id);
}

test("0343 accepts exact TAHAWY payer amounts when activating an existing gate-closed order", () => {
  const db = setup();
  try {
    insertGateOffOrder(db,"valid-activation",200);
    activate(db,"valid-activation",200,payerShare(200n),payerShare(200n),(BigInt(payerShare(200n))*2n).toString());
    expect(db.query("SELECT commission_snapshot_required,buyer_commission_tahawy,seller_commission_tahawy,commission_total_tahawy FROM orders WHERE id='valid-activation'").get())
      .toEqual({
        commission_snapshot_required:1,
        buyer_commission_tahawy:payerShare(200n),
        seller_commission_tahawy:payerShare(200n),
        commission_total_tahawy:(BigInt(payerShare(200n))*2n).toString(),
      });
  } finally {
    db.close();
  }
});

test("0343 rejects an equal but one-unit-understated TAHAWY payer split on activation", () => {
  const db = setup();
  try {
    insertGateOffOrder(db,"understated-activation",200);
    const forgedShare = (BigInt(payerShare(200n))-1n).toString();
    expect(() => activate(db,"understated-activation",200,forgedShare,forgedShare,(BigInt(forgedShare)*2n).toString()))
      .toThrow(/exact 1.25% gross/);
    expect(db.query("SELECT commission_snapshot_required FROM orders WHERE id='understated-activation'").get())
      .toEqual({commission_snapshot_required:0});
  } finally {
    db.close();
  }
});

test("0343 rejects a mismatched total even when both payer shares are individually exact", () => {
  const db = setup();
  try {
    insertGateOffOrder(db,"wrong-total-activation",200);
    expect(() => activate(db,"wrong-total-activation",200,payerShare(200n),payerShare(200n),(BigInt(payerShare(200n))*2n+1n).toString()))
      .toThrow(/exact 1.25% gross/);
    expect(db.query("SELECT commission_snapshot_required FROM orders WHERE id='wrong-total-activation'").get())
      .toEqual({commission_snapshot_required:0});
  } finally {
    db.close();
  }
});

test("0344 rejects an activation with no exact TAHAWY payer rule version", () => {
  const db = setup();
  try {
    insertGateOffOrder(db,"missing-rule-activation",200);
    expect(() => activate(
      db,"missing-rule-activation",200,payerShare(200n),payerShare(200n),
      (BigInt(payerShare(200n))*2n).toString(),null,
    )).toThrow(/exact 1.25% gross/);
    expect(db.query("SELECT commission_snapshot_required FROM orders WHERE id='missing-rule-activation'").get())
      .toEqual({commission_snapshot_required:0});
  } finally {
    db.close();
  }
});

test("0344 rejects an activation with an unsupported TAHAWY payer rule version", () => {
  const db = setup();
  try {
    insertGateOffOrder(db,"wrong-rule-activation",200);
    expect(() => activate(
      db,"wrong-rule-activation",200,payerShare(200n),payerShare(200n),
      (BigInt(payerShare(200n))*2n).toString(),"commission-payer-v2-buyer-only",
    )).toThrow(/exact 1.25% gross/);
    expect(db.query("SELECT commission_snapshot_required FROM orders WHERE id='wrong-rule-activation'").get())
      .toEqual({commission_snapshot_required:0});
  } finally {
    db.close();
  }
});

test("0343 multiplies maximum safe gross exactly without a 64-bit TAHAWY conversion", () => {
  const db = setup();
  try {
    const maxSafeGross = Number.MAX_SAFE_INTEGER;
    insertGateOffOrder(db,"max-safe-activation",maxSafeGross);
    activate(db,"max-safe-activation",maxSafeGross,payerShare(BigInt(maxSafeGross)),payerShare(BigInt(maxSafeGross)),
      (BigInt(payerShare(BigInt(maxSafeGross)))*2n).toString());
    expect(db.query("SELECT commission_total_tahawy FROM orders WHERE id='max-safe-activation'").get())
      .toEqual({commission_total_tahawy:(BigInt(maxSafeGross)*2_500_000n).toString()});
  } finally {
    db.close();
  }
});
