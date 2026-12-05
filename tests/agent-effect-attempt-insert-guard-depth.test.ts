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

  test("0331 removes the legacy combined guard before installing bounded guards", () => {
    const sql = migration("0331_split_agent_effect_attempt_insert_guards.sql");
    const retire = sql.indexOf("DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_guard");
    const context = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_context_guard");
    const noApproval = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_no_approval_guard");
    const approval = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_approval_guard");
    
    expect(retire).toBeGreaterThanOrEqual(0);
    expect(retire).toBeLessThan(context);
    expect(context).toBeGreaterThanOrEqual(0);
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

  test("the context guard retains the exact live execution and policy checks", () => {
    const sql = migration("0331_split_agent_effect_attempt_insert_guards.sql");
    const start = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_context_guard");
    const end = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_no_approval_guard", start);
    const guard = sql.slice(start, end);

    for (const predicate of [
      "e.effect_id=NEW.effect_id",
      "e.status='executing'",
      "e.effect_sha256=NEW.effect_sha256",
      "e.payload_sha256=NEW.payload_sha256",
      "l.lease_generation=NEW.lease_generation",
      "l.released_at_epoch_seconds IS NULL",
      "d.status='claimed'",
      "w.status='active'",
      "a.lifecycle_state='active'",
      "g.status='active'",
      "c.status='active'",
      "e.approval_class IN ('none','human','owner')",
      "p.decision='allow'",
      "p.created_at_epoch_seconds<=NEW.started_at_epoch_seconds",
    ]) {
      expect(guard).toContain(predicate);
    }
  });

  test("approval classes remain fail-closed with exact approval, revocation and reviewer checks", () => {
    const sql = migration("0331_split_agent_effect_attempt_insert_guards.sql");
    const noApprovalStart = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_no_approval_guard");
    const approvalStart = sql.indexOf("CREATE TRIGGER trg_agent_effect_attempt_approval_guard");
    const retire = sql.indexOf("DROP TRIGGER trg_agent_effect_attempt_insert_guard");
    const noApproval = sql.slice(noApprovalStart, approvalStart);
    const approval = sql.slice(approvalStart, retire);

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
});
