import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

const migration = readFileSync(
  join(import.meta.dir, "../migrations/0185_agent_control_plane_identity_and_policy.sql"),
  "utf8",
);

let db: Database;

beforeEach(() => {
  db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY);");
  db.exec(migration);
});

afterEach(() => db.close());

function seedActiveAgent(agentId: string, key: string, workloadId: string) {
  db.query(
    "INSERT INTO agent_registry (agent_id,agent_key,display_name,domain_key,purpose,agent_version,input_schema_version,output_schema_version,risk_ceiling) VALUES (?,?,?,?,?,?,?,?,?)",
  ).run(agentId, key, key, "catalog", "Read approved catalog information", "1.0.0", "v1", "v1", 2);
  db.query(
    "UPDATE agent_registry SET lifecycle_state='active',activated_at='2026-11-15T00:00:00Z',updated_at='2026-11-15T00:00:00Z' WHERE agent_id=?",
  ).run(agentId);
  db.query(
    "INSERT INTO agent_workload_identities (workload_id,agent_id,issuer,audience,credential_reference,credential_version,status,not_before_epoch_seconds,expires_at_epoch_seconds) VALUES (?,?,?,?,?,1,'active',100,1000)",
  ).run(workloadId, agentId, "swenetr-control-plane", "swenetr-agent-runtime", "secret-ref-" + workloadId);
}

function seedCapability() {
  db.query(
    "INSERT INTO agent_capability_definitions (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status) VALUES (?,?,?,?,?,?,'none','policy-v1','active')",
  ).run("cap:catalog-read", "catalog.product.read", "product", "read", "internal", 1);
}

function insertGrant(input: {
  grantId: string;
  workloadId: string;
  resourceId?: string;
  notBefore?: number;
  expiresAt?: number;
  parentGrantId?: string | null;
}) {
  db.query(
    "INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,parent_grant_id,issued_by_principal_id,idempotency_key) VALUES (?,?, 'cap:catalog-read','tenant:one','product',?,'read','policy-v1',?,?,?,'system:registry',?)",
  ).run(
    input.grantId,
    input.workloadId,
    input.resourceId ?? "product:123",
    input.notBefore ?? 150,
    input.expiresAt ?? 500,
    input.parentGrantId ?? null,
    "idem-" + input.grantId,
  );
}

