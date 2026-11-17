import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { revokeAgentWorkloadCredential } from "../src/lib/agents/revoke-agent-workload-credential.server";
import { revokeAgentVerifierCredential } from "../src/lib/agents/revoke-agent-verifier-credential.server";

function makeBusyLeaseDb(family: "workload" | "verifier"): D1Database {
  const reference = family === "workload" ? "secret:workload:busy" : "secret:verifier:busy";
  const statement = (sql: string) => {
    let values: unknown[] = [];
    const query = {
      bind(...next: unknown[]) { values = next; return query; },
      async first<T>() {
        let row: unknown = null;
        if (sql.includes("FROM agent_workload_identities")) {
          row = { credential_reference: reference, agent_id: "agent:busy", credential_version: 1, status: "revoked" };
        } else if (sql.includes("FROM agent_verifier_credentials")) {
          row = { credential_reference: reference, status: "revoked" };
        } else if (sql.includes("FROM agent_workload_secret_quarantine")) {
          row = { status: "pending" };
        } else if (sql.includes("FROM agent_verifier_secret_quarantine")) {
          row = {
            verifier_id: "verifier:busy", verifier_version: "1.0.0",
            credential_version: 1, reason_code: "revocation_cleanup_failed", status: "pending",
          };
        }
        return row as T | null;
      },
      async run() {
        if (sql.includes("agent_secret_quarantine_cleanup_leases")) {
          return { success: true, meta: { changes: 0 } };
        }
        throw new Error("Unexpected database write in busy-lease fixture");
      },
    };
    return query;
  };
  return { prepare: statement } as unknown as D1Database;
}

describe("revocation respects an active quarantine cleanup lease", () => {
  test("workload revocation must not bypass a busy cleanup lease with a direct delete", async () => {
    let deleteCalls = 0;
    const store = { async delete() { deleteCalls += 1; } };
    await expect(revokeAgentWorkloadCredential(
      makeBusyLeaseDb("workload"), store, {
        workloadId: "workload:busy",
        actorUserId: "owner:test",
        reasonCode: "credential_rotated",
        idempotencyKey: "workload-busy-lease-test-0001",
        nowEpochSeconds: 100,
      },
    )).rejects.toThrow(/cleanup.*progress|in_progress/i);
    expect(deleteCalls).toBe(0);
  });

  test("verifier revocation must not report completion while cleanup lease is busy", async () => {
    let deleteCalls = 0;
    const store = { async delete() { deleteCalls += 1; } };
    await expect(revokeAgentVerifierCredential(
      makeBusyLeaseDb("verifier"), store, {
        verifierId: "verifier:busy",
        verifierVersion: "1.0.0",
        credentialVersion: 1,
        actorUserId: "owner:test",
        reasonCode: "credential_rotated",
        idempotencyKey: "verifier-busy-lease-test-0001",
        nowEpochSeconds: 100,
      },
    )).rejects.toThrow(/cleanup.*progress|in_progress/i);
    expect(deleteCalls).toBe(0);
  });
});
