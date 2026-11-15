import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { authorizeAgentCapability } from "../src/lib/agents/authorize-capability.server";

let sqlite: Database;
const migration = readFileSync(
  join(import.meta.dir, "../migrations/0185_agent_control_plane_identity_and_policy.sql"),
  "utf8",
);

function makeD1Adapter(database: Database): D1Database {
  function statement(sql: string, values: unknown[] = []) {
    return {
      bind(...nextValues: unknown[]) {
        return statement(sql, nextValues);
      },
      async first<T>() {
        return (database.query(sql).get(...(values as never[])) as T | null) ?? null;
      },
      async all<T>() {
        return { success: true, results: database.query(sql).all(...(values as never[])) as T[] };
      },
      run() {
        const result = database.query(sql).run(...(values as never[]));
        return { success: true, meta: { changes: result.changes } };
      },
    };
  }

  return {
    prepare(sql: string) {
      return statement(sql);
    },
    async batch(statements: Array<{ run: () => { success: boolean; meta: { changes: number } } }>) {
      const transaction = database.transaction(() => statements.map((item) => item.run()));
      return transaction();
    },
  } as unknown as D1Database;
}

function seedWorkload(approvalClass: "none" | "human" | "owner" = "none") {
  sqlite.query(
    "INSERT INTO agent_registry (agent_id,agent_key,display_name,domain_key,purpose,agent_version,input_schema_version,output_schema_version,risk_ceiling) VALUES ('agent:runtime','runtime','Runtime Agent','catalog','Read exact catalog resources','1.0.0','v1','v1',3)",
  ).run();
  sqlite.query(
    "UPDATE agent_registry SET lifecycle_state='active',activated_at='2026-11-15T00:00:00Z' WHERE agent_id='agent:runtime'",
  ).run();
  sqlite.query(
    "INSERT INTO agent_workload_identities (workload_id,agent_id,issuer,audience,credential_reference,credential_version,status,not_before_epoch_seconds,expires_at_epoch_seconds) VALUES ('workload:runtime','agent:runtime','issuer','audience','secret-ref:runtime',1,'active',1,4102444800)",
  ).run();
  sqlite.query(
    "INSERT INTO agent_capability_definitions (capability_id,capability_key,resource_type,operation,data_classification,risk_tier,approval_class,policy_version,status) VALUES ('capability:read','catalog.product.read','product','read','internal',1,?,'policy-v1','active')",
  ).run(approvalClass);
  sqlite.query(
    "INSERT INTO agent_capability_grants (grant_id,workload_id,capability_id,tenant_id,resource_type,resource_id,operation,policy_version,not_before_epoch_seconds,expires_at_epoch_seconds,issued_by_principal_id,idempotency_key) VALUES ('grant:read','workload:runtime','capability:read','tenant:one','product','product:one','read','policy-v1',1,4102444800,'user:owner','grant:read:idem')",
  ).run();
}

function request(idempotencyKey: string) {
  return {
    tenantId: "tenant:one",
    capability: "catalog.product.read",
    resourceType: "product",
    resourceId: "product:one",
    operation: "read",
    policyVersion: "policy-v1",
    idempotencyKey,
  };
}

const principal = {
  workloadId: "workload:runtime",
  agentId: "agent:runtime",
  authenticated: true as const,
};

beforeEach(() => {
  sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY);");
  sqlite.exec(migration);
});

afterEach(() => sqlite.close());

describe("server-side agent capability authorization", () => {
  test("allows only an active exact grant and persists decision plus audit atomically", async () => {
    seedWorkload();
    const result = await authorizeAgentCapability(
      makeD1Adapter(sqlite),
      principal,
      request("authorization:allow:1"),
    );
    expect(result.status).toBe("allow");
    expect(result.reason).toBe("grant_allowed");
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_policy_decisions").get()).toEqual({ count: 1 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_audit_events").get()).toEqual({ count: 1 });
  });

  test("denies and records a missing exact grant", async () => {
    seedWorkload();
    const result = await authorizeAgentCapability(
      makeD1Adapter(sqlite),
      principal,
      { ...request("authorization:missing:1"), resourceId: "product:other" },
    );
    expect(result.status).toBe("deny");
    expect(result.reason).toBe("grant_missing");
    expect(sqlite.query("SELECT decision,reason_code FROM agent_policy_decisions").get()).toEqual({
      decision: "deny",
      reason_code: "grant_missing",
    });
  });

  test("returns needs-approval for a valid grant whose capability requires owner approval", async () => {
    seedWorkload("owner");
    const result = await authorizeAgentCapability(
      makeD1Adapter(sqlite),
      principal,
      request("authorization:approval:1"),
    );
    expect(result.status).toBe("needs_approval");
    expect(result.reason).toBe("approval_required");
    expect(sqlite.query("SELECT decision FROM agent_policy_decisions").get()).toEqual({ decision: "needs_approval" });
  });

  test("rechecks current workload state and denies a suspended workload", async () => {
    seedWorkload();
    sqlite.query(
      "UPDATE agent_registry SET lifecycle_state='suspended',updated_at='2026-11-15T01:00:00Z' WHERE agent_id='agent:runtime'",
    ).run();
    const result = await authorizeAgentCapability(
      makeD1Adapter(sqlite),
      principal,
      request("authorization:suspended:1"),
    );
    expect(result.status).toBe("deny");
    expect(result.reason).toBe("principal_inactive");
  });

  test("does not create a policy decision with a dangling workload foreign key", async () => {
    seedWorkload();
    const result = await authorizeAgentCapability(
      makeD1Adapter(sqlite),
      { workloadId: "workload:unknown", agentId: "agent:unknown", authenticated: true },
      request("authorization:unknown:1"),
    );
    expect(result.status).toBe("deny");
    expect(result.reason).toBe("principal_inactive");
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_policy_decisions").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT COUNT(*) AS count FROM agent_audit_events").get()).toEqual({ count: 1 });
  });
});
