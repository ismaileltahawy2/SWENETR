import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const bridge = readFileSync(join(import.meta.dir, "../migrations/0215_agent_mission_cancellation_finalization.sql"), "utf8");
const migration = readFileSync(join(import.meta.dir, "../migrations/0333_agent_cancellation_finalization_d1_safe_guards.sql"), "utf8");
const boundedTriggers = [
  "trg_agent_cancellation_finalization_created_at_guard",
  "trg_agent_cancellation_finalization_case_guard",
  "trg_agent_cancellation_finalization_snapshot_guard",
  "trg_agent_cancellation_finalization_source_revision_guard",
  "trg_agent_cancellation_finalization_authority_guard",
  "trg_agent_cancellation_finalization_task_presence_guard",
  "trg_agent_cancellation_finalization_task_tenant_guard",
  "trg_agent_cancellation_finalization_task_status_guard",
  "trg_agent_cancellation_finalization_active_lease_guard",
  "trg_agent_cancellation_finalization_uncertain_attempt_guard",
  "trg_agent_cancellation_finalization_uncertain_effect_guard",
  "trg_agent_cancellation_finalization_committed_effect_evidence_guard",
  "trg_agent_cancellation_finalization_attempt_state_guard",
  "trg_agent_cancellation_finalization_verification_integrity_guard",
] as const;

const now = () => Math.floor(Date.now() / 1000);
const snapshotSha = "a".repeat(64), finalizationSha = "b".repeat(64);
const requestSha = "c".repeat(64), planSha = "d".repeat(64);
const effectSha = "e".repeat(64), payloadSha = "f".repeat(64), outcomeSha = "1".repeat(64);

