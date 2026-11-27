import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/0298_exact_tahawy_database_arithmetic_guards.sql", import.meta.url), "utf8");

function database() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      commission_payer_tahawy_rule_version TEXT,
      commission_basis_minor INTEGER,
      commission_total_tahawy TEXT,
      buyer_commission_tahawy TEXT,
      seller_commission_tahawy TEXT,
      budget_surplus_remainder_tahawy TEXT
    );
    CREATE TABLE commission_pending_vault (
      payer_commission_tahawy_rule_version TEXT,
      effective_payer_commission_total_tahawy TEXT,
      effective_payer_buyer_commission_tahawy TEXT,
      effective_payer_seller_commission_tahawy TEXT,
      effective_payer_budget_surplus_remainder_tahawy TEXT
    );
    CREATE TABLE order_quantity_adjustments (
      payer_rule_version TEXT,
      original_payer_commission_total_tahawy TEXT,
      original_payer_buyer_commission_tahawy TEXT,
      original_payer_seller_commission_tahawy TEXT,
      previous_remaining_payer_commission_total_tahawy TEXT,
      previous_remaining_payer_buyer_commission_tahawy TEXT,
      previous_remaining_payer_seller_commission_tahawy TEXT,
      remaining_payer_commission_total_tahawy TEXT,
      remaining_payer_buyer_commission_tahawy TEXT,
      remaining_payer_seller_commission_tahawy TEXT,
      adjustment_cancelled_payer_commission_total_tahawy TEXT,
      adjustment_cancelled_payer_buyer_commission_tahawy TEXT,
      adjustment_cancelled_payer_seller_commission_tahawy TEXT,
      cancelled_payer_commission_total_tahawy TEXT,
      cancelled_payer_buyer_commission_tahawy TEXT,
      cancelled_payer_seller_commission_tahawy TEXT
    );
  `);
  db.exec(migration);
  return db;
}

const rule = "commission-payer-v3-equal-125bp-tahawy";

test("SQLite order trigger enforces exact 1.25% shares without numeric TAHAWY casts", () => {
  const db = database();
  try {
    db.query("INSERT INTO orders VALUES(?,?,?,?,?,?)").run(rule, 1000, "2500000000", "1250000000", "1250000000", "0");
    db.query("INSERT INTO orders VALUES(?,?,?,?,?,?)").run(rule, 9007199254740991, "22517998136852477500000", "11258999068426238750000", "11258999068426238750000", "0");
    expect(() => db.query("INSERT INTO orders VALUES(?,?,?,?,?,?)").run(rule, 1000, "2500000000", "1250000001", "1250000001", "0")).toThrow();
    expect(() => db.query("INSERT INTO orders VALUES(?,?,?,?,?,?)").run(rule, 1000, "2500000001", "1250000000", "1250000000", "0")).toThrow();
    expect(() => db.query("INSERT INTO orders VALUES(?,?,?,?,?,?)").run(rule, 1000, "2500000000", "1250000000", "1250000000", "1")).toThrow();
  } finally {
    db.close();
  }
});

test("SQLite pending-vault trigger conserves the effective exact payer shares", () => {
  const db = database();
  try {
    db.query("INSERT INTO commission_pending_vault VALUES(?,?,?,?,?)").run(rule, "2000000000", "1000000000", "1000000000", "0");
    expect(() => db.query("INSERT INTO commission_pending_vault VALUES(?,?,?,?,?)").run(rule, "2000000001", "1000000000", "1000000000", "0")).toThrow();
    expect(() => db.query("INSERT INTO commission_pending_vault VALUES(?,?,?,?,?)").run(rule, "2000000000", "1000000000", "999999999", "0")).toThrow();
  } finally {
    db.close();
  }
});

test("SQLite cancellation trigger checks every persisted total against equal payer shares", () => {
  const db = database();
  const values = [
    rule, "200", "100", "100",
    "160", "80", "80",
    "120", "60", "60",
    "40", "20", "20",
    "80", "40", "40",
  ];
  try {
    db.query("INSERT INTO order_quantity_adjustments VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(...values);
    const invalid = [...values];
    invalid[6] = "79";
    expect(() => db.query("INSERT INTO order_quantity_adjustments VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(...invalid)).toThrow();
  } finally {
    db.close();
  }
});