describe("agent control-plane identity and policy migration", () => {
  test("creates the registry, workload, capability, grant, decision, approval and audit stores", () => {
    const tables = db.query<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
    ).all().map((row) => row.name);
    for (const name of [
      "agent_registry",
      "agent_workload_identities",
      "agent_capability_definitions",
      "agent_capability_grants",
      "agent_policy_decisions",
      "agent_approval_records",
      "agent_approval_events",
      "agent_audit_events",
    ]) {
      expect(tables).toContain(name);
    }
    const workloadColumns = db.query<{ name: string }, []>(
      "PRAGMA table_info(agent_workload_identities)",
    ).all().map((row) => row.name);
    expect(workloadColumns).toContain("credential_reference");
    expect(workloadColumns).not.toContain("private_key");
    expect(workloadColumns).not.toContain("bearer_token");
  });

  test("requires an active registered agent before issuing a workload identity", () => {
    db.query(
      "INSERT INTO agent_registry (agent_id,agent_key,display_name,domain_key,purpose,agent_version,input_schema_version,output_schema_version,risk_ceiling) VALUES ('agent:draft','catalog','Catalog','catalog','Read catalog','1.0.0','v1','v1',2)",
    ).run();
    expect(() =>
      db.query(
        "INSERT INTO agent_workload_identities (workload_id,agent_id,issuer,audience,credential_reference,credential_version,not_before_epoch_seconds,expires_at_epoch_seconds) VALUES ('workload:draft','agent:draft','issuer','audience','secret-ref-1',1,100,200)",
      ).run(),
    ).toThrow();
  });

  test("enforces exact capability, active workload and policy matching for grants", () => {
    seedActiveAgent("agent:catalog", "catalog-reader", "workload:catalog");
    seedCapability();
    insertGrant({ grantId: "grant:valid", workloadId: "workload:catalog" });
    expect(
      db.query("SELECT status FROM agent_capability_grants WHERE grant_id='grant:valid'").get(),
    ).toEqual({ status: "active" });

    expect(() =>
      db.query(
        "INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key) VALUES ('grant:wrong-op','workload:catalog','cap:catalog-read','tenant:one','product','product:123','delete','policy-v1',150,500,'system:registry','idem:wrong-op')",
      ).run(),
    ).toThrow();
    expect(() =>
      insertGrant({ grantId: "grant:duplicate-scope", workloadId: "workload:catalog" }),
    ).toThrow();
    expect(() =>
      insertGrant({
        grantId: "grant:outside-identity-window",
        workloadId: "workload:catalog",
        notBefore: 90,
        expiresAt: 500,
      }),
    ).toThrow();
  });

  test("allows only a strictly narrower child grant and cascades parent revocation", () => {
    seedActiveAgent("agent:parent", "parent", "workload:parent");
    seedActiveAgent("agent:child", "child", "workload:child");
    seedCapability();
    insertGrant({ grantId: "grant:parent", workloadId: "workload:parent" });
    insertGrant({
      grantId: "grant:child",
      workloadId: "workload:child",
      notBefore: 200,
      expiresAt: 400,
      parentGrantId: "grant:parent",
    });
    expect(
      db.query("SELECT status FROM agent_capability_grants WHERE grant_id='grant:child'").get(),
    ).toEqual({ status: "active" });

    expect(() =>
      insertGrant({
        grantId: "grant:scope-widened",
        workloadId: "workload:child",
        resourceId: "product:other",
        parentGrantId: "grant:parent",
      }),
    ).toThrow();
    expect(() =>
      insertGrant({
        grantId: "grant:time-widened",
        workloadId: "workload:child",
        notBefore: 120,
        expiresAt: 700,
        parentGrantId: "grant:parent",
      }),
    ).toThrow();

    db.query(
      "UPDATE agent_capability_grants SET status='revoked',revoked_at_epoch_seconds=300 WHERE grant_id='grant:parent'",
    ).run();
    expect(
      db.query("SELECT status FROM agent_capability_grants WHERE grant_id='grant:child'").get(),
    ).toEqual({ status: "revoked" });
  });

  test("suspending or retiring an agent revokes its workload and grants", () => {
    seedActiveAgent("agent:suspend", "suspend-me", "workload:suspend");
    seedCapability();
    insertGrant({ grantId: "grant:suspend", workloadId: "workload:suspend" });

    db.query(
      "UPDATE agent_registry SET lifecycle_state='suspended',updated_at='2026-11-15T01:00:00Z' WHERE agent_id='agent:suspend'",
    ).run();

    expect(
      db.query("SELECT status FROM agent_workload_identities WHERE workload_id='workload:suspend'").get(),
    ).toEqual({ status: "suspended" });
    expect(
      db.query("SELECT status FROM agent_capability_grants WHERE grant_id='grant:suspend'").get(),
    ).toEqual({ status: "revoked" });
  });


  test("retiring a previously suspended agent revokes its suspended workload identity", () => {
    seedActiveAgent("agent:retire", "retire-me", "workload:retire");
    db.query(
      "UPDATE agent_registry SET lifecycle_state='suspended',updated_at='2026-11-15T01:00:00Z' WHERE agent_id='agent:retire'",
    ).run();
    db.query(
      "UPDATE agent_registry SET lifecycle_state='retired',retired_at='2026-11-15T02:00:00Z',updated_at='2026-11-15T02:00:00Z' WHERE agent_id='agent:retire'",
    ).run();

    expect(
      db.query("SELECT status FROM agent_workload_identities WHERE workload_id='workload:retire'").get(),
    ).toEqual({ status: "revoked" });
  });

  test("deprecating a capability revokes its active grants", () => {
    seedActiveAgent("agent:capability", "capability-agent", "workload:capability");
    seedCapability();
    insertGrant({ grantId: "grant:deprecated", workloadId: "workload:capability" });
    db.query(
      "UPDATE agent_capability_definitions SET status='deprecated',updated_at='2026-11-15T03:00:00Z' WHERE capability_id='cap:catalog-read'",
    ).run();
    expect(
      db.query("SELECT status FROM agent_capability_grants WHERE grant_id='grant:deprecated'").get(),
    ).toEqual({ status: "revoked" });
  });

  test("keeps registry, grant and identity security facts immutable", () => {
    seedActiveAgent("agent:immutable", "immutable", "workload:immutable");
    seedCapability();
    insertGrant({ grantId: "grant:immutable", workloadId: "workload:immutable" });

    expect(() =>
      db.query("UPDATE agent_registry SET risk_ceiling=5 WHERE agent_id='agent:immutable'").run(),
    ).toThrow();
    expect(() =>
      db.query("UPDATE agent_workload_identities SET credential_reference='raw-secret' WHERE workload_id='workload:immutable'").run(),
    ).toThrow();
    expect(() =>
      db.query("UPDATE agent_capability_grants SET resource_id='product:other' WHERE grant_id='grant:immutable'").run(),
    ).toThrow();
    expect(() =>
      db.query("DELETE FROM agent_capability_grants WHERE grant_id='grant:immutable'").run(),
    ).toThrow();
  });

  test("stores payload-bound approvals and permits one append-only revocation event", () => {
    db.query("INSERT INTO users (id) VALUES ('user:owner')").run();
    db.query(
      "INSERT INTO agent_approval_records (approval_id,requester_principal_type,requester_principal_id,approver_user_id,authority_class,authority_evidence_sha256,effect_sha256,policy_version,decision,created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('approval:1','agent','agent:executor','user:owner','owner',?,?,'policy-v1','approved',100,200,'approval:idem')",
    ).run("a".repeat(64), "b".repeat(64));

    expect(() =>
      db.query(
        "INSERT INTO agent_approval_records (approval_id,requester_principal_type,requester_principal_id,approver_user_id,authority_class,effect_sha256,policy_version,decision,created_at_epoch_seconds,expires_at_epoch_seconds,idempotency_key) VALUES ('approval:self','user','user:owner','user:owner','human',?,'policy-v1','approved',100,200,'approval:self')",
      ).run("c".repeat(64)),
    ).toThrow();

    db.query(
      "INSERT INTO agent_approval_events (event_id,approval_id,event_type,actor_principal_id,reason_code,idempotency_key,created_at_epoch_seconds) VALUES ('approval-event:1','approval:1','revoked','user:owner','owner_revoked','approval-event:idem',150)",
    ).run();
    expect(() =>
      db.query(
        "INSERT INTO agent_approval_events (event_id,approval_id,event_type,actor_principal_id,reason_code,idempotency_key,created_at_epoch_seconds) VALUES ('approval-event:2','approval:1','revoked','user:owner','duplicate','approval-event:idem2',151)",
      ).run(),
    ).toThrow();
    expect(() =>
      db.query("UPDATE agent_approval_records SET decision='rejected' WHERE approval_id='approval:1'").run(),
    ).toThrow();
  });

  test("policy decisions and audit events are append-only", () => {
    seedActiveAgent("agent:audit", "audit-agent", "workload:audit");
    seedCapability();
    db.query(
      "INSERT INTO agent_policy_decisions (decision_id,principal_type,principal_id,workload_id,tenant_id,capability_id,resource_type,resource_id,operation,policy_version,decision,reason_code,request_sha256,created_at_epoch_seconds,idempotency_key) VALUES ('decision:1','agent','agent:audit','workload:audit','tenant:one','cap:catalog-read','product','product:123','read','policy-v1','allow','exact_grant',?,150,'decision:idem')",
    ).run("d".repeat(64));
    db.query(
      "INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) VALUES ('audit:1','system','system:registry','agent.registered','agent','agent:audit','{}',?,'audit:idem',150)",
    ).run("e".repeat(64));

    expect(() =>
      db.query("UPDATE agent_policy_decisions SET decision='deny' WHERE decision_id='decision:1'").run(),
    ).toThrow();
    expect(() =>
      db.query("DELETE FROM agent_audit_events WHERE event_id='audit:1'").run(),
    ).toThrow();
  });
});
