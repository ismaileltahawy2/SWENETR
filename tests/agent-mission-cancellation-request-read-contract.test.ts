import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const source = readFileSync(
  join(import.meta.dir, "../src/lib/agents/request-agent-mission-cancellation.server.ts"),
  "utf8",
);

const decisionSource = readFileSync(
  join(import.meta.dir, "../src/lib/agents/decide-agent-mission-cancellation.server.ts"),
  "utf8",
);

describe("mission cancellation request persistence contract", () => {
  test("requires all eight snapshot reads and each result array before hashing", () => {
    expect(source).toContain("reads.length !== 8");
    expect(source).toContain("r.success !== true || !Array.isArray(r.results)");
    expect(source).not.toContain("if (reads.some(r => r.success !== true))");
  });

  test("rejects task rows whose tenant differs from the mission requester", () => {
    expect(source).toContain("taskRows.some(task => task.tenant_id !== requester.tenantId)");
    expect(decisionSource).toContain("taskRows.some(task => String(task.tenant_id)!==reviewer.tenantId)");
  });

  test("requires D1 success and one inserted request before reporting requested", () => {
    expect(source).toContain("result.success !== true || (result.meta?.changes ?? 0) !== 1");
  });
});
