import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";

const migration = (name: string) => readFileSync(join(import.meta.dir, "../migrations", name), "utf8");

describe("workload credential counter initialization guard", () => {
  let db: Database | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  test("starts new agents at version 1, backfills legacy history, and rejects forged initial counters", () => {
    db = new Database(":memory:");
    db.exec("PRAGMA foreign_keys=ON;");
    db.exec(`
      CREATE TABLE agent_registry (agent_id TEXT PRIMARY KEY);
      CREATE TABLE agent_workload_identities (
        workload_id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        credential_version INTEGER NOT NULL
      );
      INSERT INTO agent_registry VALUES ('agent:new'),('agent:legacy');
      INSERT INTO agent_workload_identities VALUES
        ('workload:legacy-v2','agent:legacy',2),
        ('workload:legacy-v5','agent:legacy',5);
    `);

    db.exec(migration("0223_agent_workload_credential_version_allocator.sql"));
    db.exec(migration("0231_agent_workload_credential_counter_initialization_guard.sql"));
    db.exec(migration("0235_agent_workload_counter_upsert_initialization_compatibility.sql"));
    db.exec(migration("0238_agent_workload_counter_reject_replace.sql"));

    expect(db.query(`
      SELECT next_version FROM agent_workload_credential_version_counters
      WHERE agent_id='agent:legacy'
    `).get()).toEqual({ next_version: 6 });

    expect(() => db?.query(`
      INSERT INTO agent_workload_credential_version_counters
        (agent_id,next_version,updated_at_epoch_seconds)
      VALUES ('agent:new',99,100)
    `).run()).toThrow(/continue the agent credential history/);

    db.query(`
      INSERT INTO agent_workload_credential_version_counters
        (agent_id,next_version,updated_at_epoch_seconds)
      VALUES ('agent:new',2,100)
    `).run();
    expect(db.query(`
      SELECT next_version FROM agent_workload_credential_version_counters
      WHERE agent_id='agent:new'
    `).get()).toEqual({ next_version: 2 });

    expect(db.query(`
      SELECT agent_id,next_version FROM agent_workload_credential_version_counters
      ORDER BY agent_id
    `).all()).toEqual([
      { agent_id: "agent:legacy", next_version: 6 },
      { agent_id: "agent:new", next_version: 2 },
    ]);
    expect(() => db?.query(`
      INSERT OR REPLACE INTO agent_workload_credential_version_counters
        (agent_id,next_version,updated_at_epoch_seconds)
      VALUES ('agent:legacy',2,101)
    `).run()).toThrow(/counters are retained/);
    expect(db.query(`
      SELECT next_version FROM agent_workload_credential_version_counters
      WHERE agent_id='agent:legacy'
    `).get()).toEqual({ next_version: 6 });
  });
});
