import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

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
    if (sql.replace(/--.*$/gm, "").trim()) db.exec(sql);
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
      insertUser(db, "customer-usd", "customer", "USD");
      insertUser(db, "customer-egp", "customer", "EGP");
      expect(db.query("SELECT id,customer_display_currency FROM users ORDER BY id").all()).toEqual([
        { id: "customer-egp", customer_display_currency: "EGP" },
        { id: "customer-unset", customer_display_currency: null },
        { id: "customer-usd", customer_display_currency: "USD" },
      ]);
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
