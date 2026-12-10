import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const source = readFileSync(
  join(import.meta.dir, "../src/lib/agents/authorize-capability.server.ts"),
  "utf8",
);

describe("agent capability authorization persistence contract", () => {
  test("requires confirmed denial audit writes before returning a denial", () => {
    expect(source.split("audit.success !== true || (audit.meta?.changes ?? 0) !== 1").length - 1).toBe(2);
    expect(source).toContain("Capability denial audit was not confirmed by D1.");
    expect(source).toContain("Inactive workload denial audit was not confirmed by D1.");
  });

  test("requires both policy decision and audit inserts to be confirmed before returning authorization", () => {
    expect(source).toContain("if (!Array.isArray(persisted) || persisted.length !== 2");
    expect(source).toContain("persisted.some(write => write.success !== true || (write.meta?.changes ?? 0) !== 1)");
    expect(source).toContain("Agent policy decision and audit persistence were not confirmed by D1.");
  });
});
