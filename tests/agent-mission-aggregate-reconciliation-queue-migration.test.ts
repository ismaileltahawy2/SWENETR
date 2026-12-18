import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const migration = readFileSync(
  join(import.meta.dir,"../migrations/0401_agent_mission_aggregate_reconciliation_queue.sql"),
  "utf8",
);
const leaseRecovery = readFileSync(
  join(import.meta.dir,"../src/lib/agents/recover-expired-agent-task.server.ts"),
  "utf8",
);
const dispatchRecovery = readFileSync(
  join(import.meta.dir,"../src/lib/agents/recover-expired-agent-dispatch.server.ts"),
  "utf8",
);
const completion = readFileSync(
  join(import.meta.dir,"../src/lib/agents/complete-agent-task.server.ts"),
  "utf8",
);
const failure = readFileSync(
  join(import.meta.dir,"../src/lib/agents/fail-agent-task.server.ts"),
  "utf8",
);
const dispatch = readFileSync(
  join(import.meta.dir,"../src/lib/agents/dispatch-agent-task.server.ts"),
  "utf8",
);
const review = readFileSync(
  join(import.meta.dir,"../src/lib/agents/resolve-agent-task-review.server.ts"),
  "utf8",
);
const snapshotReview = readFileSync(
  join(import.meta.dir,"../src/lib/agents/resolve-agent-task-review-from-snapshot.server.ts"),
  "utf8",
);
const reconciler = readFileSync(
  join(import.meta.dir,"../src/lib/agents/reconcile-pending-agent-mission-aggregates.server.ts"),
  "utf8",
);
const scheduler = readFileSync(
  join(import.meta.dir,"../src/lib/agents/run-scheduled-mission-recovery.server.ts"),
  "utf8",
);

