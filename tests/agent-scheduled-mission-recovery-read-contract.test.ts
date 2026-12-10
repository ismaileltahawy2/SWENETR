import type { D1Database } from "@cloudflare/workers-types";
import { describe, expect, test } from "bun:test";
import { runScheduledMissionRecovery } from "../src/lib/agents/run-scheduled-mission-recovery.server";

function selectionDatabase(result: { success: boolean; results: unknown[] }): D1Database {
  const statement = {
    bind() { return statement; },
    async all<T>() { return result as { success: boolean; results: T[] }; },
  };
  return { prepare() { return statement; } } as unknown as D1Database;
}

describe("scheduled mission recovery D1 read boundary", () => {
  test("fails closed when D1 does not confirm candidate selection", async () => {
    await expect(runScheduledMissionRecovery(
      selectionDatabase({ success: false, results: [] }),
    )).rejects.toThrow("candidate selection was not confirmed by D1");
  });

  test("reports an empty pass only after D1 confirms an empty candidate set", async () => {
    await expect(runScheduledMissionRecovery(
      selectionDatabase({ success: true, results: [] }),
    )).resolves.toEqual({
      examined: 0,
      dispatchesExpired: 0,
      leasesExpired: 0,
      tasksQuarantinedForReview: 0,
      conflicts: 0,
      tenantsExamined: 0,
    });
  });
});