function createDatabase(applySafeGuards = true) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE agent_mission_cancellation_finalizations (
      finalization_id TEXT PRIMARY KEY, case_id TEXT, snapshot_id TEXT, fence_id TEXT,
      decision_id TEXT, request_id TEXT, mission_id TEXT, tenant_id TEXT,
      mission_from_status TEXT, evidence_version INTEGER, source_revision INTEGER,
      snapshot_sha256 TEXT, finalization_sha256 TEXT, idempotency_key TEXT,
      created_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_mission_cancellation_quiescence_cases (
      case_id TEXT PRIMARY KEY, fence_id TEXT, decision_id TEXT, request_id TEXT,
      mission_id TEXT, tenant_id TEXT, status TEXT, current_evidence_version INTEGER,
      current_evidence_sha256 TEXT, current_source_revision INTEGER,
      updated_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_mission_cancellation_quiescence_snapshots (
      snapshot_id TEXT PRIMARY KEY, case_id TEXT, fence_id TEXT, decision_id TEXT,
      mission_id TEXT, tenant_id TEXT, evidence_version INTEGER, source_revision INTEGER,
      classification TEXT, snapshot_sha256 TEXT, snapshot_json TEXT
    );
    CREATE TABLE agent_mission_cancellation_source_revisions (mission_id TEXT PRIMARY KEY, tenant_id TEXT, source_revision INTEGER);
    CREATE TABLE agent_mission_cancellation_request_source_revisions (mission_id TEXT PRIMARY KEY, tenant_id TEXT, source_revision INTEGER);
    CREATE TABLE agent_mission_cancellation_execution_fences (
      fence_id TEXT PRIMARY KEY, decision_id TEXT, request_id TEXT, mission_id TEXT,
      tenant_id TEXT, request_sha256 TEXT, plan_sha256 TEXT
    );
    CREATE TABLE agent_mission_cancellation_decisions (decision_id TEXT PRIMARY KEY, request_id TEXT, decision TEXT, request_sha256 TEXT, plan_sha256 TEXT);
    CREATE TABLE agent_mission_cancellation_requests (request_id TEXT PRIMARY KEY, tenant_id TEXT, plan_sha256 TEXT);
    CREATE TABLE agent_missions (
      mission_id TEXT PRIMARY KEY, tenant_id TEXT, plan_sha256 TEXT, status TEXT,
      updated_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_tasks (
      task_id TEXT PRIMARY KEY, mission_id TEXT, tenant_id TEXT, status TEXT,
      updated_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_task_events (
      event_id TEXT PRIMARY KEY, task_id TEXT, from_status TEXT, to_status TEXT,
      reason_code TEXT, actor_principal_type TEXT, actor_principal_id TEXT,
      evidence_sha256 TEXT, details_json TEXT, idempotency_key TEXT,
      created_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_mission_events (
      event_id TEXT PRIMARY KEY, mission_id TEXT, from_status TEXT, to_status TEXT,
      reason_code TEXT, actor_principal_type TEXT, actor_principal_id TEXT,
      task_snapshot_sha256 TEXT, details_json TEXT, idempotency_key TEXT,
      created_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_task_leases (lease_id TEXT PRIMARY KEY, task_id TEXT, released_at_epoch_seconds INTEGER);
    CREATE TABLE agent_effect_intents (
      effect_id TEXT PRIMARY KEY, task_id TEXT, status TEXT, effect_sha256 TEXT,
      payload_sha256 TEXT, committed_external_reference TEXT, outcome_sha256 TEXT
    );
    CREATE TABLE agent_effect_execution_attempts (
      attempt_id TEXT PRIMARY KEY, effect_id TEXT, status TEXT, effect_sha256 TEXT,
      payload_sha256 TEXT, committed_external_reference TEXT, outcome_sha256 TEXT
    );
    CREATE TABLE agent_effect_verification_evidence (
      verification_id TEXT PRIMARY KEY, attempt_id TEXT, effect_id TEXT, verdict TEXT,
      effect_sha256 TEXT, payload_sha256 TEXT, external_reference TEXT
    );
  `);
  const caseFinalizedStart = bridge.indexOf("CREATE TRIGGER trg_agent_cancellation_case_finalized_guard");
  const holdStart = bridge.indexOf("CREATE TRIGGER trg_agent_cancellation_finalization_insert_guard", caseFinalizedStart);
  const applyStart = bridge.indexOf("CREATE TRIGGER trg_agent_cancellation_finalization_apply", holdStart);
  const immutableStart = bridge.indexOf("CREATE TRIGGER trg_agent_cancellation_finalizations_no_update", applyStart);
  if ([caseFinalizedStart, holdStart, applyStart, immutableStart].some(index => index < 0)) {
    throw new Error("Could not isolate the production 0215 cancellation trigger definitions");
  }
  db.exec(bridge.slice(caseFinalizedStart, holdStart));
  db.exec(bridge.slice(holdStart, applyStart));
  db.exec(bridge.slice(applyStart));
  if (applySafeGuards) db.exec(migration);
  const json = JSON.stringify({
    schemaVersion: "mission-cancellation-quiescence.v1", sourceRevision: 9,
    mission: { mission_id: "mission-1" }, decision: { decision_id: "decision-1" },
    fence: { fence_id: "fence-1" },
  });
  db.query("INSERT INTO agent_missions (mission_id,tenant_id,plan_sha256,status) VALUES ('mission-1','tenant-1',?,'running')").run(planSha);
  db.query("INSERT INTO agent_mission_cancellation_execution_fences VALUES ('fence-1','decision-1','request-1','mission-1','tenant-1',?,?)").run(requestSha,planSha);
  db.query("INSERT INTO agent_mission_cancellation_decisions VALUES ('decision-1','request-1','approved',?,?)").run(requestSha,planSha);
  db.query("INSERT INTO agent_mission_cancellation_requests VALUES ('request-1','tenant-1',?)").run(planSha);
  db.query("INSERT INTO agent_mission_cancellation_source_revisions VALUES ('mission-1','tenant-1',9)").run();
  // Request creation and post-fence quiescence intentionally use separate counters.
  db.query("INSERT INTO agent_mission_cancellation_request_source_revisions VALUES ('mission-1','tenant-1',23)").run();
  db.query("INSERT INTO agent_mission_cancellation_quiescence_cases (case_id,fence_id,decision_id,request_id,mission_id,tenant_id,status,current_evidence_version,current_evidence_sha256,current_source_revision) VALUES ('case-1','fence-1','decision-1','request-1','mission-1','tenant-1','ready_for_finalization',2,?,9)").run(snapshotSha);
  db.query("INSERT INTO agent_mission_cancellation_quiescence_snapshots VALUES ('snapshot-1','case-1','fence-1','decision-1','mission-1','tenant-1',2,9,'quiescent',?,?)").run(snapshotSha,json);
  db.query("INSERT INTO agent_tasks (task_id,mission_id,tenant_id,status) VALUES ('task-1','mission-1','tenant-1','dispatched')").run();
  return db;
}

function insertFinalization(db: Database, createdAt = now()) {
  return db.query(`
    INSERT INTO agent_mission_cancellation_finalizations (
      finalization_id,case_id,snapshot_id,fence_id,decision_id,request_id,mission_id,tenant_id,
      mission_from_status,evidence_version,source_revision,snapshot_sha256,finalization_sha256,
      idempotency_key,created_at_epoch_seconds
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run("final-1","case-1","snapshot-1","fence-1","decision-1","request-1","mission-1","tenant-1",
    "running",2,9,snapshotSha,finalizationSha,"cancel-finalization:mission-1",createdAt);
}

function rejects(change: (db: Database) => void) {
  const db = createDatabase();
  try { change(db); expect(() => insertFinalization(db)).toThrow(); }
  finally { db.close(); }
}

describe("D1-bounded mission cancellation finalization guards", () => {
  test("0215 uses a fail-closed bridge until all bounded replacement guards exist", () => {
    const start = bridge.indexOf("CREATE TRIGGER trg_agent_cancellation_finalization_insert_guard");
    const end = bridge.indexOf("CREATE TRIGGER trg_agent_cancellation_finalization_apply", start);
    expect(start).toBeGreaterThanOrEqual(0);
    const hold = bridge.slice(start,end);
    expect(hold).toContain("held until D1-bounded quiescence and authority proofs");
    expect(hold).not.toContain("NOT EXISTS");
    expect(hold).not.toContain("agent_effect_execution_attempts");
  });

  test("0333 installs every bounded guard before releasing the hold and admits exact quiescence", () => {
    const created = [...migration.matchAll(/CREATE TRIGGER IF NOT EXISTS ([A-Za-z0-9_]+)/g)].map(x=>x[1]);
    expect(created).toEqual(boundedTriggers);
    const release = migration.indexOf("DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_insert_guard");
    for (const trigger of boundedTriggers) expect(migration.indexOf(`CREATE TRIGGER IF NOT EXISTS ${trigger}`)).toBeLessThan(release);
    const db=createDatabase(false);
    try {
      expect(() => insertFinalization(db)).toThrow(/mission cancellation finalization is held until D1-bounded quiescence and authority proofs are installed/);
      db.exec(migration);
      const sourceGuard = db.query("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name='trg_agent_cancellation_finalization_source_revision_guard'").get() as {sql:string};
      expect(sourceGuard.sql).toContain("agent_mission_cancellation_source_revisions");
      expect(sourceGuard.sql).not.toContain("agent_mission_cancellation_request_source_revisions");
      expect(() => insertFinalization(db)).not.toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM agent_mission_cancellation_finalizations").get()).toEqual({count:1});
      expect(db.query("SELECT status FROM agent_mission_cancellation_quiescence_cases WHERE case_id='case-1'").get()).toEqual({status:"finalized"});
      expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task-1'").get()).toEqual({status:"cancelled"});
      expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission-1'").get()).toEqual({status:"cancelled"});
      expect(db.query("SELECT COUNT(*) AS count FROM agent_task_events").get()).toEqual({count:1});
      expect(db.query("SELECT COUNT(*) AS count FROM agent_mission_events").get()).toEqual({count:1});
    } finally { db.close(); }
  });

  test("finalization binds the post-fence quiescence counter, not the separate request-creation counter", () => {
    const db = createDatabase();
    try {
      db.query("UPDATE agent_mission_cancellation_request_source_revisions SET source_revision=24 WHERE mission_id='mission-1'").run();
      expect(() => insertFinalization(db)).not.toThrow();
    } finally { db.close(); }
  });

  test("rolls back the complete finalization when an AFTER INSERT audit write fails", () => {
    const db=createDatabase();
    try {
      db.query(`
        INSERT INTO agent_task_events (
          event_id,task_id,from_status,to_status,reason_code,actor_principal_type,
          actor_principal_id,evidence_sha256,details_json,idempotency_key,created_at_epoch_seconds
        ) VALUES (
          'cancel-finalize-task:final-1:task-1','task-1','dispatched','cancelled',
          'existing-event','system','test',?,'{}','existing-idempotency',?
        )
      `).run(snapshotSha,now());
      expect(() => insertFinalization(db)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM agent_mission_cancellation_finalizations").get())
        .toEqual({count:0});
      expect(db.query("SELECT status FROM agent_mission_cancellation_quiescence_cases WHERE case_id='case-1'").get())
        .toEqual({status:"ready_for_finalization"});
      expect(db.query("SELECT status FROM agent_tasks WHERE task_id='task-1'").get())
        .toEqual({status:"dispatched"});
      expect(db.query("SELECT status FROM agent_missions WHERE mission_id='mission-1'").get())
        .toEqual({status:"running"});
      expect(db.query("SELECT COUNT(*) AS count FROM agent_mission_events").get())
        .toEqual({count:0});
    } finally { db.close(); }
  });

  test("rejects missing tasks, cross-tenant tasks, and tasks outside quiescent/safely-cancellable states", () => {
    rejects(db=>db.query("DELETE FROM agent_tasks").run());
    rejects(db=>db.query("UPDATE agent_tasks SET tenant_id='other'").run());
    rejects(db=>db.query("UPDATE agent_tasks SET status='running'").run());
  });

  test("rejects active leases, started attempts, and executing or uncertain effects", () => {
    rejects(db=>db.query("INSERT INTO agent_task_leases VALUES ('lease-1','task-1',NULL)").run());
    rejects(db=>{
      db.query("INSERT INTO agent_effect_intents VALUES ('effect-1','task-1','authorized',?,?,?,?)").run(effectSha,payloadSha,"external-1",outcomeSha);
      db.query("INSERT INTO agent_effect_execution_attempts VALUES ('attempt-1','effect-1','started',?,?,?,?)").run(effectSha,payloadSha,"external-1",outcomeSha);
    });
    rejects(db=>db.query("INSERT INTO agent_effect_intents VALUES ('effect-1','task-1','executing',?,?,?,?)").run(effectSha,payloadSha,"external-1",outcomeSha));
    rejects(db=>db.query("INSERT INTO agent_effect_intents VALUES ('effect-1','task-1','outcome_unknown',?,?,?,?)").run(effectSha,payloadSha,"external-1",outcomeSha));
  });

  test("requires exact committed-attempt and confirmed-applied verification evidence", () => {
    rejects(db=>db.query("INSERT INTO agent_effect_intents VALUES ('effect-1','task-1','committed',?,?,?,?)").run(effectSha,payloadSha,"external-1",outcomeSha));
    rejects(db=>{
      db.query("INSERT INTO agent_effect_intents VALUES ('effect-1','task-1','authorized',?,?,?,?)").run(effectSha,payloadSha,"external-1",outcomeSha);
      db.query("INSERT INTO agent_effect_execution_attempts VALUES ('attempt-1','effect-1','committed',?,?,?,?)").run(effectSha,payloadSha,"external-1",outcomeSha);
    });
    rejects(db=>{
      db.query("INSERT INTO agent_effect_intents VALUES ('effect-1','task-1','committed',?,?,?,?)").run(effectSha,payloadSha,"external-1",outcomeSha);
      db.query("INSERT INTO agent_effect_execution_attempts VALUES ('attempt-1','effect-1','committed',?,?,?,?)").run(effectSha,payloadSha,"external-1",outcomeSha);
      db.query("INSERT INTO agent_effect_verification_evidence VALUES ('ver-1','attempt-1','wrong-effect','confirmed_applied',?,?,?)").run(effectSha,payloadSha,"external-1");
    });
  });

  test("rejects stale case/snapshot/source state, wrong authority, and future timestamps", () => {
    rejects(db=>db.query("UPDATE agent_mission_cancellation_quiescence_cases SET current_source_revision=8").run());
    rejects(db=>db.query("UPDATE agent_mission_cancellation_quiescence_snapshots SET snapshot_json=?").run(JSON.stringify({schemaVersion:"wrong"})));
    rejects(db=>db.query("UPDATE agent_mission_cancellation_decisions SET decision='rejected'").run());
    rejects(db=>db.query("UPDATE agent_mission_cancellation_source_revisions SET source_revision=10").run());
    const db=createDatabase();
    try { expect(()=>insertFinalization(db,now()+3600)).toThrow(); } finally { db.close(); }
  });
});
