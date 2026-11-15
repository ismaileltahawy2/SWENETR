import { describe, expect, test } from "bun:test";
import { deriveMissionProgress, type MissionProgressTask } from "../src/lib/agents/derive-mission-progress";

const task = (
  taskKey: string,
  status: MissionProgressTask["status"],
  dependsOn: string[] = [],
): MissionProgressTask => ({
  taskKey, status, dependsOn, notBeforeEpochSeconds: 100, deadlineEpochSeconds: 500,
});

describe("mission progress aggregation", () => {
  test("derives ready and dispatchable work only after prerequisites succeed", () => {
    const progress = deriveMissionProgress([
      task("source", "succeeded"),
      task("transform", "queued", ["source"]),
      task("publish", "policy_checked", ["transform"]),
      task("blocked", "queued", ["missing-is-not-allowed"]),
    ].slice(0, 3), 200);
    expect(progress.status).toBe("ready");
    expect(progress.completedTasks).toBe(1);
    expect(progress.eligibleTaskKeys).toEqual(["transform"]);
    expect(progress.dispatchableTaskKeys).toEqual([]);
    expect(progress.blockedTaskKeys).toEqual(["publish"]);
  });

  test("escalates queued descendants when a prerequisite reaches an unsuccessful terminal state", () => {
    const progress = deriveMissionProgress([
      task("source", "failed"),
      task("dependent", "queued", ["source"]),
    ], 200);
    expect(progress.status).toBe("needs_human_review");
    expect(progress.blockedTaskKeys).toEqual(["dependent"]);
    expect(progress.eligibleTaskKeys).toEqual([]);
  });

  test("aggregates active execution and escalates unknown outcomes", () => {
    expect(deriveMissionProgress([
      task("a", "succeeded"), task("b", "running"),
    ], 200).status).toBe("running");
    expect(deriveMissionProgress([
      task("a", "succeeded"), task("b", "needs_human_review"),
    ], 200).status).toBe("needs_human_review");
  });

  test("marks mixed terminal outcomes as failed with explicit partial completion", () => {
    const progress = deriveMissionProgress([
      task("a", "succeeded"), task("b", "failed"), task("c", "cancelled"),
    ], 200);
    expect(progress.status).toBe("failed");
    expect(progress.partialCompletion).toBe(true);
    expect(progress.successfulTasks).toBe(1);
    expect(progress.failedTasks).toBe(1);
    expect(progress.completedTasks).toBe(3);
  });

  test("distinguishes all-success, all-cancelled, all-abstained and empty missions", () => {
    expect(deriveMissionProgress([task("a", "succeeded")], 200).status).toBe("succeeded");
    expect(deriveMissionProgress([task("a", "cancelled")], 200).status).toBe("cancelled");
    expect(deriveMissionProgress([task("a", "abstained")], 200).status).toBe("abstained");
    expect(deriveMissionProgress([], 200).status).toBe("planning");
  });

  test("respects not-before and deadline windows and rejects malformed read models", () => {
    const later = { ...task("later", "queued"), notBeforeEpochSeconds: 300 };
    const expired = { ...task("expired", "queued"), deadlineEpochSeconds: 150 };
    const progress = deriveMissionProgress([later, expired], 200);
    expect(progress.eligibleTaskKeys).toEqual([]);
    expect(() => deriveMissionProgress([task("dup", "queued"), task("dup", "queued")], 200)).toThrow();
    expect(() => deriveMissionProgress([task("a", "queued", ["missing"])], 200)).toThrow();
  });
});
