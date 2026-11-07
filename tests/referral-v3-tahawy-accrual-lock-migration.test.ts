import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migrationPath = new URL("../migrations/0170_v3_locks_tahawy_component_accrual_status.sql", import.meta.url).pathname;

function database() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE commission_referral_v3_policy_enrollments (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL UNIQUE
    );
    CREATE TABLE commission_component_accruals (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, status TEXT NOT NULL
    );
  `);
  db.exec(readFileSync(migrationPath, "utf8"));
  db.query("INSERT INTO commission_component_accruals VALUES ('accrual-a','allocation-a','held')").run();
  return db;
}

test("V3 enrollment blocks legacy TAHAWY accrual reversal or payout status transitions", () => {
  const db = database();
  try {
    db.query("INSERT INTO commission_referral_v3_policy_enrollments VALUES ('enrollment-a','allocation-a')").run();
    for (const status of ["eligible", "payable", "paid", "reversed"]) {
      expect(() => db.query("UPDATE commission_component_accruals SET status=? WHERE id='accrual-a'").run(status))
        .toThrow(/V3 enrolled TAHAWY component accrual status remains held/);
    }
    expect(db.query("SELECT status FROM commission_component_accruals WHERE id='accrual-a'").get())
      .toEqual({ status: "held" });
  } finally {
    db.close();
  }
});

test("pre-enrollment TAHAWY accruals retain their existing status transition behavior", () => {
  const db = database();
  try {
    db.query("UPDATE commission_component_accruals SET status='reversed' WHERE id='accrual-a'").run();
    expect(db.query("SELECT status FROM commission_component_accruals WHERE id='accrual-a'").get())
      .toEqual({ status: "reversed" });
  } finally {
    db.close();
  }
});
