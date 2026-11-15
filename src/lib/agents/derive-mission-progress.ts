/**
 * Read-model aggregation for persisted mission task states.
 * This function is pure: it does not mutate mission/task rows or infer success
 * from missing records.
 */

export type MissionTaskStatus =
  | "queued" | "policy_checked" | "dispatched" | "claimed" | "running"
  | "succeeded" | "failed" | "denied" | "expired" | "cancelled"
  | "abstained" | "needs_human_review";

export type MissionAggregateStatus =
  | "planning" | "ready" | "running" | "needs_human_review"
  | "succeeded" | "failed" | "cancelled" | "abstained";

export interface MissionProgressTask {
  readonly taskKey: string;
  readonly status: MissionTaskStatus;
  readonly dependsOn: readonly string[];
  readonly notBeforeEpochSeconds: number;
  readonly deadlineEpochSeconds?: number;
}

export interface MissionProgress {
  readonly status: MissionAggregateStatus;
  readonly totalTasks: number;
  readonly completedTasks: number;
  readonly successfulTasks: number;
  readonly failedTasks: number;
  readonly blockedTaskKeys: readonly string[];
  readonly eligibleTaskKeys: readonly string[];
  readonly dispatchableTaskKeys: readonly string[];
  readonly partialCompletion: boolean;
  readonly counts: Readonly<Record<MissionTaskStatus, number>>;
}

const terminal = new Set<MissionTaskStatus>([
  "succeeded", "failed", "denied", "expired", "cancelled", "abstained",
]);
const active = new Set<MissionTaskStatus>(["dispatched", "claimed", "running"]);

export function deriveMissionProgress(
  tasks: readonly MissionProgressTask[],
  nowEpochSeconds: number,
): MissionProgress {
  if (!Number.isSafeInteger(nowEpochSeconds) || nowEpochSeconds < 0) {
    throw new TypeError("nowEpochSeconds must be a non-negative safe integer");
  }
  const statuses: MissionTaskStatus[] = [
    "queued", "policy_checked", "dispatched", "claimed", "running",
    "succeeded", "failed", "denied", "expired", "cancelled",
    "abstained", "needs_human_review",
  ];
  const counts = Object.fromEntries(statuses.map(status => [status, 0])) as Record<MissionTaskStatus, number>;
  const byKey = new Map<string, MissionProgressTask>();
  for (const task of tasks) {
    if (!task || typeof task.taskKey !== "string" || task.taskKey.trim() === "" ||
        byKey.has(task.taskKey) || !statuses.includes(task.status) ||
        !Array.isArray(task.dependsOn) ||
        !Number.isSafeInteger(task.notBeforeEpochSeconds) || task.notBeforeEpochSeconds < 0 ||
        (task.deadlineEpochSeconds !== undefined &&
          (!Number.isSafeInteger(task.deadlineEpochSeconds) || task.deadlineEpochSeconds <= task.notBeforeEpochSeconds))) {
      throw new TypeError("Mission task progress contains an invalid or duplicate task record");
    }
    byKey.set(task.taskKey, task);
    counts[task.status] += 1;
  }
  for (const task of tasks) {
    if (new Set(task.dependsOn).size !== task.dependsOn.length ||
        task.dependsOn.some(key => !byKey.has(key) || key === task.taskKey)) {
      throw new TypeError("Mission task progress contains an invalid dependency reference");
    }
  }

  const blockedTaskKeys: string[] = [];
  const eligibleTaskKeys: string[] = [];
  const dispatchableTaskKeys: string[] = [];
  for (const task of tasks) {
    const dependenciesSucceeded = task.dependsOn.every(key => byKey.get(key)!.status === "succeeded");
    if (!terminal.has(task.status) && !dependenciesSucceeded) blockedTaskKeys.push(task.taskKey);
    const withinWindow = task.notBeforeEpochSeconds <= nowEpochSeconds &&
      (task.deadlineEpochSeconds === undefined || nowEpochSeconds < task.deadlineEpochSeconds);
    if (task.status === "queued" && dependenciesSucceeded && withinWindow) eligibleTaskKeys.push(task.taskKey);
    if (task.status === "policy_checked" && dependenciesSucceeded && withinWindow) dispatchableTaskKeys.push(task.taskKey);
  }

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter(task => terminal.has(task.status)).length;
  const successfulTasks = counts.succeeded;
  const failedTasks = counts.failed + counts.denied + counts.expired;
  const blockedByTerminalDependency = tasks.some(task =>
    !terminal.has(task.status) && task.dependsOn.some(key => {
      const dependencyStatus = byKey.get(key)!.status;
      return terminal.has(dependencyStatus) && dependencyStatus !== "succeeded";
    }),
  );
  let status: MissionAggregateStatus;
  if (totalTasks === 0) status = "planning";
  else if (counts.needs_human_review > 0 || blockedByTerminalDependency) status = "needs_human_review";
  else if (tasks.some(task => active.has(task.status))) status = "running";
  else if (completedTasks < totalTasks) status = "ready";
  else if (successfulTasks === totalTasks) status = "succeeded";
  else if (counts.cancelled === totalTasks) status = "cancelled";
  else if (counts.abstained === totalTasks) status = "abstained";
  else status = "failed";

  return {
    status,
    totalTasks,
    completedTasks,
    successfulTasks,
    failedTasks,
    blockedTaskKeys: blockedTaskKeys.sort(),
    eligibleTaskKeys: eligibleTaskKeys.sort(),
    dispatchableTaskKeys: dispatchableTaskKeys.sort(),
    partialCompletion: successfulTasks > 0 && successfulTasks < totalTasks,
    counts,
  };
}
