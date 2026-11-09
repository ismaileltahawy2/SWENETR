import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";
import { join } from "node:path";

function createDatabaseBeforeDisplayOnlyGuard() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const migrations = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name) && name !== "0158_legacy_currency_conversion_writes_fail_closed.sql")
    .sort();
  for (const file of migrations) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }

  db.query(`
    INSERT INTO exchange_rate_snapshots
      (id, source_currency, target_currency, rate_scaled, rate_scale, rate_source, effective_at, captured_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "legacy-fx-usd-egp", "USD", "EGP", 5_000_000_000, 100_000_000,
    "historical-source", "2026-10-24T04:00:00Z", "2026-10-24T04:01:00Z",
  );

  const insert = db.query(`
    INSERT INTO currency_conversions (
      id, rate_snapshot_id, purpose, reference_type, reference_id,
      source_amount_minor, source_currency, target_amount_minor, target_currency,
      source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insert.run(
    "legacy-reporting-row", "legacy-fx-usd-egp", "reporting", "order", "legacy-reporting-order",
    1000, "USD", 50000, "EGP", 2, 2, "half_up", "fx-minor-units-v1",
  );
  insert.run(
    "legacy-comparison-row", "legacy-fx-usd-egp", "comparison", "product", "legacy-comparison-product",
    1000, "USD", 50000, "EGP", 2, 2, "half_up", "fx-minor-units-v1",
  );

  db.exec(readFileSync(join(migrationDir, "0158_legacy_currency_conversion_writes_fail_closed.sql"), "utf8"));
  return db;
}

function insertConversion(db: Database, purpose: "reporting" | "comparison" | "settlement", id: string) {
  db.query(`
    INSERT INTO currency_conversions (
      id, rate_snapshot_id, purpose, reference_type, reference_id,
      source_amount_minor, source_currency, target_amount_minor, target_currency,
      source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, "legacy-fx-usd-egp", purpose, "order", id,
    1000, "USD", 50000, "EGP", 2, 2, "half_up", "fx-minor-units-v1",
  );
}

describe("legacy FX conversion write shutdown", () => {
  test("preserves pre-existing reporting and comparison rows as readable immutable history", () => {
    const db = createDatabaseBeforeDisplayOnlyGuard();
    try {
      expect(db.query(`
        SELECT id, purpose, reference_id
        FROM currency_conversions
        ORDER BY id
      `).all()).toEqual([
        { id: "legacy-comparison-row", purpose: "comparison", reference_id: "legacy-comparison-product" },
        { id: "legacy-reporting-row", purpose: "reporting", reference_id: "legacy-reporting-order" },
      ]);

      expect(() => db.query("UPDATE currency_conversions SET target_amount_minor = 1 WHERE id = ?").run("legacy-reporting-row"))
        .toThrow(/currency conversion records are immutable/);
      expect(() => db.query("DELETE FROM currency_conversions WHERE id = ?").run("legacy-comparison-row"))
        .toThrow(/currency conversion records cannot be deleted/);
      expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get()).toEqual({ count: 2 });
    } finally {
      db.close();
    }
  });

  test("blocks direct SQL inserts for reporting and comparison without creating rows", () => {
    const db = createDatabaseBeforeDisplayOnlyGuard();
    try {
      expect(() => insertConversion(db, "reporting", "blocked-reporting-row"))
        .toThrow(/new reporting\/comparison FX conversions are disabled/);
      expect(() => insertConversion(db, "comparison", "blocked-comparison-row"))
        .toThrow(/new reporting\/comparison FX conversions are disabled/);
      expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get()).toEqual({ count: 2 });
    } finally {
      db.close();
    }
  });

  test("keeps settlement independently fail-closed", () => {
    const db = createDatabaseBeforeDisplayOnlyGuard();
    try {
      expect(() => insertConversion(db, "settlement", "blocked-settlement-row"))
        .toThrow(/settlement currency conversions are blocked until reviewed settlement controls exist/);
      expect(db.query("SELECT COUNT(*) AS count FROM currency_conversions").get()).toEqual({ count: 2 });
    } finally {
      db.close();
    }
  });
});
