import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../migrations/0342_exact_tahawy_adjustment_gross_arithmetic.sql", import.meta.url),
  "utf8",
);

function setup() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE order_quantity_adjustments (
      id TEXT PRIMARY KEY,
      payer_rule_version TEXT,
      remaining_gross_minor INTEGER NOT NULL,
      adjustment_cancelled_gross_minor INTEGER NOT NULL,
      remaining_payer_buyer_commission_tahawy TEXT,
      adjustment_cancelled_payer_buyer_commission_tahawy TEXT
    );
  `);
  db.exec(migration);
  return db;
}

function insert(db: Database, values: {
  id: string;
  remainingGross: number;
  cancelledGross: number;
  remainingBuyerTahawy: string;
  cancelledBuyerTahawy: string;
}) {
  db.query(`
    INSERT INTO order_quantity_adjustments (
      id,payer_rule_version,remaining_gross_minor,adjustment_cancelled_gross_minor,
      remaining_payer_buyer_commission_tahawy,adjustment_cancelled_payer_buyer_commission_tahawy
    ) VALUES (?,'commission-payer-v3-equal-125bp-tahawy',?,?,?,?)
  `).run(values.id,values.remainingGross,values.cancelledGross,values.remainingBuyerTahawy,values.cancelledBuyerTahawy);
}

const exactPayerShare = (grossMinor: bigint) => (grossMinor * 1_250_000n).toString();

test("0342 accepts exact 1.25% TAHAWY amounts for the remaining and incrementally cancelled gross", () => {
  const db = setup();
  try {
    insert(db,{
      id:"exact-small",
      remainingGross:200,
      cancelledGross:100,
      remainingBuyerTahawy:exactPayerShare(200n),
      cancelledBuyerTahawy:exactPayerShare(100n),
    });
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});

test("0342 leaves historical adjustments without the v3 payer rule unchanged", () => {
  const db = setup();
  try {
    db.query(`
      INSERT INTO order_quantity_adjustments (
        id,payer_rule_version,remaining_gross_minor,adjustment_cancelled_gross_minor,
        remaining_payer_buyer_commission_tahawy,adjustment_cancelled_payer_buyer_commission_tahawy
      ) VALUES ('legacy-adjustment',NULL,200,100,NULL,NULL)
    `).run();
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({count:1});
  } finally {
    db.close();
  }
});

test("0342 rejects a conserved but one-unit-skewed remaining payer share", () => {
  const db = setup();
  try {
    // Both payer shares can remain equal, totals can remain twice either share,
    // and the previous balance can still be conserved. The amount is nevertheless
    // wrong by one TAHAWY unit for the recorded remaining gross.
    expect(() => insert(db,{
      id:"skewed-remaining",
      remainingGross:200,
      cancelledGross:100,
      remainingBuyerTahawy:(BigInt(exactPayerShare(200n))-1n).toString(),
      cancelledBuyerTahawy:(BigInt(exactPayerShare(100n))+1n).toString(),
    })).toThrow(/exact 1.25%/);
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({count:0});
  } finally {
    db.close();
  }
});

test("0342 rejects an independently skewed incremental cancellation amount", () => {
  const db = setup();
  try {
    expect(() => insert(db,{
      id:"skewed-cancellation",
      remainingGross:200,
      cancelledGross:100,
      remainingBuyerTahawy:exactPayerShare(200n),
      cancelledBuyerTahawy:(BigInt(exactPayerShare(100n))+1n).toString(),
    })).toThrow(/exact 1.25%/);
    expect(db.query("SELECT COUNT(*) AS count FROM order_quantity_adjustments").get()).toEqual({count:0});
  } finally {
    db.close();
  }
});

test("0342 multiplies the maximum supported minor-unit gross without 64-bit TAHAWY overflow", () => {
  const db = setup();
  try {
    const maxSafeGross = Number.MAX_SAFE_INTEGER;
    insert(db,{
      id:"max-safe-gross",
      remainingGross:maxSafeGross-1,
      cancelledGross:1,
      remainingBuyerTahawy:exactPayerShare(BigInt(maxSafeGross-1)),
      cancelledBuyerTahawy:exactPayerShare(1n),
    });
    expect(db.query("SELECT remaining_payer_buyer_commission_tahawy FROM order_quantity_adjustments WHERE id='max-safe-gross'").get())
      .toEqual({remaining_payer_buyer_commission_tahawy:exactPayerShare(BigInt(maxSafeGross-1))});
  } finally {
    db.close();
  }
});
