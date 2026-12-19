import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { readAgentTaskResult } from "../src/lib/agents/read-agent-task-result.server";
import { readAgentTaskReviewInbox } from "../src/lib/agents/read-agent-task-review-inbox.server";
import { readAgentTaskReconciliationReviewDetail } from "../src/lib/agents/read-agent-task-reconciliation-review-detail.server";

function failingDatabase() {
  const statement = {
    bind() { return statement; },
    async first<T>(): Promise<T | null> {
      throw new Error("simulated D1 read failure");
    },
    async all<T>() {
      throw new Error("simulated D1 read failure");
    },
  };
  return {
    prepare() { return statement; },
  } as unknown as D1Database;
}

function mismatchedTenantDatabase() {
  const statement = {
    bind() { return statement; },
    async first<T>() {
      return {
        task_id: "task:test",
        tenant_id: "tenant:test",
        task_tenant_id: "tenant:other",
        requester_principal_type: "user",
        requester_principal_id: "user:test",
        output_schema_version: "v1",
        result_json: "{}",
        result_sha256: "not-checked-before-tenant-validation",
        created_at_epoch_seconds: 1,
      } as unknown as T;
    },
  };
  return { prepare() { return statement; } } as unknown as D1Database;
}

describe("agent task read services fail closed on unexpected storage errors", () => {
  test("task result read converts a D1 exception to conflict", async () => {
    expect(await readAgentTaskResult(
      failingDatabase(),
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTaskResults: true,
      },
      "task:test",
    )).toEqual({ status: "conflict" });
  });

  test("task result read rejects cross-tenant task ownership", async () => {
    expect(await readAgentTaskResult(
      mismatchedTenantDatabase(),
      {
        authenticated: true,
        principalType: "user",
        principalId: "user:test",
        tenantId: "tenant:test",
        canReadTaskResults: true,
      },
      "task:test",
    )).toEqual({ status: "conflict" });
  });

  test("human review detail converts a D1 exception to conflict", async () => {
    expect(await readAgentTaskReconciliationReviewDetail(
      failingDatabase(),
      {
        authenticated: true,
        userId: "user:test",
      },
      "task:test",
    )).toEqual({ status: "conflict" });
  });

  test("human review inbox converts a D1 exception to conflict", async () => {
    expect(await readAgentTaskReviewInbox(
      failingDatabase(),
      {
        authenticated: true,
        userId: "user:test",
      },
    )).toEqual({ status: "conflict" });
  });
});
