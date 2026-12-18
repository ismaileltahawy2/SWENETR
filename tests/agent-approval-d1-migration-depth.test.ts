import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const migration = (name: string) =>
  readFileSync(join(import.meta.dir, "../migrations", name), "utf8");

const d1SmokeSource = readFileSync(join(import.meta.dir, "../scripts/test-d1-local.sh"), "utf8");

describe("D1-safe exact-effect approval migration bridge", () => {
  test("0359 SQLite lifetime-guard behavior remains in the focused D1 runner", () => {
    expect(d1SmokeSource).toContain("tests/agent-approval-full-lifetime-guards.test.ts");
  });

  test("0195 fails closed without compiling the oversized correlated owner proof", () => {
    const sql = migration("0195_agent_approval_decision_transition.sql");
    expect(sql).toContain("CREATE TRIGGER trg_agent_approval_requires_live_owner_authority");
    expect(sql).toContain("agent approvals are temporarily held until exact effect binding is installed");
    expect(sql).not.toContain("NOT EXISTS (");
  });

  test("0198 does not recreate the oversized combined owner/human authority proof", () => {
    const sql = migration("0198_tenant_scoped_human_reviewer_authority.sql");
    const guardStart = sql.indexOf("CREATE TRIGGER trg_agent_approval_requires_live_owner_authority");
    const guardEnd = sql.indexOf("DROP TRIGGER trg_agent_approval_decision_transitions_effect", guardStart);
    expect(guardStart).toBeGreaterThanOrEqual(0);
    expect(guardEnd).toBeGreaterThan(guardStart);
    const guard = sql.slice(guardStart, guardEnd);
    expect(guard).toContain("agent approvals are temporarily held until exact effect binding is installed");
    expect(guard).not.toContain("JOIN agent_effect_intents");
    expect(guard).not.toContain("OR NOT (");
  });

  test("0326 preserves the hold instead of reopening digest-correlated partial proofs", () => {
    const sql = migration("0326_split_agent_approval_owner_authority_guards.sql");
    expect(sql).toContain("CREATE TRIGGER trg_agent_approval_migration_0326_hold");
    expect(sql).not.toContain("CREATE TRIGGER trg_agent_approval_requires_live_owner_effect_guard");
    expect(sql).not.toContain("CREATE TRIGGER trg_agent_approval_requires_live_owner_grant_guard");
    expect(sql).not.toContain("CREATE TRIGGER trg_agent_approval_requires_live_owner_policy_guard");
  });

  test("0327 installs its replacement hold before dropping the 0326 hold", () => {
    const sql = migration("0327_agent_approval_single_correlated_owner_proof.sql");
    const install = sql.indexOf("CREATE TRIGGER trg_agent_approval_migration_0327_hold");
    const retire = sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_approval_migration_0326_hold");
    expect(install).toBeGreaterThanOrEqual(0);
    expect(retire).toBeGreaterThan(install);
  });

  test("0328 keeps owner shape and time guards individually D1-bounded", () => {
    const sql = migration("0328_agent_approval_bound_to_exact_effect_id.sql");
    expect(sql).not.toContain("CREATE TRIGGER trg_agent_approval_requires_live_owner_authority");
    expect(sql).toContain("CREATE TRIGGER trg_agent_approval_owner_shape_identity_guard");
    expect(sql).toContain("CREATE TRIGGER trg_agent_approval_owner_created_at_guard");
    expect(sql).toContain("CREATE TRIGGER trg_agent_approval_owner_expiry_guard");
  });

  test("0328 installs exact-effect transitions before releasing either hold", () => {
    const sql = migration("0328_agent_approval_bound_to_exact_effect_id.sql");
    const ownerTransition = sql.indexOf("CREATE TRIGGER trg_agent_approval_owner_decision_transitions_effect");
    const humanTransition = sql.indexOf("CREATE TRIGGER trg_agent_approval_human_decision_transitions_effect");
    const releaseOwner = sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_approval_migration_0326_hold");
    const releaseBridge = sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_approval_migration_0327_hold");

    expect(ownerTransition).toBeGreaterThanOrEqual(0);
    expect(humanTransition).toBeGreaterThan(ownerTransition);
    expect(releaseOwner).toBeGreaterThan(humanTransition);
    expect(releaseBridge).toBeGreaterThan(humanTransition);
    expect(sql).toContain("WHERE effect_id=NEW.effect_id");
  });
  test("0359 requires full-lifetime coverage from every approval authority", () => {
    const sql = migration("0359_agent_approval_full_lifetime_authority_guards.sql");
    const guards = [
      ["trg_agent_approval_lease_lifetime_guard", "l.expires_at_epoch_seconds>=e.expires_at_epoch_seconds"],
      ["trg_agent_approval_dispatch_lifetime_guard", "d.expires_at_epoch_seconds>=e.expires_at_epoch_seconds"],
      ["trg_agent_approval_workload_lifetime_guard", "w.expires_at_epoch_seconds>=e.expires_at_epoch_seconds"],
      ["trg_agent_approval_capability_grant_lifetime_guard", "g.expires_at_epoch_seconds>=e.expires_at_epoch_seconds"],
      ["trg_agent_approval_policy_lifetime_guard", "p.expires_at_epoch_seconds>=e.expires_at_epoch_seconds"],
      ["trg_agent_approval_task_deadline_lifetime_guard", "t.deadline_epoch_seconds>=e.expires_at_epoch_seconds"],
      ["trg_agent_approval_reviewer_grant_lifetime_guard", "reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds"],
    ] as const;
    for (const [name, predicate] of guards) {
      const start = sql.indexOf("CREATE TRIGGER " + name);
      const next = sql.indexOf("CREATE TRIGGER ", start + 1);
      const guard = sql.slice(start, next < 0 ? sql.length : next);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(guard).toContain("e.effect_id=NEW.effect_id");
      expect(guard).toContain(predicate);
      expect(guard).toContain("RAISE(ABORT");
    }
    expect([...sql.matchAll(/CREATE TRIGGER /g)]).toHaveLength(guards.length);
    expect(sql).not.toContain("DROP TRIGGER");
  });

  test("0334 replaces the pre-rebuild split and 0328 monolithic no-approval guards", () => {
    const sql = migration("0334_split_no_approval_authorization_insert_guards.sql");
    const boundedGuards = [
      "trg_agent_no_approval_authorization_created_at_guard",
      "trg_agent_no_approval_authorization_effect_guard",
      "trg_agent_no_approval_authorization_task_guard",
      "trg_agent_no_approval_authorization_dispatch_guard",
      "trg_agent_no_approval_authorization_lease_guard",
      "trg_agent_no_approval_authorization_workload_guard",
      "trg_agent_no_approval_authorization_grant_guard",
      "trg_agent_no_approval_authorization_policy_guard",
      "trg_agent_no_approval_authorization_approval_exclusion_guard",
    ];
    const migrationHold = "trg_agent_no_approval_authorization_migration_hold";
    const dropped = [...sql.matchAll(/DROP TRIGGER IF EXISTS ([A-Za-z0-9_]+)/g)].map(match => match[1]);
    const created = [...sql.matchAll(/CREATE TRIGGER(?: IF NOT EXISTS)? ([A-Za-z0-9_]+)/g)].map(match => match[1]);
    expect(dropped).toEqual([
      "trg_agent_effect_no_approval_authorization_insert_guard",
      ...boundedGuards,
      migrationHold,
    ]);
    expect(created).toEqual([migrationHold, ...boundedGuards]);
    expect(sql.indexOf(`CREATE TRIGGER IF NOT EXISTS ${migrationHold}`))
      .toBeLessThan(sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_insert_guard"));
    for (const name of boundedGuards) {
      expect(sql.indexOf(`DROP TRIGGER IF EXISTS ${name}`))
        .toBeLessThan(sql.indexOf(`CREATE TRIGGER IF NOT EXISTS ${name}`));
    }
    expect(sql).toContain("t.assigned_agent_id=w.agent_id");
    expect(sql).toContain("approval.effect_id=e.effect_id");
    expect(sql).toContain("approval.effect_id IS NULL AND approval.effect_sha256=e.effect_sha256");
  });

});