function database() {
  const db = new Database(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE agent_missions (
      mission_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL
    );
    INSERT INTO agent_missions VALUES ('mission-1','tenant-1'),('mission-2','tenant-2');
  `);
  db.exec(migration);
  return db;
}

describe("durable mission aggregate reconciliation queue migration 0401", () => {
  test("creates a tenant-bound durable queue with bounded retry metadata", () => {
    const db = database();
    try {
      db.query(`
        INSERT INTO agent_mission_aggregate_reconciliation_queue
        (mission_id,tenant_id,reason_code,requested_at_epoch_seconds)
        VALUES ('mission-1','tenant-1','expired_lease_recovery',10)
      `).run();
      expect(db.query(`
        SELECT mission_id,tenant_id,reason_code,requested_at_epoch_seconds,attempts
        FROM agent_mission_aggregate_reconciliation_queue
      `).get()).toEqual({
        mission_id:"mission-1",tenant_id:"tenant-1",
        reason_code:"expired_lease_recovery",requested_at_epoch_seconds:10,attempts:0,
      });
      expect(() => db.query(`
        INSERT INTO agent_mission_aggregate_reconciliation_queue
        (mission_id,tenant_id,reason_code,requested_at_epoch_seconds)
        VALUES ('mission-1','tenant-2','wrong_owner',11)
      `).run()).toThrow(/tenant does not own mission/);
      expect(() => db.query(`
        UPDATE agent_mission_aggregate_reconciliation_queue
        SET tenant_id='tenant-2' WHERE mission_id='mission-1'
      `).run()).toThrow(/tenant does not own mission/);
      expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    } finally {
      db.close();
    }
  });

  test("preserves the earliest request time while allowing retry metadata updates", () => {
    const db = database();
    try {
      db.query(`
        INSERT INTO agent_mission_aggregate_reconciliation_queue
        (mission_id,tenant_id,reason_code,requested_at_epoch_seconds)
        VALUES ('mission-1','tenant-1','first_reason',30)
      `).run();
      db.query(`
        INSERT INTO agent_mission_aggregate_reconciliation_queue
        (mission_id,tenant_id,reason_code,requested_at_epoch_seconds)
        VALUES ('mission-1','tenant-1','later_reason',40)
        ON CONFLICT(mission_id) DO UPDATE SET
          request_revision=agent_mission_aggregate_reconciliation_queue.request_revision+1,
          reason_code=excluded.reason_code,
          requested_at_epoch_seconds=MIN(
            agent_mission_aggregate_reconciliation_queue.requested_at_epoch_seconds,
            excluded.requested_at_epoch_seconds
          )
      `).run();
      expect(db.query(`
        SELECT reason_code,requested_at_epoch_seconds,request_revision
        FROM agent_mission_aggregate_reconciliation_queue WHERE mission_id='mission-1'
      `).get()).toEqual({reason_code:"later_reason",requested_at_epoch_seconds:30,request_revision:2});
      db.query(`
        UPDATE agent_mission_aggregate_reconciliation_queue
        SET attempts=attempts+1,last_attempt_at_epoch_seconds=50,
            last_error_code='aggregate_reconciliation_unconfirmed'
        WHERE mission_id='mission-1' AND tenant_id='tenant-1'
      `).run();
      expect(db.query(`
        SELECT attempts,last_attempt_at_epoch_seconds,last_error_code
        FROM agent_mission_aggregate_reconciliation_queue WHERE mission_id='mission-1'
      `).get()).toEqual({
        attempts:1,last_attempt_at_epoch_seconds:50,
        last_error_code:"aggregate_reconciliation_unconfirmed",
      });
    } finally {
      db.close();
    }
  });

  test("recovery transitions enqueue reconciliation in the same D1 batch", () => {
    for (const source of [leaseRecovery,dispatchRecovery]) {
      expect(source).toContain("INSERT INTO agent_mission_aggregate_reconciliation_queue");
      expect(source).toContain("SELECT ?,?,?,? WHERE changes()=1");
      expect(source).toContain("batch.length!==4");
    }
  });

  test("successful and failed task terminal batches durably enqueue aggregate reconciliation", () => {
    expect(completion).toContain("INSERT INTO agent_mission_aggregate_reconciliation_queue");
    expect(completion).toContain("SELECT mission_id,tenant_id,'task_completion'");
    expect(completion).toContain("batch.length !== 5");
    expect(failure).toContain("INSERT INTO agent_mission_aggregate_reconciliation_queue");
    expect(failure).toContain("SELECT mission_id,tenant_id,'task_failure'");
    expect(failure).toContain("batch.length !== 4");
  });

  test("dispatch and both task-review resolution paths enqueue durable aggregate work", () => {
    expect(dispatch).toContain("SELECT mission_id,tenant_id,'task_dispatch'");
    expect(dispatch).toContain("batch.length !== 6");
    expect(review).toContain("SELECT mission_id,tenant_id,'task_review_resolution'");
    expect(review).toContain("batch.length!==4");
    expect(snapshotReview).toContain("SELECT mission_id,tenant_id,'task_review_resolution'");
    expect(snapshotReview).toContain("batch.length !== 6");
  });

  test("scheduled recovery drains only confirmed reconciliations and retains failures", () => {
    expect(reconciler).toContain("result.status === \"updated\" || result.status === \"unchanged\"");
    expect(reconciler).toContain("DELETE FROM agent_mission_aggregate_reconciliation_queue");
    expect(reconciler).toContain("AND request_revision=?");
    expect(reconciler).toContain("SELECT request_revision FROM agent_mission_aggregate_reconciliation_queue");
    expect(leaseRecovery).toContain("request_revision=agent_mission_aggregate_reconciliation_queue.request_revision+1");
    expect(dispatchRecovery).toContain("request_revision=agent_mission_aggregate_reconciliation_queue.request_revision+1");
    for (const source of [leaseRecovery,dispatchRecovery,completion,failure,dispatch,review,snapshotReview]) {
      expect(source).toContain("last_attempt_at_epoch_seconds=NULL");
      expect(source).toContain("last_error_code=NULL");
    }
    expect(reconciler).toContain("attempts=MIN(attempts+1,2147483647)");
    expect(reconciler).toContain("ORDER BY COALESCE(last_attempt_at_epoch_seconds,requested_at_epoch_seconds)");
    expect(reconciler).toContain("last_error_code='aggregate_reconciliation_unconfirmed'");
    expect(scheduler).toContain("reconcilePendingAgentMissionAggregates(db");
    expect(scheduler).toContain("aggregateQueuePending");
  });
});
