import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { readAgentTaskReconciliationEvidence } from "../src/lib/agents/read-agent-task-reconciliation-evidence.server";

function incompleteBatchDatabase(): D1Database {
  const statement = { bind() { return statement; } };
  return {
    prepare() { return statement; },
    async batch() {
      return [
        { success: true },
        { success: true, results: [] },
        { success: true, results: [] },
        { success: true, results: [] },
      ];
    },
  } as unknown as D1Database;
}


function shortBatchDatabase(): D1Database {
  const statement = { bind() { return statement; } };
  return {
    prepare() { return statement; },
    async batch() {
      return [
        { success: true, results: [] },
        { success: true, results: [] },
        { success: true, results: [] },
      ];
    },
  } as unknown as D1Database;
}

describe("reconciliation evidence D1 read confirmation", () => {
  test("rejects a successful batch envelope with a missing result array", async () => {
    expect(await readAgentTaskReconciliationEvidence(
      incompleteBatchDatabase(),
      "task:read-contract",
      500,
    )).toEqual({ status: "integrity_error" });
  });

  test("rejects a successful batch envelope with fewer results than submitted reads", async () => {
    expect(await readAgentTaskReconciliationEvidence(
      shortBatchDatabase(),
      "task:read-contract",
      500,
    )).toEqual({ status: "integrity_error" });
  });
});