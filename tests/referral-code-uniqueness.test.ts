import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { applyTestMigration } from "./helpers/apply-test-migration";

function createMigratedDatabase(minPrefix = 0, maxPrefix = Number.POSITIVE_INFINITY) {
  const db = new Database(":memory:");
  const migrationDir = join(import.meta.dir, "../migrations");
  const files = readdirSync(migrationDir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .filter((name) => {
      const prefix = Number(name.match(/^(\d+)_/)?.[1] ?? 0);
      return prefix >= minPrefix && prefix <= maxPrefix;
    })
    .sort();

  for (const file of files) {
    const migration = readFileSync(join(migrationDir, file), "utf8");
    if (migration.replace(/--.*$/gm, "").trim().length > 0) applyTestMigration(db, file, migration);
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


test("migration repairs legacy users skipped by prefix-colliding referral codes", () => {
  const db = new Database(":memory:");
  try {
    const migrationDir = join(import.meta.dir, "../migrations");
    const files = readdirSync(migrationDir)
      .filter((name) => /^\d+_.*\.sql$/.test(name))
      .sort();

    for (const file of files.filter((name) => Number(name.slice(0, 4)) < 66)) {
      const sql = readFileSync(join(migrationDir, file), "utf8");
      if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
    }

    const insertUser = db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    );
    insertUser.run("merchant-referral-fixture-alpha", "Legacy Alpha", "legacy-alpha@example.invalid", "hash", "salt", "merchant");
    insertUser.run("merchant-referral-fixture-beta", "Legacy Beta", "legacy-beta@example.invalid", "hash", "salt", "merchant");

    for (const file of files.filter((name) => {
      const prefix = Number(name.match(/^(\d+)_/)?.[1] ?? 0);
      return prefix >= 66 && prefix < 105;
    })) {
      const sql = readFileSync(join(migrationDir, file), "utf8");
      if (sql.replace(/--.*$/gm, "").trim()) applyTestMigration(db, file, sql);
    }

    expect(db.query(
      "SELECT COUNT(*) AS count FROM user_referral_codes WHERE user_id IN (?, ?)",
    ).get("merchant-referral-fixture-alpha", "merchant-referral-fixture-beta")).toEqual({ count: 1 });

    db.exec(readFileSync(join(migrationDir, "0105_referral_code_collision_resistance.sql"), "utf8"));

    const codes = db.query(
      "SELECT user_id,referral_code FROM user_referral_codes WHERE user_id IN (?, ?) ORDER BY user_id",
    ).all("merchant-referral-fixture-alpha", "merchant-referral-fixture-beta") as Array<{user_id:string;referral_code:string}>;

    expect(codes).toHaveLength(2);
    expect(new Set(codes.map((entry) => entry.referral_code)).size).toBe(2);
    // Existing legacy codes are intentionally preserved even if they predate the new format.
    // Only the code created for the previously missing user must use the collision-resistant format.
    expect(codes.find((entry) => entry.user_id === "merchant-referral-fixture-beta")?.referral_code)
      .toMatch(/^SW[0-9A-F]{32}$/);
  } finally {
    db.close();
  }
});

test("migration preserves existing referral codes while backfilling only missing users", () => {
  const db = createMigratedDatabase(0, 104);
  try {
    const insertUser = db.query(
      "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)",
    );
    insertUser.run("legacy-referral-existing", "Existing Legacy", "existing-legacy@example.invalid", "hash", "salt", "merchant");
    insertUser.run("legacy-referral-missing", "Missing Legacy", "missing-legacy@example.invalid", "hash", "salt", "merchant");

    // Simulate a legacy database state that predates these ledger immutability guards.
    db.exec("DROP TRIGGER trg_user_referral_code_owner_immutable");
    db.exec("DROP TRIGGER trg_user_referral_code_no_delete");
    db.query(
      "UPDATE user_referral_codes SET referral_code=? WHERE user_id=?",
    ).run("SWLEGACYCODE0001", "legacy-referral-existing");
    db.query(
      "DELETE FROM user_referral_codes WHERE user_id=?",
    ).run("legacy-referral-missing");

    db.exec(readFileSync(
      join(import.meta.dir, "../migrations/0105_referral_code_collision_resistance.sql"),
      "utf8",
    ));

    const codes = db.query(
      "SELECT user_id,referral_code FROM user_referral_codes WHERE user_id IN (?,?) ORDER BY user_id",
    ).all("legacy-referral-existing", "legacy-referral-missing") as Array<{
      user_id: string;
      referral_code: string;
    }>;

    expect(codes).toHaveLength(2);
    expect(codes.find((entry) => entry.user_id === "legacy-referral-existing")?.referral_code)
      .toBe("SWLEGACYCODE0001");
    expect(codes.find((entry) => entry.user_id === "legacy-referral-missing")?.referral_code)
      .toMatch(/^SW[0-9A-F]{32}$/);
  } finally {
    db.close();
  }
});

