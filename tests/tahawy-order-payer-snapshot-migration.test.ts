import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function createDb() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      commission_snapshot_required INTEGER NOT NULL DEFAULT 0,
      commission_payer_rule_version TEXT,
      total_minor INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'EGP'
    );
  `);
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0278_tahawy_order_payer_snapshot.sql"), "utf8"));
  return db;
}

const VALID_TAHAWY_SNAPSHOT = {
  commission_snapshot_required: 1,
  total_minor: 100000,
  currency: "EGP",
  commission_payer_tahawy_rule_version: "commission-payer-split-v2-tahawy-equal",
  commission_gross_tahawy: "10000000000000",
  commission_total_tahawy: "250000000000",
  buyer_commission_tahawy: "125000000000",
  seller_commission_tahawy: "125000000000",
  budget_surplus_remainder_tahawy: "0",
  buyer_payable_total_tahawy: "10125000000000",
  seller_net_tahawy: "9875000000000",
};

test("0278 preserves legacy and v1 orders without backfilling TAHAWY snapshots", () => {
  const db = createDb();
  try {
    db.query("INSERT INTO orders (id,commission_snapshot_required) VALUES ('legacy',0)").run();
    db.query("INSERT INTO orders (id,commission_snapshot_required,commission_payer_rule_version) VALUES ('v1',1,'commission-payer-v1-buyer-full-fee')").run();
    expect(db.query("SELECT commission_payer_tahawy_rule_version,commission_total_tahawy FROM orders WHERE id='legacy'").get())
      .toEqual({ commission_payer_tahawy_rule_version: null, commission_total_tahawy: null });
    expect(db.query("SELECT commission_payer_tahawy_rule_version,commission_total_tahawy FROM orders WHERE id='v1'").get())
      .toEqual({ commission_payer_tahawy_rule_version: null, commission_total_tahawy: null });
  } finally {
    db.close();
  }
});

test("0278 accepts complete canonical TAHAWY payer facts for the new version", () => {
  const db = createDb();
  try {
    const columns = Object.keys(VALID_TAHAWY_SNAPSHOT);
    db.query(`INSERT INTO orders (id,${columns.join(",")}) VALUES (?,${columns.map(() => "?").join(",")})`)
      .run("v2-valid", ...columns.map((key) => VALID_TAHAWY_SNAPSHOT[key as keyof typeof VALID_TAHAWY_SNAPSHOT]));
    expect(db.query("SELECT commission_total_tahawy,buyer_commission_tahawy,seller_commission_tahawy,budget_surplus_remainder_tahawy FROM orders WHERE id='v2-valid'").get())
      .toEqual({
        commission_total_tahawy: "250000000000",
        buyer_commission_tahawy: "125000000000",
        seller_commission_tahawy: "125000000000",
        budget_surplus_remainder_tahawy: "0",
      });
  } finally {
    db.close();
  }
});

test("0278 performs exact TAHAWY division beyond SQLite signed 64-bit range", () => {
  const db = createDb();
  try {
    const values = {
      ...VALID_TAHAWY_SNAPSHOT,
      total_minor: 9007199254740991,
      commission_gross_tahawy: "900719925474099100000000",
      commission_total_tahawy: "22517998136852477500000",
      buyer_commission_tahawy: "11258999068426238750000",
      seller_commission_tahawy: "11258999068426238750000",
      buyer_payable_total_tahawy: "911978924542525338750000",
      seller_net_tahawy: "889460926405672861250000",
    };
    const columns = Object.keys(values);
    db.query(`INSERT INTO orders (id,${columns.join(",")}) VALUES (?,${columns.map(() => "?").join(",")})`)
      .run("v2-large", ...columns.map((key) => values[key as keyof typeof values]));
    expect(db.query("SELECT id FROM orders WHERE id='v2-large'").get()).toEqual({ id: "v2-large" });
  } finally {
    db.close();
  }
});

test("0278 rejects incomplete, malformed, or wrong-version TAHAWY snapshots", () => {
  const db = createDb();
  try {
    const columns = Object.keys(VALID_TAHAWY_SNAPSHOT);
    const insert = (id: string, values: Record<string, unknown>) => db.query(
      `INSERT INTO orders (id,${columns.join(",")}) VALUES (?,${columns.map(() => "?").join(",")})`,
    ).run(id, ...columns.map((key) => values[key] ?? null));
    expect(() => insert("incomplete", {
      ...VALID_TAHAWY_SNAPSHOT,
      seller_net_tahawy: null,
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => db.query(
      "INSERT INTO orders (id,commission_snapshot_required,commission_total_tahawy) VALUES ('orphan-field',1,'10')",
    ).run()).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("gross-mismatch", {
      ...VALID_TAHAWY_SNAPSHOT,
      total_minor: 100001,
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("unsupported-currency", {
      ...VALID_TAHAWY_SNAPSHOT,
      currency: "USD",
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("leading-zero", {
      ...VALID_TAHAWY_SNAPSHOT,
      buyer_commission_tahawy: "0125",
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("wrong-version", {
      ...VALID_TAHAWY_SNAPSHOT,
      commission_payer_tahawy_rule_version: "unknown",
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("unequal-payers", {
      ...VALID_TAHAWY_SNAPSHOT,
      seller_commission_tahawy: "125000000001",
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("wrong-half", {
      ...VALID_TAHAWY_SNAPSHOT,
      buyer_commission_tahawy: "124999999999",
      seller_commission_tahawy: "124999999999",
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("wrong-rate", {
      ...VALID_TAHAWY_SNAPSHOT,
      commission_total_tahawy: "250000000001",
      buyer_commission_tahawy: "125000000000",
      seller_commission_tahawy: "125000000000",
      budget_surplus_remainder_tahawy: "1",
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("wrong-buyer-total", {
      ...VALID_TAHAWY_SNAPSHOT,
      buyer_payable_total_tahawy: "10125000000001",
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("wrong-seller-net", {
      ...VALID_TAHAWY_SNAPSHOT,
      seller_net_tahawy: "9875000000001",
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("wrong-surplus-parity", {
      ...VALID_TAHAWY_SNAPSHOT,
      commission_total_tahawy: "250000000001",
      budget_surplus_remainder_tahawy: "0",
    })).toThrow(/TAHAWY payer snapshot/);
    expect(() => insert("odd-total-inconsistent-with-gross", {
      ...VALID_TAHAWY_SNAPSHOT,
      commission_total_tahawy: "250000000001",
      budget_surplus_remainder_tahawy: "1",
      buyer_commission_tahawy: "125000000000",
      seller_commission_tahawy: "125000000000",
    })).toThrow(/TAHAWY payer snapshot/);
  } finally {
    db.close();
  }
});

test("0278 makes all TAHAWY payer snapshot fields immutable", () => {
  const db = createDb();
  try {
    const columns = Object.keys(VALID_TAHAWY_SNAPSHOT);
    db.query(`INSERT INTO orders (id,${columns.join(",")}) VALUES (?,${columns.map(() => "?").join(",")})`)
      .run("v2-immutable", ...columns.map((key) => VALID_TAHAWY_SNAPSHOT[key as keyof typeof VALID_TAHAWY_SNAPSHOT]));
    const immutableSnapshotFields = columns.filter((field) =>
      field === "commission_payer_tahawy_rule_version" || field.endsWith("_tahawy")
    );
    for (const field of immutableSnapshotFields) {
      expect(() => db.query(`UPDATE orders SET ${field}='1' WHERE id='v2-immutable'`).run())
        .toThrow(/TAHAWY payer order snapshots are immutable/);
    }
  } finally {
    db.close();
  }
});
