import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { applyTestMigration } from "./helpers/apply-test-migration";

test("SQLite REPLACE cannot reset an existing user account identity", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,full_name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,password_salt TEXT NOT NULL,role TEXT NOT NULL
      );
    `);
    const migration = readFileSync(
      new URL("../migrations/0384_block_replace_on_user_account_identity.sql",import.meta.url),
      "utf8",
    );
    applyTestMigration(db,"0384_block_replace_on_user_account_identity.sql",migration);

    db.query("INSERT INTO users VALUES ('user-a','Original','user@example.invalid','hash-a','salt-a','merchant')").run();
    expect(() => db.query(
      "INSERT OR REPLACE INTO users VALUES ('user-a','Reset','other@example.invalid','hash-b','salt-b','admin')",
    ).run()).toThrow(/account identity cannot be replaced/);
    expect(() => db.query(
      "INSERT OR REPLACE INTO users VALUES ('user-b','Reset','user@example.invalid','hash-b','salt-b','admin')",
    ).run()).toThrow(/account identity cannot be replaced/);
    expect(() => db.query(
      "INSERT OR REPLACE INTO users VALUES ('user-c','Reset','USER@example.invalid','hash-c','salt-c','admin')",
    ).run()).toThrow(/account identity cannot be replaced/);

    db.query("UPDATE users SET full_name='Updated',role='supplier' WHERE id='user-a'").run();
    expect(db.query("SELECT id,full_name,email,password_hash,role FROM users").get())
      .toEqual({
        id:"user-a",
        full_name:"Updated",
        email:"user@example.invalid",
        password_hash:"hash-a",
        role:"supplier",
      });
  } finally {
    db.close();
  }
});
