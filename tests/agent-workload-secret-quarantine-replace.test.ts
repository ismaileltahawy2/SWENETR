import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "bun:test";

const readMigration = (name: string) =>
  readFileSync(join(import.meta.dir, "../migrations", name), "utf8");

describe("workload secret quarantine replacement guard", () => {
  let db: Database | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  test("rejects INSERT OR REPLACE without changing retry or recovery history", () => {
    db = new Database(":memory:");
    db.exec("PRAGMA foreign_keys=ON;");
    db.exec(readMigration("0240_agent_workload_secret_quarantine.sql"));
    db.exec(readMigration("0241_agent_workload_secret_quarantine_reject_replace.sql"));

    db.query(`
      INSERT INTO agent_workload_secret_quarantine (
        credential_reference,workload_id,agent_id,credential_version,reason_code,
        status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,
        recovered_at_epoch_seconds,last_error_code
      ) VALUES (?,?,?,?,?,'pending',2,100,120,NULL,'secret_store_unavailable')
    `).run("cred:fixture","workload:fixture","agent:fixture",1,"provision_cleanup_failed");

    expect(() => db?.query(`
      INSERT OR REPLACE INTO agent_workload_secret_quarantine (
        credential_reference,workload_id,agent_id,credential_version,reason_code,
        status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,
        recovered_at_epoch_seconds,last_error_code
      ) VALUES (?,?,?,?,?,'pending',1,100,100,NULL,'replacement_attempt')
    `).run("cred:fixture","workload:forged","agent:fixture",1,"provision_cleanup_failed"))
      .toThrow(/cannot be replaced/);

    expect(db.query(`
      SELECT workload_id,status,cleanup_attempts,last_failure_epoch_seconds,last_error_code
      FROM agent_workload_secret_quarantine WHERE credential_reference='cred:fixture'
    `).get()).toEqual({
      workload_id:"workload:fixture",
      status:"pending",
      cleanup_attempts:2,
      last_failure_epoch_seconds:120,
      last_error_code:"secret_store_unavailable",
    });

    db.query(`
      UPDATE agent_workload_secret_quarantine
      SET cleanup_attempts=cleanup_attempts+1,last_failure_epoch_seconds=130,
          last_error_code='retry_still_unavailable'
      WHERE credential_reference='cred:fixture'
    `).run();
    expect(db.query("SELECT cleanup_attempts,last_failure_epoch_seconds FROM agent_workload_secret_quarantine WHERE credential_reference='cred:fixture'").get())
      .toEqual({cleanup_attempts:3,last_failure_epoch_seconds:130});
  });
});
