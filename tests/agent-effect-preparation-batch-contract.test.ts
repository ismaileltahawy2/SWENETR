import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const source = readFileSync(
  join(import.meta.dir, "../src/lib/agents/prepare-agent-effect.server.ts"),
  "utf8",
);

describe("agent effect preparation D1 batch contract", () => {
  test("requires all three statements and both mandatory persisted rows", () => {
    expect(source).toContain("if (!Array.isArray(batch) || batch.length !== 3");
    expect(source).toContain("(batch[0]?.meta?.changes ?? 0) !== 1");
    expect(source).toContain("(batch[1]?.meta?.changes ?? 0) !== 1");
    expect(source).toContain("batch.some(result => result.success !== true)");
  });
});
