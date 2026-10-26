import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function createMigratedDatabase() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationDir = new URL("../migrations/", import.meta.url).pathname;
  const files = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .sort();

  for (const file of files) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) db.exec(migration);
  }

  return db;
}

test("new referral codes do not collide when user IDs share the same prefix", () => {
  const db = createMigratedDatabase();
  try {
    const insertUser = db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    );

    insertUser.run(
      "merchant-referral-fixture-alpha",
      "Referral Fixture Alpha",
      "referral-alpha@example.invalid",
      "test-hash",
      "test-salt",
      "merchant",
    );
    insertUser.run(
      "merchant-referral-fixture-beta",
      "Referral Fixture Beta",
      "referral-beta@example.invalid",
      "test-hash",
      "test-salt",
      "merchant",
    );

    const codes = db.query(
      "SELECT referral_code FROM user_referral_codes WHERE user_id IN (?, ?) ORDER BY user_id",
    ).all(
      "merchant-referral-fixture-alpha",
      "merchant-referral-fixture-beta",
    ) as Array<{ referral_code: string }>;

    expect(codes).toHaveLength(2);
    expect(codes[0].referral_code).toMatch(/^SW[0-9A-F]{32}$/);
    expect(codes[1].referral_code).toMatch(/^SW[0-9A-F]{32}$/);
    expect(codes[0].referral_code).not.toBe(codes[1].referral_code);
    expect(db.query(
      "SELECT COUNT(DISTINCT referral_code) AS count FROM user_referral_codes WHERE user_id IN (?, ?)",
    ).get(
      "merchant-referral-fixture-alpha",
      "merchant-referral-fixture-beta",
    )).toEqual({ count: 2 });
  } finally {
    db.close();
  }
});
