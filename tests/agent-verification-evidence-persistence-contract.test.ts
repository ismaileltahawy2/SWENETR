import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const source = readFileSync(
  join(import.meta.dir, "../src/lib/agents/record-agent-effect-verification-evidence.server.ts"),
  "utf8",
);

describe("independent verification evidence persistence contract", () => {
  test("does not report evidence recorded unless D1 confirms the insert", () => {
    expect(source).toContain("if(result.success!==true || (result.meta?.changes??0)!==1)");
    expect(source).toContain("if(result.success!==true || (result.meta?.changes??0)!==1) return {status:\"conflict\"};");
  });
});
