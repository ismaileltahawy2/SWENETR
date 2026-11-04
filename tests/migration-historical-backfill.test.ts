import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";

const migrationDirectory = join(import.meta.dir, "../migrations");

function applyMigration(db: Database, name: string) {
  db.exec(readFileSync(join(migrationDirectory, name), "utf8"));
}

function insertUser(db: Database, id: string, role: "customer" | "merchant" | "supplier") {
  db.query(
    "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
  ).run(id, id, `${id}@example.invalid`, "test-hash", "test-salt", role);
}

test("0005 backfills merchants that existed before the Association membership trigger", () => {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  try {
    applyMigration(db, "0001_init.sql");
    applyMigration(db, "0002_commerce_core.sql");
    applyMigration(db, "0003_rate_limits.sql");
    applyMigration(db, "0004_storefront_taxonomy_feedback.sql");

    insertUser(db, "legacy-merchant-a", "merchant");
    insertUser(db, "legacy-merchant-b", "merchant");
    insertUser(db, "legacy-customer", "customer");
    insertUser(db, "legacy-supplier", "supplier");

    expect(
      db.query("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name='merchant_association_memberships'").get(),
    ).toEqual({ count: 0 });

    applyMigration(db, "0005_merchant_association_pool.sql");

    expect(
      db.query(
        "SELECT merchant_id,status,policy_version FROM merchant_association_memberships ORDER BY merchant_id",
      ).all(),
    ).toEqual([
      { merchant_id: "legacy-merchant-a", status: "active", policy_version: "association-v1" },
      { merchant_id: "legacy-merchant-b", status: "active", policy_version: "association-v1" },
    ]);

    insertUser(db, "new-merchant-after-migration", "merchant");
    insertUser(db, "new-customer-after-migration", "customer");

    expect(
      db.query(
        "SELECT merchant_id FROM merchant_association_memberships ORDER BY merchant_id",
      ).all(),
    ).toEqual([
      { merchant_id: "legacy-merchant-a" },
      { merchant_id: "legacy-merchant-b" },
      { merchant_id: "new-merchant-after-migration" },
    ]);
  } finally {
    db.close();
  }
});
