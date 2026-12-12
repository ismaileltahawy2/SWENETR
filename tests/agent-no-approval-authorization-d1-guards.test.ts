import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0334_split_no_approval_authorization_insert_guards.sql"),
  "utf8",
);
const preRebuildMigration = readFileSync(
  join(import.meta.dir, "../migrations/0245_general_notifications_with_scoped_stockout_audit.sql"),
  "utf8",
);
const approvalBindingMigration = readFileSync(
  join(import.meta.dir, "../migrations/0328_agent_approval_bound_to_exact_effect_id.sql"),
  "utf8",
);
const guardNames = [
  "trg_agent_no_approval_authorization_created_at_guard",
  "trg_agent_no_approval_authorization_effect_guard",
  "trg_agent_no_approval_authorization_task_guard",
  "trg_agent_no_approval_authorization_dispatch_guard",
  "trg_agent_no_approval_authorization_lease_guard",
  "trg_agent_no_approval_authorization_workload_guard",
  "trg_agent_no_approval_authorization_grant_guard",
  "trg_agent_no_approval_authorization_policy_guard",
  "trg_agent_no_approval_authorization_approval_exclusion_guard",
] as const;

const now = () => Math.floor(Date.now() / 1000);
const effectSha = "a".repeat(64);
const payloadSha = "b".repeat(64);

function installLegacyPreRebuildGuards(db: Database) {
  const start = preRebuildMigration.indexOf(`CREATE TRIGGER IF NOT EXISTS ${guardNames[0]}`);
  const end = preRebuildMigration.indexOf("-- Detach the route-state guard", start);
  if (start < 0 || end <= start) throw new Error("Could not isolate 0245 pre-rebuild guards");
  db.exec(preRebuildMigration.slice(start, end));
  // 0328 restores the monolithic authorization proof after effect_id is added.
  // Model it with an equivalent digest-wide exclusion without reproducing its
  // D1-depth-sensitive predicate in this fixture.
  db.exec(`
    CREATE TRIGGER trg_agent_effect_no_approval_authorization_insert_guard
    BEFORE INSERT ON agent_effect_no_approval_authorizations
    WHEN EXISTS (
      SELECT 1 FROM agent_effect_intents e
      JOIN agent_approval_records approval ON approval.effect_sha256=e.effect_sha256
      WHERE e.effect_id=NEW.effect_id
    )
    BEGIN SELECT RAISE(ABORT,'legacy digest-wide no-approval authorization guard'); END;
  `);
}

function installMigration0328Hold(db: Database) {
  const start = approvalBindingMigration.indexOf(
    "DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_insert_guard;",
  );
  const end = approvalBindingMigration.indexOf(
    "DROP TRIGGER IF EXISTS trg_agent_no_approval_authorization_approval_exclusion_guard;",
    start,
  );
  if (start < 0 || end <= start) throw new Error("Could not isolate 0328 fail-closed authorization hold");
  db.exec(approvalBindingMigration.slice(start, end));
}

