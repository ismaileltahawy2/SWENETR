import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { runScheduledMissionRecovery } from "../src/lib/agents/run-scheduled-mission-recovery.server";

function databaseReturning(result: { success: boolean; results?: unknown }) {
  return {
    prepare() {
      return {
        bind() {
          return {
            async all() {
              return result;
            },
            async first() {
              return { pending: 0 };
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

describe("scheduled mission recovery candidate selection", () => {
  test("fails closed when D1 reports an unsuccessful candidate read", async () => {
    const db = databaseReturning({ success: false, results: [] });
    await expect(runScheduledMissionRecovery(db)).rejects.toThrow(
      "Scheduled mission recovery candidate selection was not confirmed by D1.",
    );
  });

  test("accepts a confirmed empty candidate result as a genuine no-op", async () => {
    const db = databaseReturning({ success: true, results: [] });
    await expect(runScheduledMissionRecovery(db)).resolves.toEqual({
      examined: 0,
      dispatchesExpired: 0,
      leasesExpired: 0,
      tasksQuarantinedForReview: 0,
      conflicts: 0,
      aggregateSyncPending: 0,
      aggregateQueueExamined: 0,
      aggregateQueueReconciled: 0,
      aggregateQueueConflicts: 0,
      aggregateQueuePending: 0,
      tenantsExamined: 0,
    });
  });

  test("rejects a successful response without a results array", async () => {
    const db = databaseReturning({ success: true, results: null });
    await expect(runScheduledMissionRecovery(db)).rejects.toThrow(
      "Scheduled mission recovery candidate selection was not confirmed by D1.",
    );
  });
});
