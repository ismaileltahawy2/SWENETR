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
        total_minor INTEGER NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0)
      );
      INSERT INTO orders (id, unit_price_minor, total_minor, quantity)
      VALUES ('legacy-order', 50500, 151500, 3);
    `);
    for (const name of ["0014_order_price_uplift_snapshot.sql", "0015_order_separate_commission.sql"]) {
      db.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
    }
    expect(db.query("SELECT unit_price_minor,total_minor,swenetr_commission_unit_minor,swenetr_commission_total_minor,swenetr_commission_rate_bps,external_platform_fee_total_minor,external_platform_id,external_platform_fee_policy_version FROM orders WHERE id='legacy-order'").get()).toEqual({
      unit_price_minor: 50500,
      total_minor: 151500,
      swenetr_commission_unit_minor: 0,
      swenetr_commission_total_minor: 0,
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
      CREATE TABLE orders (id TEXT PRIMARY KEY, unit_price_minor INTEGER NOT NULL, total_minor INTEGER NOT NULL, quantity INTEGER NOT NULL CHECK (quantity > 0));
      INSERT INTO orders VALUES ('legacy-order', 10000, 10000, 1);
    `);
    db.exec(readFileSync(new URL("../migrations/0014_order_price_uplift_snapshot.sql", import.meta.url), "utf8"));
    db.exec(readFileSync(new URL("../migrations/0015_order_separate_commission.sql", import.meta.url), "utf8"));
    expect(() => db.query("UPDATE orders SET swenetr_commission_unit_minor=-1 WHERE id='legacy-order'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET swenetr_commission_total_minor=-1 WHERE id='legacy-order'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET external_platform_fee_total_minor=-1 WHERE id='legacy-order'").run()).toThrow();
  } finally {
    db.close();
  }
});

test("new orders enforce the merchant price plus order-level SWENETR commission and platform fee", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        unit_price_minor INTEGER NOT NULL,
        total_minor INTEGER NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0)
      );
      INSERT INTO orders (id, unit_price_minor, total_minor, quantity)
      VALUES ('legacy-order', 50500, 151500, 3);
    `);
    db.exec(readFileSync(new URL("../migrations/0014_order_price_uplift_snapshot.sql", import.meta.url), "utf8"));
    db.exec(readFileSync(new URL("../migrations/0015_order_separate_commission.sql", import.meta.url), "utf8"));

    db.query(`INSERT INTO orders (
      id, unit_price_minor, total_minor, quantity,
      swenetr_commission_unit_minor, swenetr_commission_total_minor, swenetr_commission_rate_bps,
      external_platform_fee_total_minor
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run("new-order", 50000, 151500, 3, 500, 1500, 100, 0);

    expect(db.query("SELECT unit_price_minor,total_minor,quantity,swenetr_commission_unit_minor,swenetr_commission_total_minor,swenetr_commission_rate_bps,external_platform_fee_total_minor FROM orders WHERE id='new-order'").get()).toEqual({
      unit_price_minor: 50000,
      total_minor: 151500,
      quantity: 3,
      swenetr_commission_unit_minor: 500,
      swenetr_commission_total_minor: 1500,
      swenetr_commission_rate_bps: 100,
      external_platform_fee_total_minor: 0,
    });

    expect(() => db.query(`INSERT INTO orders (
      id, unit_price_minor, total_minor, quantity,
      swenetr_commission_unit_minor, swenetr_commission_total_minor, swenetr_commission_rate_bps,
      external_platform_fee_total_minor
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run("bad-total", 50000, 151499, 3, 500, 1500, 100, 0)).toThrow();

    expect(() => db.query("UPDATE orders SET swenetr_commission_rate_bps=200,swenetr_commission_unit_minor=1000,total_minor=153000 WHERE id='new-order'").run()).toThrow();
    expect(() => db.query("UPDATE orders SET total_minor=150000 WHERE id='new-order'").run()).toThrow();

    // Commission is rounded once against the order subtotal, not per unit.
    db.query(`INSERT INTO orders (
      id, unit_price_minor, total_minor, quantity,
      swenetr_commission_unit_minor, swenetr_commission_total_minor, swenetr_commission_rate_bps,
      external_platform_fee_total_minor
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run("small-unit-order", 49, 148, 3, 0, 1, 100, 0);
    expect(db.query("SELECT total_minor,swenetr_commission_unit_minor,swenetr_commission_total_minor FROM orders WHERE id='small-unit-order'").get()).toEqual({
      total_minor: 148,
      swenetr_commission_unit_minor: 0,
      swenetr_commission_total_minor: 1,
    });
  } finally {
    db.close();
  }
});

test("external platform fees require policy traceability and are included only as a separate known amount", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        unit_price_minor INTEGER NOT NULL,
        total_minor INTEGER NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0)
      );
    `);
    db.exec(readFileSync(new URL("../migrations/0014_order_price_uplift_snapshot.sql", import.meta.url), "utf8"));
    db.exec(readFileSync(new URL("../migrations/0015_order_separate_commission.sql", import.meta.url), "utf8"));

    db.query(`INSERT INTO orders (
      id, unit_price_minor, total_minor, quantity,
      swenetr_commission_unit_minor, swenetr_commission_total_minor, swenetr_commission_rate_bps,
      external_platform_fee_total_minor, external_platform_id, external_platform_fee_policy_version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run("platform-order", 50000, 51000, 1, 500, 500, 100, 500, "marketplace-x", "fees-v2");

    expect(db.query("SELECT total_minor,external_platform_fee_total_minor,external_platform_id,external_platform_fee_policy_version FROM orders WHERE id='platform-order'").get()).toEqual({
      total_minor: 51000,
      external_platform_fee_total_minor: 500,
      external_platform_id: "marketplace-x",
      external_platform_fee_policy_version: "fees-v2",
    });

    expect(() => db.query(`INSERT INTO orders (
      id, unit_price_minor, total_minor, quantity,
      swenetr_commission_unit_minor, swenetr_commission_total_minor, swenetr_commission_rate_bps,
      external_platform_fee_total_minor
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run("untracked-platform-fee", 50000, 51000, 1, 500, 500, 100, 500)).toThrow();
    expect(() => db.query("UPDATE orders SET external_platform_fee_policy_version=NULL WHERE id='platform-order'").run()).toThrow();
  } finally {
    db.close();
  }
});
