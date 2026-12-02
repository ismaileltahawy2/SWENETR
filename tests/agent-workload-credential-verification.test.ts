import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { verifyAgentWorkloadBearerCredential } from "../src/lib/agents/authenticate-agent-workload.server";

let sqlite: Database;
const migration = readFileSync(
  join(import.meta.dir, "../migrations/0185_agent_control_plane_identity_and_policy.sql"),
  "utf8",
);
const secret = new TextEncoder().encode("test-only-workload-secret-material-at-least-32-bytes");

function makeD1Adapter(database: Database): D1Database {
  return {
    prepare(sql: string) {
      let values: unknown[] = [];
      const query = {
        bind(...nextValues: unknown[]) {
          values = nextValues;
          return query;
        },
        async first<T>() {
          return (database.query(sql).get(...(values as never[])) as T | null) ?? null;
        },
      };
      return query;
    },
  } as unknown as D1Database;
}

function base64url(value: Uint8Array | string): string {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return Buffer.from(bytes).toString("base64url");
}

async function makeToken(overrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({
    iss: "swenetr-agent-issuer",
    aud: "swenetr-agent-runtime",
    sub: "workload:credential-test",
    agent_id: "agent:credential-test",
    credential_version: 1,
    iat: now,
    nbf: now - 1,
    exp: now + 120,
    jti: "credential-test-token-0001",
    ...overrides,
  }));
  const input = header + "." + claims;
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(input)));
  return input + "." + base64url(signature);
}

function seedWorkload() {
  sqlite.query(
    "INSERT INTO agent_registry (agent_id,agent_key,display_name,domain_key,purpose,agent_version,input_schema_version,output_schema_version,risk_ceiling) VALUES ('agent:credential-test','credential-test','Credential Test Agent','security','Test credential verification','1.0.0','v1','v1',1)",
  ).run();
  sqlite.query(
    "UPDATE agent_registry SET lifecycle_state='active',activated_at='2026-11-15T00:00:00Z' WHERE agent_id='agent:credential-test'",
  ).run();
  sqlite.query(
    "INSERT INTO agent_workload_identities (workload_id,agent_id,issuer,audience,credential_reference,credential_version,status,not_before_epoch_seconds,expires_at_epoch_seconds) VALUES ('workload:credential-test','agent:credential-test','swenetr-agent-issuer','swenetr-agent-runtime','secret-ref:credential-test:v1',1,'active',1,4102444800)",
  ).run();
}

const resolver = {
  async resolve(input: { workloadId: string; credentialReference: string; credentialVersion: number; agentId: string }) {
    expect(input).toEqual({
      workloadId: "workload:credential-test",
      agentId: "agent:credential-test",
      credentialReference: "secret-ref:credential-test:v1",
      credentialVersion: 1,
    });
    return secret.slice();
  },
};

beforeEach(() => {
  sqlite = new Database(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY);");
  sqlite.exec(migration);
  seedWorkload();
});

afterEach(() => sqlite.close());

describe("per-workload bearer credential verification", () => {
  test("derives the authenticated workload only after signature and registry checks", async () => {
    const token = await makeToken();
    const principal = await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite),
      "Bearer " + token,
      resolver,
      "swenetr-agent-issuer",
      "swenetr-agent-runtime",
    );
    expect(principal).toMatchObject({
      workloadId: "workload:credential-test",
      agentId: "agent:credential-test",
      authenticated: true,
    });
    expect(principal).toEqual({
      workloadId: "workload:credential-test",
      agentId: "agent:credential-test",
      authenticated: true,
    });
  });

  test("zeroes resolver-owned secret bytes immediately after importing the verification key", async () => {
    const token = await makeToken();
    const resolvedSecret = secret.slice();
    const principal = await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite),
      "Bearer " + token,
      { async resolve() { return resolvedSecret; } },
      "swenetr-agent-issuer",
      "swenetr-agent-runtime",
    );
    expect(principal?.authenticated).toBe(true);
    expect(resolvedSecret.every((byte) => byte === 0)).toBe(true);
  });

  test("rejects a modified signature", async () => {
    const token = await makeToken();
    const parts = token.split(".");
    const firstSignatureChar = parts[2][0];
    parts[2] = (firstSignatureChar === "A" ? "B" : "A") + parts[2].slice(1);
    const altered = parts.join(".");
    const principal = await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + altered, resolver,
      "swenetr-agent-issuer", "swenetr-agent-runtime",
    );
    expect(principal).toBeNull();
  });

  test("rejects a credential version that is no longer current", async () => {
    const token = await makeToken({ credential_version: 2 });
    const principal = await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + token, resolver,
      "swenetr-agent-issuer", "swenetr-agent-runtime",
    );
    expect(principal).toBeNull();
  });

  test("rejects a revoked workload before resolving any secret", async () => {
    sqlite.query(
      "UPDATE agent_workload_identities SET status='revoked',revoked_at_epoch_seconds=2000000000 WHERE workload_id='workload:credential-test'",
    ).run();
    let resolved = false;
    const principal = await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + await makeToken(),
      { async resolve() { resolved = true; return secret; } },
      "swenetr-agent-issuer", "swenetr-agent-runtime",
    );
    expect(principal).toBeNull();
    expect(resolved).toBe(false);
  });

  test("rejects wrong issuer, audience and excessive token lifetime", async () => {
    const wrongIssuer = await makeToken({ iss: "other-issuer" });
    const wrongAudience = await makeToken({ aud: "other-runtime" });
    const longLived = await makeToken({ exp: Math.floor(Date.now() / 1000) + 301 });
    const expired = await makeToken({ exp: Math.floor(Date.now() / 1000) - 1 });
    for (const token of [wrongIssuer, wrongAudience, longLived, expired]) {
      const principal = await verifyAgentWorkloadBearerCredential(
        makeD1Adapter(sqlite), "Bearer " + token, resolver,
        "swenetr-agent-issuer", "swenetr-agent-runtime",
      );
      expect(principal).toBeNull();
    }
  });

  test("fails closed when secret resolution is missing or too short", async () => {
    const token = await makeToken();
    const unavailable = await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + token,
      { async resolve() { return null; } },
      "swenetr-agent-issuer", "swenetr-agent-runtime",
    );
    const weakSecretBytes = new Uint8Array(16).fill(7);
    const weakSecret = await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + token,
      { async resolve() { return weakSecretBytes; } },
      "swenetr-agent-issuer", "swenetr-agent-runtime",
    );
    expect(weakSecretBytes.every((byte) => byte === 0)).toBe(true);
    expect(unavailable).toBeNull();
    expect(weakSecret).toBeNull();
    const resolverFailure = await verifyAgentWorkloadBearerCredential(
      makeD1Adapter(sqlite), "Bearer " + token,
      { async resolve() { throw new Error("secret store unavailable"); } },
      "swenetr-agent-issuer", "swenetr-agent-runtime",
    );
    expect(resolverFailure).toBeNull();
  });
});
