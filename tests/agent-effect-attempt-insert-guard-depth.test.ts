import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const migration = (name: string) =>
  readFileSync(join(import.meta.dir, "../migrations", name), "utf8");

describe("execution-attempt insert guard depth", () => {
  test("0200 does not create the oversized legacy insert guard", () => {
    const sql = migration("0200_agent_effect_execution_attempts.sql");
    expect(sql).not.toContain("CREATE TRIGGER trg_agent_effect_attempt_insert_guard");
    expect(sql).toContain("CREATE TRIGGER trg_agent_effect_attempt_update_guard");
    expect(sql).toContain("CREATE TRIGGER trg_agent_effect_attempt_no_delete");
  });

  test("0218 retires the legacy combined guard before creating or changing triggers", () => {
    const sql = migration("0218_agent_effect_no_approval_authorization.sql");
    const retire = sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_guard");
    const firstTrigger = sql.indexOf("CREATE TRIGGER");
    expect(retire).toBeGreaterThanOrEqual(0);
    expect(firstTrigger).toBeGreaterThan(retire);
  });

  test("0218_z retires the oversized context proof immediately and leaves only a minimal bridge", () => {
    const sql = migration("0218_z_retire_oversized_agent_effect_attempt_context_guard.sql");
    const retire = sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_effect_attempt_context_guard");
    const context = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_context_guard");
    const bridge = sql.slice(context);

    expect(retire).toBeGreaterThanOrEqual(0);
    expect(context).toBeGreaterThan(retire);
    expect(bridge).toContain("RAISE(ABORT,'execution attempt context guards are being upgraded");
    expect(bridge).not.toContain("NOT EXISTS");
    expect(bridge).not.toContain("JOIN ");
  });

  test("0331 installs a fail-closed bridge instead of compiling the oversized context proof", () => {
    const sql = migration("0331_split_agent_effect_attempt_insert_guards.sql");
    const retire = sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_guard");
    const context = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_context_guard");
    const noApproval = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_no_approval_guard");
    const approval = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_approval_guard");
    const bridge = sql.slice(context, noApproval);

    expect(retire).toBeGreaterThanOrEqual(0);
    expect(retire).toBeLessThan(context);
    expect(context).toBeGreaterThanOrEqual(0);
    expect(bridge).toContain("RAISE(ABORT,'execution attempt context guards are being upgraded");
    expect(bridge).not.toContain("NOT EXISTS");
    expect(noApproval).toBeGreaterThan(context);
    expect(approval).toBeGreaterThan(noApproval);
  });

  test("0218 never installs the oversized combined guard", () => {
    const sql = migration("0218_agent_effect_no_approval_authorization.sql");
    expect(sql).not.toContain("CREATE TRIGGER trg_agent_effect_attempt_insert_guard");
    expect(sql).toContain("CREATE TRIGGER trg_agent_effect_attempt_context_guard");
    expect(sql).toContain("CREATE TRIGGER trg_agent_effect_attempt_no_approval_guard");
    expect(sql).toContain("CREATE TRIGGER trg_agent_effect_attempt_approval_guard");
  });

  test("0335 retains the exact live execution and policy proof across bounded guards", () => {
    const sql = migration("0335_split_agent_effect_attempt_context_guards.sql");

    for (const predicate of [
      "e.effect_id=NEW.effect_id",
      "e.status='executing'",
      "e.workload_id=NEW.workload_id",
      "e.lease_id=NEW.lease_id",
      "e.effect_sha256=NEW.effect_sha256",
      "e.payload_sha256=NEW.payload_sha256",
      "e.expires_at_epoch_seconds>NEW.started_at_epoch_seconds",
      "t.status='running'",
      "t.current_lease_id=e.lease_id",
      "t.execution_started_at_epoch_seconds IS NOT NULL",
      "t.assigned_agent_id=w.agent_id",
      "t.tenant_id=g.tenant_id",
      "t.required_capability_id=g.capability_id",
      "l.lease_generation=NEW.lease_generation",
      "l.released_at_epoch_seconds IS NULL",
      "d.status='claimed'",
      "w.status='active'",
      "w.not_before_epoch_seconds<=NEW.started_at_epoch_seconds",
      "a.lifecycle_state='active'",
      "g.status='active'",
      "g.resource_type=e.resource_type",
      "c.status='active'",
      "e.approval_class IN ('none','human','owner')",
      "p.decision='allow'",
      "p.created_at_epoch_seconds<=NEW.started_at_epoch_seconds",
    ]) {
      expect(sql).toContain(predicate);
    }

    const bridgeDrop = sql.lastIndexOf("DROP TRIGGER IF EXISTS trg_agent_effect_attempt_context_guard");
    expect(bridgeDrop).toBeGreaterThan(sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_policy_context_guard"));
    expect(sql).toContain("CREATE TRIGGER trg_agent_effect_attempt_status_time_guard");
  });

  test("0336 restores bounded context guards if the legacy 0218_z bridge is replayed after 0335", () => {
    const bridge = migration("0218_z_retire_oversized_agent_effect_attempt_context_guard.sql");
    const original = migration("0335_split_agent_effect_attempt_context_guards.sql");
    const repair = migration("0336_reassert_agent_effect_attempt_context_guards_after_legacy_bridge.sql");
    const normalize = (sql: string) => sql
      .replace(/^--.*$/gm, "")
      .replaceAll("CREATE TRIGGER IF NOT EXISTS ", "CREATE TRIGGER ")
      .trim();
    const guards = [
      "trg_agent_effect_attempt_status_time_guard",
      "trg_agent_effect_attempt_effect_identity_guard",
      "trg_agent_effect_attempt_task_context_guard",
      "trg_agent_effect_attempt_lease_context_guard",
      "trg_agent_effect_attempt_dispatch_context_guard",
      "trg_agent_effect_attempt_workload_context_guard",
      "trg_agent_effect_attempt_capability_context_guard",
      "trg_agent_effect_attempt_policy_context_guard",
    ];

    expect(bridge).toContain("CREATE TRIGGER trg_agent_effect_attempt_context_guard");
    expect(normalize(repair)).toBe(normalize(original));
    for (const name of guards) {
      expect(repair).toContain(`CREATE TRIGGER IF NOT EXISTS ${name}`);
    }
    expect(repair).not.toMatch(/CREATE TRIGGER (?!IF NOT EXISTS)/);
    const lastGuard = repair.lastIndexOf("CREATE TRIGGER IF NOT EXISTS trg_agent_effect_attempt_policy_context_guard");
    const bridgeDrop = repair.lastIndexOf("DROP TRIGGER IF EXISTS trg_agent_effect_attempt_context_guard");
    expect(bridgeDrop).toBeGreaterThan(lastGuard);
  });

  test("approval classes remain fail-closed with exact approval, revocation and reviewer checks", () => {
    const sql = migration("0331_split_agent_effect_attempt_insert_guards.sql");
    const noApprovalStart = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_no_approval_guard");
    const approvalStart = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_approval_guard");
    const noApproval = sql.slice(noApprovalStart, approvalStart);
    const approval = sql.slice(approvalStart);

    expect(noApproval).toContain("e.approval_class='none'");
    expect(noApproval).toContain("e.approval_id IS NULL");
    expect(noApproval).toContain("authorization.lease_generation=NEW.lease_generation");
    expect(noApproval).toContain("authorization.effect_sha256=e.effect_sha256");
    expect(noApproval).toContain("authorization.payload_sha256=e.payload_sha256");

    for (const predicate of [
      "e.approval_class IN ('human','owner')",
      "approval.decision='approved'",
      "approval.effect_sha256=e.effect_sha256",
      "approval.policy_version=e.policy_version",
      "approval.authority_class=e.approval_class",
      "approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)",
      "revoked.event_type='revoked'",
      "reviewer.status='active'",
      "reviewer.tenant_id=t.tenant_id",
      "reviewer.capability_id=t.required_capability_id",
      "reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds",
      "reviewer_revoked.event_type='revoked'",
    ]) {
      const normalized = predicate.replace("reviewer_revoked", "revoked");
      expect(approval).toContain(normalized);
    }
  });

  test("the independent 0221 exact grant and policy binding guard remains installed", () => {
    const sql = migration("0221_agent_effect_no_approval_authority_binding.sql");
    expect(sql).toContain("CREATE TRIGGER trg_agent_effect_no_approval_attempt_authority_binding");
    expect(sql).toContain("authorization.grant_id=effect.grant_id");
    expect(sql).toContain("authorization.policy_decision_id=effect.policy_decision_id");
    expect(sql).toContain("authorization.lease_generation=NEW.lease_generation");
  });

  const noApprovalAuthorizationTriggers = [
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

  test("0245 retires the depth-sensitive authorization trigger before rebuilding notifications", () => {
    const sql = migration("0245_general_notifications_with_scoped_stockout_audit.sql");
    const retired = sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_insert_guard");
    const firstRebuildDdl = sql.indexOf("CREATE TABLE user_notifications_rebuild_0245");
    expect(retired).toBeGreaterThanOrEqual(0);
    expect(firstRebuildDdl).toBeGreaterThan(retired);
    expect(sql).not.toContain("CREATE TRIGGER trg_agent_effect_no_approval_authorization_insert_guard");
    for (const trigger of noApprovalAuthorizationTriggers) {
      const installed = sql.indexOf(`CREATE TRIGGER IF NOT EXISTS ${trigger}`);
      expect(installed).toBeGreaterThan(retired);
      expect(installed).toBeLessThan(firstRebuildDdl);
    }
  });

  test("0245's bounded authorization guards collectively retain the exact live effect and authority predicates", () => {
    const sql = migration("0245_general_notifications_with_scoped_stockout_audit.sql");
    const guard = (name: string) => {
      const start = sql.indexOf(`CREATE TRIGGER IF NOT EXISTS ${name}`);
      const next = sql.indexOf("CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_", start + 1);
      return sql.slice(start, next < 0 ? sql.length : next);
    };

    for (const predicate of [
      "NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)",
    ]) expect(guard(noApprovalAuthorizationTriggers[0])).toContain(predicate);

    for (const predicate of [
      "e.effect_id=NEW.effect_id", "e.status='prepared'", "e.approval_class='none'",
      "e.approval_id IS NULL", "e.workload_id=NEW.workload_id", "e.lease_id=NEW.lease_id",
      "e.effect_sha256=NEW.effect_sha256", "e.payload_sha256=NEW.payload_sha256",
      "e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds",
      "e.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)",
    ]) expect(guard(noApprovalAuthorizationTriggers[1])).toContain(predicate);

    for (const predicate of [
      "t.status='running'", "t.execution_started_at_epoch_seconds IS NOT NULL",
      "t.current_lease_id=e.lease_id", "t.tenant_id=(SELECT tenant_id FROM agent_capability_grants",
      "t.required_capability_id=(SELECT capability_id FROM agent_capability_grants",
      "t.resource_type=e.resource_type", "t.resource_id=e.resource_id",
      "t.operation=e.operation", "t.policy_version=e.policy_version",
      "t.deadline_epoch_seconds>=e.expires_at_epoch_seconds",
    ]) expect(guard(noApprovalAuthorizationTriggers[2])).toContain(predicate);

    for (const predicate of [
      "d.task_id=e.task_id", "d.status='claimed'", "d.workload_id=e.workload_id",
      "d.grant_id=e.grant_id", "d.policy_decision_id=e.policy_decision_id",
      "d.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)",
      "d.expires_at_epoch_seconds>=e.expires_at_epoch_seconds",
    ]) expect(guard(noApprovalAuthorizationTriggers[3])).toContain(predicate);

    for (const predicate of [
      "l.task_id=e.task_id", "l.dispatch_id=d.dispatch_id", "l.workload_id=e.workload_id",
      "l.lease_generation=NEW.lease_generation", "l.released_at_epoch_seconds IS NULL",
      "l.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)",
      "l.expires_at_epoch_seconds>=e.expires_at_epoch_seconds",
    ]) expect(guard(noApprovalAuthorizationTriggers[4])).toContain(predicate);

    for (const predicate of [
      "w.agent_id=NEW.agent_id", "t.assigned_agent_id=w.agent_id", "w.status='active'",
      "w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds",
      "w.expires_at_epoch_seconds>=e.expires_at_epoch_seconds", "a.lifecycle_state='active'",
    ]) expect(guard(noApprovalAuthorizationTriggers[5])).toContain(predicate);

    for (const predicate of [
      "g.workload_id=e.workload_id", "g.status='active'",
      "g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds",
      "g.expires_at_epoch_seconds>=e.expires_at_epoch_seconds",
      "g.tenant_id=t.tenant_id", "g.capability_id=t.required_capability_id",
      "g.resource_type=e.resource_type", "g.resource_id=e.resource_id",
      "g.operation=e.operation", "g.policy_version=e.policy_version",
      "c.status='active'", "c.approval_class='none'",
    ]) expect(guard(noApprovalAuthorizationTriggers[6])).toContain(predicate);

    for (const predicate of [
      "p.decision='allow'", "p.workload_id=e.workload_id", "p.grant_id=e.grant_id",
      "p.tenant_id=t.tenant_id", "p.capability_id=t.required_capability_id",
      "p.resource_type=e.resource_type", "p.resource_id=e.resource_id",
      "p.operation=e.operation", "p.policy_version=e.policy_version",
      "p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds",
      "p.expires_at_epoch_seconds>=e.expires_at_epoch_seconds",
    ]) expect(guard(noApprovalAuthorizationTriggers[7])).toContain(predicate);

    expect(guard(noApprovalAuthorizationTriggers[8])).toContain("approval.effect_sha256=e.effect_sha256");
  });

  test("0328 upgrades only the approval exclusion to exact effect identity without restoring the oversized guard", () => {
    const sql = migration("0328_agent_approval_bound_to_exact_effect_id.sql");
    const effectColumn = sql.indexOf("ADD COLUMN effect_id TEXT REFERENCES agent_effect_intents(effect_id)");
    const retireLegacy = sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_insert_guard");
    const installExclusion = sql.indexOf("CREATE TRIGGER trg_agent_no_approval_authorization_approval_exclusion_guard");
    expect(effectColumn).toBeGreaterThanOrEqual(0);
    expect(retireLegacy).toBeGreaterThan(effectColumn);
    expect(installExclusion).toBeGreaterThan(retireLegacy);
    expect(sql).not.toContain("CREATE TRIGGER trg_agent_effect_no_approval_authorization_insert_guard");
    const exclusion = sql.slice(installExclusion, sql.indexOf("END;", installExclusion) + 4);
    expect(exclusion).toContain("approval.effect_id=e.effect_id");
    expect(exclusion).toContain("approval.effect_id IS NULL AND approval.effect_sha256=e.effect_sha256");
  });

  test("0334 forward-corrects already-applied databases before recreating all nine bounded guards", () => {
    const sql = migration("0334_split_no_approval_authorization_insert_guards.sql");
    const holdInstall = sql.indexOf("CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_migration_hold");
    const retiredLegacy = sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_insert_guard");
    const firstBoundedCreate = sql.indexOf("CREATE TRIGGER IF NOT EXISTS trg_agent_no_approval_authorization_created_at_guard");
    expect(holdInstall).toBeGreaterThanOrEqual(0);
    expect(retiredLegacy).toBeGreaterThan(holdInstall);
    expect(firstBoundedCreate).toBeGreaterThan(retiredLegacy);
    for (const trigger of noApprovalAuthorizationTriggers) {
      const drop = sql.indexOf(`DROP TRIGGER IF EXISTS ${trigger}`);
      const create = sql.indexOf(`CREATE TRIGGER IF NOT EXISTS ${trigger}`);
      expect(drop).toBeGreaterThan(retiredLegacy);
      expect(create).toBeGreaterThan(drop);
    }
    expect(sql).not.toContain("CREATE TRIGGER trg_agent_effect_no_approval_authorization_insert_guard");
    expect(sql).toContain("approval.effect_id=e.effect_id");
    expect(sql).toContain("approval.effect_id IS NULL AND approval.effect_sha256=e.effect_sha256");
  });

});
