import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const source = (path: string) => readFileSync(join(import.meta.dir, "..", path), "utf8");

describe("agent D1 batch-envelope confirmation contracts", () => {
  test("verifier and workload credential provisioning require both inserts and audit writes", () => {
    for (const path of [
      "src/lib/agents/provision-agent-verifier-credential.server.ts",
      "src/lib/agents/provision-agent-workload-credential.server.ts",
    ]) {
      const code = source(path);
      expect(code).toContain("results.length !== 2");
      expect(code).toContain("result.success !== true || (result.meta?.changes ?? 0) !== 1");
    }
  });

  test("lease heartbeat requires both state and event writes to be confirmed", () => {
    const code = source("src/lib/agents/heartbeat-agent-task-lease.server.ts");
    expect(code).toContain("batch.length !== 2");
    expect(code).toContain("batch.some(result => result.success !== true)");
    expect(code).toContain("batch.some(result => (result.meta?.changes ?? 0) !== 1)");
  });

  test("cancellation quiescence and task reconciliation writes require complete batches", () => {
    const quiescence = source("src/lib/agents/persist-agent-mission-cancellation-quiescence.server.ts");
    const reconciliation = source("src/lib/agents/persist-agent-task-reconciliation-evidence.server.ts");
    expect(quiescence).toContain("results.length!==2");
    expect(reconciliation).toContain("results.length !== 4");
  });

  test("cancellation quiescence reads require all ten result envelopes", () => {
    const code = source("src/lib/agents/read-agent-mission-cancellation-quiescence.server.ts");
    expect(code).toContain("reads.length!==10");
    expect(code).toContain("reads.some(r=>r.success!==true || !Array.isArray(r.results))");
  });

  test("mission cancellation finalization requires D1 success and one inserted row", () => {
    const code = source("src/lib/agents/finalize-agent-mission-cancellation.server.ts");
    expect(code).toContain("result.success!==true || (result.meta?.changes??0)!==1");
  });


  test("effect, task-review, dispatch and lease recovery require complete three-write batches", () => {
    const effectRecovery = source("src/lib/agents/recover-agent-effect-execution.server.ts");
    const taskReview = source("src/lib/agents/resolve-agent-task-review.server.ts");
    const dispatchRecovery = source("src/lib/agents/recover-expired-agent-dispatch.server.ts");
    const leaseRecovery = source("src/lib/agents/recover-expired-agent-task.server.ts");
    expect(effectRecovery).toContain("results.length===3");
    expect(taskReview).toContain("batch.length !== 6");
    expect(dispatchRecovery).toContain("batch.length!==4");
    expect(leaseRecovery).toContain("batch.length!==4");
  });


  test("dispatch, claim, start, commit, complete and fail transitions require exact batch sizes", () => {
    const expected: Array<[string,string]> = [
      ["src/lib/agents/dispatch-agent-task.server.ts", "batch.length !== 6"],
      ["src/lib/agents/claim-agent-task.server.ts", "batch.length !== 4"],
      ["src/lib/agents/start-agent-task.server.ts", "batch.length !== 2"],
      ["src/lib/agents/commit-verified-agent-effect.server.ts", "results.length !== 3"],
      ["src/lib/agents/complete-agent-task.server.ts", "batch.length !== 4"],
      ["src/lib/agents/fail-agent-task.server.ts", "batch.length !== 4"],
    ];
    for (const [path, predicate] of expected) expect(source(path)).toContain(predicate);
  });
});
