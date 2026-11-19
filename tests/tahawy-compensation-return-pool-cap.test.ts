import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(`
    CREATE TABLE commission_referral_v3_tahawy_hold_lines (
      id TEXT PRIMARY KEY,
      amount_tahawy TEXT NOT NULL
    );
    CREATE TABLE tahawy_aggregation_compensation_return_entries (
      id TEXT PRIMARY KEY,
      instrument_kind TEXT NOT NULL,
      hold_line_id TEXT NOT NULL,
      amount_tahawy TEXT
    );
  `);
  db.exec(readFileSync(join(import.meta.dir,
    "../migrations/0254_tahawy_compensation_return_pool_cap.sql"), "utf8"));
  db.query("INSERT INTO commission_referral_v3_tahawy_hold_lines (id,amount_tahawy) VALUES (?,?)")
    .run("vertical-line", "100000000000000000000000000000000000000");
  db.query("INSERT INTO commission_referral_v3_tahawy_hold_lines (id,amount_tahawy) VALUES (?,?)")
    .run("horizontal-line", "900");
});

afterEach(() => db.close());

function addReturn(id: string, holdLineId: string, amount: string) {
  db.query(`
    INSERT INTO tahawy_aggregation_compensation_return_entries
      (id,instrument_kind,hold_line_id,amount_tahawy)
    VALUES (?, 'tahawy_source_pool', ?, ?)
  `).run(id, holdLineId, amount);
}

describe("TAHAWY compensation return pool cap", () => {
  test("allows cumulative returns exactly equal to the original hold line", () => {
    addReturn("v1", "vertical-line", "99999999999999999999999999999999999999");
    addReturn("v2", "vertical-line", "1");
    expect(db.query(`
      SELECT COUNT(*) AS count FROM tahawy_aggregation_compensation_return_entries
      WHERE hold_line_id='vertical-line'
    `).get()).toEqual({ count: 2 });
  });

  test("rejects a later line return that pushes the mechanism above its original hold", () => {
    addReturn("h1", "horizontal-line", "899");
    expect(() => addReturn("h2", "horizontal-line", "2"))
      .toThrow(/exceed the exact original mechanism hold-line amount/);
    expect(db.query(`
      SELECT COUNT(*) AS count FROM tahawy_aggregation_compensation_return_entries
      WHERE hold_line_id='horizontal-line'
    `).get()).toEqual({ count: 1 });
  });

  test("does not mix vertical and horizontal hold-line balances", () => {
    addReturn("h-full", "horizontal-line", "900");
    addReturn("v-full", "vertical-line", "100000000000000000000000000000000000000");
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_compensation_return_entries").get())
      .toEqual({ count: 2 });
  });

  test("does not apply the TAHAWY cap to cash-entitlement return rows", () => {
    db.query(`
      INSERT INTO tahawy_aggregation_compensation_return_entries
        (id,instrument_kind,hold_line_id,amount_tahawy)
      VALUES ('cash-leg','cash_entitlement','vertical-line',NULL)
    `).run();
    expect(db.query("SELECT COUNT(*) AS count FROM tahawy_aggregation_compensation_return_entries").get())
      .toEqual({ count: 1 });
  });
});
