import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

test("separate-commission migration preserves historical totals and defaults unknown fees to zero", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        unit_price_minor INTEGER NOT NULL,
        total_minor INTEGER NOT NULL
      );
      INSERT INTO orders (id, unit_price_minor, total_minor)
      VALUES ('legacy-order', 50500, 151500);
    `);
    for (const name of ["0006_order_price_uplift_snapshot.sql", "0007_order_separate_commission.sql"]) {
      db.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
    }
    expect(db.query("SELECT unit_price_minor,total_minor,swenetr_commission_unit_minor,swenetr_commission_rate_bps,external_platform_fee_total_minor,external_platform_id,external_platform_fee_policy_version FROM orders WHERE id='legacy-order'").get()).toEqual({
      unit_price_minor: 50500,
      total_minor: 151500,
      swenetr_commission_unit_minor: 0,
      swenetr_commission_rate_bps: 0,
      external_platform_fee_total_minor: 0,
      external_platform_id: null,
      external_platform_fee_policy_version: null,
    });
  } finally {
    db.close();
  }
});

test("separate-commission migration rejects negative commission and platform fees", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders (id TEXT PRIMARY KEY, unit_price_minor INTEGER NOT NULL, total_minor INTEGER NOT NULL);
      INSERT INTO orders VALUES ('legacy-order', 10000, 10000);
    `);
    db.exec(readFileSync(new URL("../migrations/0006_order_price_uplift_snapshot.sql", import.meta.url), "utf8"));
    db.exec(readFileSync(new URL("../migrations/0007_order_separate_commission.sql", import.meta.url), "utf8"));
    expect(() => db.query("UPDATE orders SET swenetr_commission_unit_minor=-1 WHERE id='legacy-order'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET external_platform_fee_total_minor=-1 WHERE id='legacy-order'").run()).toThrow();
  } finally {
    db.close();
  }
});
