import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";
import { join } from "node:path";
import { CUSTOMER_DISPLAY_CURRENCY_CODES } from "../src/lib/commerce/customer-display-currency";

function migratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const migrations = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name)
      && name !== "0158_legacy_currency_conversion_writes_fail_closed.sql")
    .sort();
  for (const file of migrations) {
    const sql = readFileSync(join(migrationDir, file), "utf8");
    if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
  }
  return db;
}

function insertUser(db: Database, id: string, role: "customer" | "merchant", currency: string | null = null) {
  db.query("INSERT INTO users (id,full_name,email,password_hash,password_salt,role,customer_display_currency) VALUES (?,?,?,?,?,?,?)")
    .run(id, id, id + "@example.test", "hash", "salt", role, currency);
}

describe("customer display currency preference migration", () => {
  test("allows an unset customer preference and selected display currencies", () => {
    const db = migratedDatabase();
    try {
      insertUser(db, "customer-unset", "customer");
      for (const code of CUSTOMER_DISPLAY_CURRENCY_CODES) {
        insertUser(db, "customer-" + code.toLowerCase(), "customer", code);
      }
      const rows = db.query("SELECT customer_display_currency FROM users WHERE customer_display_currency IS NOT NULL ORDER BY customer_display_currency").all() as Array<{ customer_display_currency: string }>;
      expect(rows.map((row) => row.customer_display_currency)).toEqual([...CUSTOMER_DISPLAY_CURRENCY_CODES].sort());
      expect(db.query("SELECT customer_display_currency FROM users WHERE id='customer-unset'").get())
        .toEqual({ customer_display_currency: null });
    } finally { db.close(); }
  });

  test("rejects unsupported currencies and preferences on non-customer accounts", () => {
    const db = migratedDatabase();
    try {
      expect(() => insertUser(db, "customer-invalid", "customer", "XXX"))
        .toThrow(/customer display currency must be an allowlisted presentation currency/);
      expect(() => insertUser(db, "merchant-usd", "merchant", "USD"))
        .toThrow(/customer display currency must be an allowlisted presentation currency/);
      insertUser(db, "merchant-unset", "merchant");
      expect(() => db.query("UPDATE users SET customer_display_currency='JPY' WHERE id='merchant-unset'").run())
        .toThrow(/customer display currency must be an allowlisted presentation currency/);
      expect(db.query("SELECT COUNT(*) AS count FROM users").get()).toEqual({ count: 1 });
    } finally { db.close(); }
  });

  test("rejects role changes while a customer display preference remains set", () => {
    const db = migratedDatabase();
    try {
      insertUser(db, "customer-role-change", "customer", "EUR");
      expect(() => db.query("UPDATE users SET role='merchant' WHERE id='customer-role-change'").run())
        .toThrow(/customer display currency must be an allowlisted presentation currency/);
      expect(db.query("SELECT role,customer_display_currency FROM users WHERE id='customer-role-change'").get())
        .toEqual({ role: "customer", customer_display_currency: "EUR" });
    } finally { db.close(); }
  });
});
