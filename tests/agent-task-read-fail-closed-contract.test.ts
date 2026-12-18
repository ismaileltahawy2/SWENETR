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
