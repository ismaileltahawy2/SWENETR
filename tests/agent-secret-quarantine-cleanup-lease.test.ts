import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { afterEach, describe, expect, test } from "bun:test";
import {
  claimAgentSecretQuarantineCleanupLease,
  releaseAgentSecretQuarantineCleanupLease,
} from "../src/lib/agents/agent-secret-quarantine-cleanup-lease.server";

describe("agent secret quarantine cleanup leases", () => {
  let db: Database | undefined;
  afterEach(() => { db?.close(); db = undefined; });

  test("serializes concurrent claims, expires abandoned leases, and fences stale releases", async () => {
    db = new Database(":memory:");
    db.exec(readFileSync(join(import.meta.dir, "../migrations/0244_agent_secret_quarantine_cleanup_leases.sql"), "utf8"));
    const adapter = {
      prepare(sql: string) {
        let values: unknown[] = [];
        const statement = {
          bind(...next: unknown[]) { values = next; return statement; },
          async run() {
            const result = db!.query(sql).run(...(values as never[]));
            return { success: true, meta: { changes: result.changes } };
          },
        };
        return statement;
      },
    } as unknown as D1Database;

    const first = await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",nowEpochSeconds:100,
    });
    expect(typeof first).toBe("string");
    const competing = await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",nowEpochSeconds:101,
    });
    expect(competing).toBeNull();

    const expiredReplacement = await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",nowEpochSeconds:221,
    });
    expect(typeof expiredReplacement).toBe("string");
    expect(expiredReplacement).not.toBe(first);

    expect(await releaseAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",leaseToken:first!,
    })).toBe(false);
    expect(await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",nowEpochSeconds:222,
    })).toBeNull();
    expect(await releaseAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",leaseToken:expiredReplacement!,
    })).toBe(true);
    expect(await claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"workload",credentialReference:"secret:lease-fixture",nowEpochSeconds:223,
    })).toEqual(expect.any(String));
  });

  test("rejects invalid lease durations and timestamps", async () => {
    db = new Database(":memory:");
    db.exec(readFileSync(join(import.meta.dir, "../migrations/0244_agent_secret_quarantine_cleanup_leases.sql"), "utf8"));
    const adapter = { prepare() { throw new Error("must validate before database access"); } } as unknown as D1Database;
    await expect(claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"verifier",credentialReference:"secret:invalid",nowEpochSeconds:10,leaseDurationSeconds:1,
    })).rejects.toThrow(/Invalid agent secret quarantine cleanup lease input/);
    await expect(claimAgentSecretQuarantineCleanupLease(adapter, {
      secretKind:"verifier",credentialReference:"secret:invalid",nowEpochSeconds:-1,
    })).rejects.toThrow(/Invalid agent secret quarantine cleanup lease input/);
  });
});
