import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const source = readFileSync(
  join(import.meta.dir, "../src/lib/agents/prepare-agent-effect.server.ts"),
  "utf8",
);

describe("agent effect preparation D1 batch contract", () => {
  test("contains crypto, D1 read and statement-preparation failures before reporting a prepared effect", () => {
    const boundary = source.indexOf("  try {");
    const catchResult = source.lastIndexOf('return { status: "conflict" };');
    expect(boundary).toBeGreaterThanOrEqual(0);
    expect(catchResult).toBeGreaterThan(boundary);
    for (const operation of [
      "canonicalMissionJson(input.payload)",
      "await sha256Hex(payloadJson)",
      "await sha256Hex(input.leaseToken)",
      "await db.prepare(",
      "crypto.randomUUID()",
      "await db.batch([",
    ]) {
      const position = source.indexOf(operation);
      expect(position).toBeGreaterThan(boundary);
      expect(position).toBeLessThan(catchResult);
    }
    expect(source.slice(catchResult)).toContain('return { status: "conflict" };');
  });

  test("requires all three statements and both mandatory persisted rows", () => {
    expect(source).toContain("if (!Array.isArray(batch) || batch.length !== 3");
    expect(source).toContain("(batch[0]?.meta?.changes ?? 0) !== 1");
    expect(source).toContain("(batch[1]?.meta?.changes ?? 0) !== 1");
    expect(source).toContain("batch.some(result => result.success !== true)");
  });
});
