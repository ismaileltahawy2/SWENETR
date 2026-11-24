import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";

const readMigration = (name: string) => readFileSync(join(import.meta.dir, "../migrations", name), "utf8");
const allocatorMigration = readMigration("0227_agent_verifier_credential_version_allocator.sql");
const reservationMigration = readMigration("0228_agent_verifier_credential_version_reservations.sql");
const appendOnlyMigration = readMigration("0229_agent_verifier_credential_version_reservations_append_only.sql");
const allocatorBindingMigration = readMigration("0230_agent_verifier_credential_version_reservations_allocator_binding.sql");
const allocatorInitializationMigration = readMigration("0232_agent_verifier_credential_allocator_initialization_guard.sql");
const allocatorRetentionMigration = readMigration("0233_agent_verifier_credential_allocator_no_delete.sql");
const allocatorSingleStepMigration = readMigration("0234_agent_verifier_credential_allocator_single_step.sql");
const allocatorIdentityImmutableMigration = readMigration("0236_agent_verifier_credential_allocator_identity_immutable.sql");
const reservationNoReplaceMigration = readMigration("0237_agent_verifier_credential_reservations_reject_replace.sql");
const allocatorNoReplaceMigration = readMigration("0239_agent_verifier_allocator_reject_replace.sql");

describe("verifier credential reservation historical upgrade", () => {
  let db: Database | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  test("backfills every existing credential before installing append-only allocator guards", () => {
    db = new Database(":memory:");
    db.exec("PRAGMA foreign_keys=ON;");
    db.exec(`
      CREATE TABLE agent_verifier_registry (
        verifier_id TEXT NOT NULL,
        verifier_version TEXT NOT NULL,
        PRIMARY KEY(verifier_id,verifier_version)
      );
      CREATE TABLE agent_verifier_credentials (
        verifier_id TEXT NOT NULL,
        verifier_version TEXT NOT NULL,
        credential_version INTEGER NOT NULL,
        created_at_epoch_seconds INTEGER NOT NULL,
        PRIMARY KEY(verifier_id,verifier_version,credential_version),
        FOREIGN KEY(verifier_id,verifier_version)
          REFERENCES agent_verifier_registry(verifier_id,verifier_version)
      );
      INSERT INTO agent_verifier_registry VALUES ('verifier:legacy','1.0.0'),('verifier:new','1.0.0');
      INSERT INTO agent_verifier_credentials VALUES
        ('verifier:legacy','1.0.0',1,100),
        ('verifier:legacy','1.0.0',3,300);
    `);

    db.exec(allocatorMigration);
    db.exec(reservationMigration);

    expect(db.query(`
      SELECT last_version FROM agent_verifier_credential_version_allocators
      WHERE verifier_id='verifier:legacy' AND verifier_version='1.0.0'
    `).get()).toEqual({ last_version: 3 });
    expect(db.query(`
      SELECT credential_version,allocated_at_epoch_seconds
      FROM agent_verifier_credential_version_reservations
      WHERE verifier_id='verifier:legacy' AND verifier_version='1.0.0'
      ORDER BY credential_version
    `).all()).toEqual([
      { credential_version: 1, allocated_at_epoch_seconds: 100 },
      { credential_version: 3, allocated_at_epoch_seconds: 300 },
    ]);

    // The later reservation guard must not invalidate historical lower-version backfill.
    db.exec(appendOnlyMigration);
    db.exec(allocatorBindingMigration);
    db.exec(allocatorInitializationMigration);
    db.exec(allocatorRetentionMigration);
    db.exec(allocatorSingleStepMigration);
    db.exec(allocatorIdentityImmutableMigration);
    expect(() => db?.query(`
      UPDATE agent_verifier_credential_version_allocators
      SET verifier_version='2.0.0'
      WHERE verifier_id='verifier:legacy' AND verifier_version='1.0.0'
    `).run()).toThrow(/identity is immutable/);
    expect(() => db?.query(`
      UPDATE agent_verifier_credential_version_allocators
      SET verifier_id='verifier:renamed'
      WHERE verifier_id='verifier:legacy' AND verifier_version='1.0.0'
    `).run()).toThrow(/identity is immutable/);
    db.exec(reservationNoReplaceMigration);
    db.exec(allocatorNoReplaceMigration);
    expect(db.query(`
      SELECT credential_version FROM agent_verifier_credential_version_reservations
      WHERE verifier_id='verifier:legacy' AND verifier_version='1.0.0'
      ORDER BY credential_version
    `).all()).toEqual([{ credential_version: 1 }, { credential_version: 3 }]);
    expect(() => db?.query(`
      INSERT OR REPLACE INTO agent_verifier_credential_version_allocators
        (verifier_id,verifier_version,last_version)
      VALUES ('verifier:legacy','1.0.0',1)
    `).run()).toThrow(/allocators are retained/);
    expect(() => db?.query(`
      INSERT OR REPLACE INTO agent_verifier_credential_version_reservations
        (verifier_id,verifier_version,credential_version,allocated_at_epoch_seconds)
      VALUES ('verifier:legacy','1.0.0',3,999)
    `).run()).toThrow(/immutable/);

    expect(() => db?.query(`
      DELETE FROM agent_verifier_credential_version_allocators
      WHERE verifier_id='verifier:legacy' AND verifier_version='1.0.0'
    `).run()).toThrow(/are retained/);
    expect(db.query(`
      SELECT last_version FROM agent_verifier_credential_version_allocators
      WHERE verifier_id='verifier:legacy' AND verifier_version='1.0.0'
    `).get()).toEqual({ last_version: 3 });

    expect(() => db?.query(`
      INSERT INTO agent_verifier_credential_version_allocators
        (verifier_id,verifier_version,last_version)
      VALUES ('verifier:new','1.0.0',99)
    `).run()).toThrow(/continue the credential history/);
    db.query(`
      INSERT INTO agent_verifier_credential_version_allocators
        (verifier_id,verifier_version,last_version)
      VALUES ('verifier:new','1.0.0',1)
    `).run();
    expect(db.query(`
      SELECT credential_version FROM agent_verifier_credential_version_reservations
      WHERE verifier_id='verifier:new' AND verifier_version='1.0.0'
    `).all()).toEqual([{ credential_version: 1 }]);

    // New allocations still create a reservation at the allocator's current version.
    db.query(`
      UPDATE agent_verifier_credential_version_allocators
      SET last_version=4
      WHERE verifier_id='verifier:legacy' AND verifier_version='1.0.0'
    `).run();
    expect(db.query(`
      SELECT credential_version FROM agent_verifier_credential_version_reservations
      WHERE verifier_id='verifier:legacy' AND verifier_version='1.0.0'
      ORDER BY credential_version
    `).all()).toEqual([
      { credential_version: 1 },
      { credential_version: 3 },
      { credential_version: 4 },
    ]);
  });
});
