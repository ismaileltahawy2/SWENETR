import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

test("price-uplift migration preserves historical customer prices and snapshots their existing unit price as base", () => {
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

    const migration = readFileSync(
      new URL("../migrations/0006_order_price_uplift_snapshot.sql", import.meta.url),
      "utf8",
    );
    db.exec(migration);

    expect(
      db.query(
        "SELECT unit_price_minor, total_minor, base_unit_price_minor, project_uplift_unit_minor, project_uplift_rate_bps FROM orders WHERE id='legacy-order'",
      ).get(),
    ).toEqual({
      unit_price_minor: 50500,
      total_minor: 151500,
      base_unit_price_minor: 50500,
      project_uplift_unit_minor: 0,
      project_uplift_rate_bps: 0,
    });
  } finally {
    db.close();
  }
});

test("price-uplift migration backfills a zero-priced historical order without changing its totals", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        unit_price_minor INTEGER NOT NULL,
        total_minor INTEGER NOT NULL
      );
      INSERT INTO orders (id, unit_price_minor, total_minor)
      VALUES ('legacy-zero-order', 0, 0);
    `);

    const migration = readFileSync(
      new URL("../migrations/0006_order_price_uplift_snapshot.sql", import.meta.url),
      "utf8",
    );
    db.exec(migration);

    expect(
      db.query(
        "SELECT unit_price_minor, total_minor, base_unit_price_minor, project_uplift_unit_minor, project_uplift_rate_bps FROM orders WHERE id='legacy-zero-order'",
      ).get(),
    ).toEqual({
      unit_price_minor: 0,
      total_minor: 0,
      base_unit_price_minor: 0,
      project_uplift_unit_minor: 0,
      project_uplift_rate_bps: 0,
    });
  } finally {
    db.close();
  }
});