function createDatabase(applyForwardCorrection = true) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE agent_effect_no_approval_authorizations (
      authorization_id TEXT PRIMARY KEY, effect_id TEXT UNIQUE, workload_id TEXT, agent_id TEXT,
      lease_id TEXT, lease_generation INTEGER, effect_sha256 TEXT, payload_sha256 TEXT,
      idempotency_key TEXT UNIQUE, created_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_effect_intents (
      effect_id TEXT PRIMARY KEY, task_id TEXT, dispatch_id TEXT, lease_id TEXT,
      workload_id TEXT, grant_id TEXT, policy_decision_id TEXT, status TEXT,
      approval_class TEXT, approval_id TEXT, effect_sha256 TEXT, payload_sha256 TEXT,
      created_at_epoch_seconds INTEGER, expires_at_epoch_seconds INTEGER,
      resource_type TEXT, resource_id TEXT, operation TEXT, policy_version TEXT
    );
    CREATE TABLE agent_tasks (
      task_id TEXT PRIMARY KEY, status TEXT, execution_started_at_epoch_seconds INTEGER,
      current_lease_id TEXT, assigned_agent_id TEXT, tenant_id TEXT,
      required_capability_id TEXT, resource_type TEXT, resource_id TEXT, operation TEXT,
      policy_version TEXT, deadline_epoch_seconds INTEGER
    );
    CREATE TABLE agent_task_dispatches (
      dispatch_id TEXT PRIMARY KEY, task_id TEXT, status TEXT, workload_id TEXT,
      grant_id TEXT, policy_decision_id TEXT, expires_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_task_leases (
      lease_id TEXT PRIMARY KEY, task_id TEXT, dispatch_id TEXT, workload_id TEXT,
      lease_generation INTEGER, released_at_epoch_seconds INTEGER, expires_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_workload_identities (
      workload_id TEXT PRIMARY KEY, agent_id TEXT, status TEXT,
      not_before_epoch_seconds INTEGER, expires_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_registry (agent_id TEXT PRIMARY KEY, lifecycle_state TEXT);
    CREATE TABLE agent_capability_grants (
      grant_id TEXT PRIMARY KEY, workload_id TEXT, tenant_id TEXT, capability_id TEXT,
      status TEXT, not_before_epoch_seconds INTEGER, expires_at_epoch_seconds INTEGER,
      resource_type TEXT, resource_id TEXT, operation TEXT, policy_version TEXT
    );
    CREATE TABLE agent_capability_definitions (
      capability_id TEXT PRIMARY KEY, status TEXT, approval_class TEXT
    );
    CREATE TABLE agent_policy_decisions (
      decision_id TEXT PRIMARY KEY, decision TEXT, workload_id TEXT, grant_id TEXT,
      tenant_id TEXT, capability_id TEXT, resource_type TEXT, resource_id TEXT,
      operation TEXT, policy_version TEXT, created_at_epoch_seconds INTEGER,
      expires_at_epoch_seconds INTEGER
    );
    CREATE TABLE agent_approval_records (
      approval_id TEXT PRIMARY KEY, effect_id TEXT, effect_sha256 TEXT
    );
  `);
  installLegacyPreRebuildGuards(db);
  installMigration0328Hold(db);
  if (applyForwardCorrection) db.exec(migration);
  const timestamp = now();
  db.query(`
    INSERT INTO agent_effect_intents VALUES (
      'effect-1','task-1','dispatch-1','lease-1','workload-1','grant-1','policy-1',
      'prepared','none',NULL,?,?,?,?,'document','doc-1','read','policy-v1'
    )
  `).run(effectSha,payloadSha,timestamp-60,timestamp+600);
  db.query(`
    INSERT INTO agent_tasks VALUES (
      'task-1','running',?, 'lease-1','agent-1','tenant-1','capability-1',
      'document','doc-1','read','policy-v1',NULL
    )
  `).run(timestamp-30);
  db.query(`
    INSERT INTO agent_task_dispatches VALUES (
      'dispatch-1','task-1','claimed','workload-1','grant-1','policy-1',?
    )
  `).run(timestamp+1200);
  db.query(`
    INSERT INTO agent_task_leases VALUES (
      'lease-1','task-1','dispatch-1','workload-1',3,NULL,?
    )
  `).run(timestamp+1200);
  db.query(`
    INSERT INTO agent_workload_identities VALUES (
      'workload-1','agent-1','active',?,?
    )
  `).run(timestamp-120,timestamp+1800);
  db.query("INSERT INTO agent_registry VALUES ('agent-1','active')").run();
  db.query(`
    INSERT INTO agent_capability_grants VALUES (
      'grant-1','workload-1','tenant-1','capability-1','active',?,?, 
      'document','doc-1','read','policy-v1'
    )
  `).run(timestamp-120,timestamp+1200);
  db.query("INSERT INTO agent_capability_definitions VALUES ('capability-1','active','none')").run();
  db.query(`
    INSERT INTO agent_policy_decisions VALUES (
      'policy-1','allow','workload-1','grant-1','tenant-1','capability-1',
      'document','doc-1','read','policy-v1',?,?
    )
  `).run(timestamp-60,timestamp+1200);
  return db;
}

function insertAuthorization(db: Database, createdAt = now()) {
  return db.query(`
    INSERT INTO agent_effect_no_approval_authorizations (
      authorization_id,effect_id,workload_id,agent_id,lease_id,lease_generation,
      effect_sha256,payload_sha256,idempotency_key,created_at_epoch_seconds
    ) VALUES ('authorization-1','effect-1','workload-1','agent-1','lease-1',3,?,?, 'auth-key-1',?)
  `).run(effectSha,payloadSha,createdAt);
}

function rejects(change: (db: Database) => void) {
  const db = createDatabase();
  try {
    change(db);
    expect(() => insertAuthorization(db)).toThrow();
    expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations").get())
      .toEqual({count:0});
  } finally {
    db.close();
  }
}

describe("D1-bounded no-approval authorization insert guards", () => {
  test("0334 replaces the pre-rebuild 0245 split guards and releases the 0328 fail-closed hold only after bounded guards exist", () => {
    const dropped = [...migration.matchAll(/DROP TRIGGER IF EXISTS ([A-Za-z0-9_]+)/g)].map(match => match[1]);
    const created = [...migration.matchAll(/CREATE TRIGGER(?: IF NOT EXISTS)? ([A-Za-z0-9_]+)/g)].map(match => match[1]);
    expect(dropped).toEqual([
      "trg_agent_effect_no_approval_authorization_insert_guard",
      ...guardNames,
      "trg_agent_no_approval_authorization_migration_hold",
    ]);
    expect(created).toEqual(["trg_agent_no_approval_authorization_migration_hold", ...guardNames]);
    expect(migration.indexOf("CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_migration_hold"))
      .toBeLessThan(migration.indexOf("DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_insert_guard"));
    expect(migration.indexOf("DROP TRIGGER IF EXISTS trg_agent_no_approval_authorization_migration_hold"))
      .toBeGreaterThan(migration.lastIndexOf("CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_approval_exclusion_guard"));
    for (const name of guardNames) {
      expect(migration.indexOf(`DROP TRIGGER IF EXISTS ${name}`)).toBeLessThan(
        migration.indexOf(`CREATE TRIGGER IF NOT EXISTS ${name}`),
      );
    }
    expect(migration).toContain("t.assigned_agent_id=w.agent_id");
    expect(migration).toContain("approval.effect_id=e.effect_id");
    expect(migration).toContain("approval.effect_id IS NULL AND approval.effect_sha256=e.effect_sha256");
  });

  test("0328 fails closed after retiring the oversized proof until 0334 installs its bounded replacement", () => {
    const db = createDatabase(false);
    try {
      expect(() => insertAuthorization(db)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations").get())
        .toEqual({count:0});
    } finally {
      db.close();
    }
  });

  test("admits an exact prepared no-approval effect with live task, dispatch, lease, workload, grant and policy", () => {
    const db = createDatabase();
    try {
      expect(() => insertAuthorization(db)).not.toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations").get())
        .toEqual({count:1});
    } finally {
      db.close();
    }
  });

  test("rejects an authorization row when any independently guarded authority fact is stale", () => {
    rejects(db => db.query("UPDATE agent_effect_intents SET status='authorized' WHERE effect_id='effect-1'").run());
    rejects(db => db.query("UPDATE agent_effect_intents SET effect_sha256=? WHERE effect_id='effect-1'").run("c".repeat(64)));
    rejects(db => db.query("UPDATE agent_tasks SET status='claimed' WHERE task_id='task-1'").run());
    rejects(db => db.query("UPDATE agent_tasks SET current_lease_id='other-lease' WHERE task_id='task-1'").run());
    rejects(db => db.query("UPDATE agent_task_dispatches SET status='issued' WHERE dispatch_id='dispatch-1'").run());
    rejects(db => db.query("UPDATE agent_task_dispatches SET grant_id='other-grant' WHERE dispatch_id='dispatch-1'").run());
    rejects(db => db.query("UPDATE agent_task_leases SET released_at_epoch_seconds=? WHERE lease_id='lease-1'").run(now()));
    rejects(db => db.query("UPDATE agent_task_leases SET lease_generation=4 WHERE lease_id='lease-1'").run());
    rejects(db => db.query("UPDATE agent_workload_identities SET status='revoked' WHERE workload_id='workload-1'").run());
    rejects(db => db.query("UPDATE agent_registry SET lifecycle_state='revoked' WHERE agent_id='agent-1'").run());
    rejects(db => db.query("UPDATE agent_capability_grants SET status='revoked' WHERE grant_id='grant-1'").run());
    rejects(db => db.query("UPDATE agent_capability_definitions SET approval_class='owner' WHERE capability_id='capability-1'").run());
    rejects(db => db.query("UPDATE agent_policy_decisions SET decision='deny' WHERE decision_id='policy-1'").run());
  });

  test("0334 upgrades 0245 digest-wide exclusion to exact-effect exclusion after 0328", () => {
    const db = createDatabase(false);
    try {
      db.query("INSERT INTO agent_approval_records VALUES ('approval-other','effect-other',?)").run(effectSha);
      // Before 0334, the 0245 compatibility guard conservatively blocks by digest.
      expect(() => insertAuthorization(db)).toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations").get())
        .toEqual({count:0});
      // The forward correction removes both the 0245 split generation and the
      // 0328 monolithic proof, then installs exact-effect + legacy-null guards.
      db.exec(migration);
      expect(() => insertAuthorization(db)).not.toThrow();
      expect(db.query("SELECT COUNT(*) AS count FROM agent_effect_no_approval_authorizations").get())
        .toEqual({count:1});
    } finally {
      db.close();
    }
  });

  test("blocks an approval for this exact effect and an ambiguous legacy NULL-effect approval after correction", () => {
    rejects(db => db.query("INSERT INTO agent_approval_records VALUES ('approval-exact','effect-1',?)").run(effectSha));
    rejects(db => db.query("INSERT INTO agent_approval_records VALUES ('approval-legacy',NULL,?)").run(effectSha));
  });

  test("rejects a future authorization timestamp", () => {
    const db = createDatabase();
    try {
      expect(() => insertAuthorization(db,now()+3600)).toThrow();
    } finally {
      db.close();
    }
  });
});
