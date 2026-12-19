import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const source = readFileSync(
  join(import.meta.dir, "../src/lib/agents/record-agent-effect-verification-evidence.server.ts"),
  "utf8",
);

const commitSource = readFileSync(
  join(import.meta.dir, "../src/lib/agents/commit-verified-agent-effect.server.ts"),
  "utf8",
);

describe("independent verification evidence persistence contract", () => {
  test("contains verifier, crypto, D1 read and persistence failures before reporting evidence", () => {
    const functionStart = source.indexOf("export async function recordAgentEffectVerificationEvidence(");
    const boundary = source.indexOf("try {", functionStart);
    const outerCatch = source.lastIndexOf('return {status:"conflict"};');
    expect(functionStart).toBeGreaterThanOrEqual(0);
    expect(boundary).toBeGreaterThan(functionStart);
    expect(outerCatch).toBeGreaterThan(boundary);
    for (const operation of [
      "await verifyAgentVerifierBearerCredential(",
      "await db.prepare(",
      "await sha256Hex(row.payload_json)",
      "adapter.readOnlyLookup(",
      "adapter.evaluatePostcondition(",
      "crypto.randomUUID()",
      ").run();",
    ]) {
      const position = source.indexOf(operation, functionStart);
      expect(position).toBeGreaterThan(boundary);
      expect(position).toBeLessThan(outerCatch);
    }
    expect(source.slice(outerCatch)).toContain('return {status:"conflict"};');
  });

  test("does not report evidence recorded unless D1 confirms the insert", () => {
    expect(source).toContain("if(result.success!==true || (result.meta?.changes??0)!==1)");
    expect(source).toContain("if(result.success!==true || (result.meta?.changes??0)!==1) return {status:\"conflict\"};");
  });
  test("verified effect finalization converts unexpected read, digest, batch and reconciliation failures to conflict", () => {
    const wrapper = commitSource.indexOf("export async function commitVerifiedAgentEffect(");
    const internal = commitSource.indexOf("async function commitVerifiedAgentEffectInternal(");
    expect(wrapper).toBeGreaterThanOrEqual(0);
    expect(internal).toBeGreaterThan(wrapper);
    expect(commitSource.slice(wrapper, internal)).toContain("return await commitVerifiedAgentEffectInternal(db, principal, input);");
    expect(commitSource.slice(wrapper, internal)).toContain('return { status: "conflict" };');
    for (const operation of [
      "await db.prepare(",
      "await crypto.subtle.digest(",
      "await db.batch([",
      "const current = await db.prepare(",
    ]) {
      expect(commitSource.indexOf(operation, internal)).toBeGreaterThan(internal);
    }
  });

});
