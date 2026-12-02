import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/0298_exact_tahawy_database_arithmetic_guards.sql", import.meta.url), "utf8");
const conservationMigration = readFileSync(new URL("../migrations/0299_exact_tahawy_cancellation_conservation.sql", import.meta.url), "utf8");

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
      gross_minor INTEGER NOT NULL,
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
      cancelled_payer_seller_commission_tahawy TEXT,
      order_id TEXT NOT NULL,
      sequence_number INTEGER NOT NULL
    );
  `);
  db.exec(migration);
  db.exec(conservationMigration);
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
    db.query("INSERT INTO commission_pending_vault VALUES(?,?,?,?,?,?)").run(rule, 800, "2000000000", "1000000000", "1000000000", "0");
    expect(() => db.query("INSERT INTO commission_pending_vault VALUES(?,?,?,?,?,?)").run(rule, 800, "2000000001", "1000000000", "1000000000", "0")).toThrow();
    expect(() => db.query("INSERT INTO commission_pending_vault VALUES(?,?,?,?,?,?)").run(rule, 800, "2000000000", "1000000000", "999999999", "0")).toThrow();
    expect(() => db.query("INSERT INTO commission_pending_vault VALUES(?,?,?,?,?,?)").run(rule, 801, "2000000000", "1000000000", "1000000000", "0")).toThrow();
  } finally {
    db.close();
  }
});

test("SQLite cancellation triggers enforce payer equality and sequential exact decimal conservation", () => {
  const db = database();
  const columns = "payer_rule_version,original_payer_commission_total_tahawy,original_payer_buyer_commission_tahawy,original_payer_seller_commission_tahawy,previous_remaining_payer_commission_total_tahawy,previous_remaining_payer_buyer_commission_tahawy,previous_remaining_payer_seller_commission_tahawy,remaining_payer_commission_total_tahawy,remaining_payer_buyer_commission_tahawy,remaining_payer_seller_commission_tahawy,adjustment_cancelled_payer_commission_total_tahawy,adjustment_cancelled_payer_buyer_commission_tahawy,adjustment_cancelled_payer_seller_commission_tahawy,cancelled_payer_commission_total_tahawy,cancelled_payer_buyer_commission_tahawy,cancelled_payer_seller_commission_tahawy,order_id,sequence_number";
  const insert = db.query("INSERT INTO order_quantity_adjustments (" + columns + ") VALUES (" + Array(18).fill("?").join(",") + ")");
  const first = [
    rule, "200", "100", "100",
    "200", "100", "100",
    "160", "80", "80",
    "40", "20", "20",
    "40", "20", "20",
    "order-1", 1,
  ];
  const second = [
    rule, "200", "100", "100",
    "160", "80", "80",
    "120", "60", "60",
    "40", "20", "20",
    "80", "40", "40",
    "order-1", 2,
  ];
  try {
    insert.run(...first);
    insert.run(...second);
    // Different digit lengths must be added from the least-significant side.
    const differentDigitWidths = [
      rule, "200", "100", "100",
      "200", "100", "100",
      "18", "9", "9",
      "182", "91", "91",
      "182", "91", "91",
      "order-2", 1,
    ];
    insert.run(...differentDigitWidths);
    const brokenDelta = [...first];
    brokenDelta[10] = "42";
    brokenDelta[11] = "21";
    brokenDelta[12] = "21";
    expect(() => insert.run(...brokenDelta)).toThrow();
    const brokenCumulative = [...second];
    brokenCumulative[13] = "82";
    brokenCumulative[14] = "41";
    brokenCumulative[15] = "41";
    expect(() => insert.run(...brokenCumulative)).toThrow();
    const brokenPrevious = [...second];
    brokenPrevious[4] = "158";
    brokenPrevious[5] = "79";
    brokenPrevious[6] = "79";
    expect(() => insert.run(...brokenPrevious)).toThrow();
  } finally {
    db.close();
  }
});
