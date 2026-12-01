import type { ValidatedMissionPlan } from "./mission-plan-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

export const AI_MISSION_STEP_STATES = [
  "pending", "running", "succeeded", "failed", "cancelled", "blocked",
] as const;
export type AiMissionStepState = (typeof AI_MISSION_STEP_STATES)[number];

export type AiMissionProgress = {
  accepted: true;
  executable: false;
  outcome: "ready" | "running" | "succeeded" | "failed" | "cancelled" | "partial";
  states: Record<string, AiMissionStepState>;
  readyForAuthorization: string[];
  activeStepIds: string[];
  completedStepIds: string[];
  blockedStepIds: string[];
};

/**
 * Pure scheduler/progress projection. It never creates tasks or dispatches work.
 * A ready step is only eligible for a separate authorization decision.
 */
export function deriveAiMissionProgress(
  plan: ValidatedMissionPlan,
  snapshot: unknown,
  maxConcurrency = 2,
): AiMissionProgress | { accepted: false; executable: false; reason:
  "invalid_plan" | "invalid_snapshot" | "invalid_concurrency" } {
  plan = snapshotPlainData(plan) as ValidatedMissionPlan;
  snapshot = snapshotPlainData(snapshot);
  if (!plan || typeof plan !== "object" || plan.accepted !== true ||
      plan.executable !== false || typeof plan.goal !== "string" ||
      !Array.isArray(plan.orderedSteps) ||
      plan.orderedSteps.length < 1 || plan.orderedSteps.length > 8) {
    return { accepted: false, executable: false, reason: "invalid_plan" };
  }
  const planIds = new Set<string>();
  for (const step of plan.orderedSteps) {
    if (!step || typeof step !== "object" ||
        typeof step.stepId !== "string" || !/^[a-z][a-z0-9_-]{0,47}$/.test(step.stepId) ||
        planIds.has(step.stepId) || typeof step.capabilityId !== "string" ||
        !step.capabilityId.trim() || typeof step.assignedAgentId !== "string" ||
        !step.assignedAgentId.trim() || !Array.isArray(step.dependsOn) ||
        step.dependsOn.some((id) => typeof id !== "string")) {
      return { accepted: false, executable: false, reason: "invalid_plan" };
    }
    planIds.add(step.stepId);
  }
  for (const step of plan.orderedSteps) {
    if (new Set(step.dependsOn).size !== step.dependsOn.length ||
        step.dependsOn.includes(step.stepId) ||
        step.dependsOn.some((dependency) => !planIds.has(dependency))) {
      return { accepted: false, executable: false, reason: "invalid_plan" };
    }
  }
  // Reject forged cyclic graphs even if a caller bypasses the plan validator.
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const byId = new Map(plan.orderedSteps.map((step) => [step.stepId, step]));
  const hasCycle = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dependency of byId.get(id)!.dependsOn) {
      if (hasCycle(dependency)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  if (plan.orderedSteps.some((step) => hasCycle(step.stepId))) {
    return { accepted: false, executable: false, reason: "invalid_plan" };
  }
  if (!Number.isSafeInteger(maxConcurrency) || maxConcurrency < 1 || maxConcurrency > 3) {
    return { accepted: false, executable: false, reason: "invalid_concurrency" };
  }
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return { accepted: false, executable: false, reason: "invalid_snapshot" };
  }

  const entries = Object.entries(snapshot as Record<string, unknown>);
  const stepIds = plan.orderedSteps.map((step) => step.stepId);
  const known = new Set(stepIds);
  if (new Set(stepIds).size !== stepIds.length || entries.length !== stepIds.length ||
      entries.some(([id, state]) => !known.has(id) ||
        typeof state !== "string" || !(AI_MISSION_STEP_STATES as readonly string[]).includes(state))) {
    return { accepted: false, executable: false, reason: "invalid_snapshot" };
  }

  const states = Object.fromEntries(entries) as Record<string, AiMissionStepState>;

  // A running or succeeded step proves that its prerequisites completed first.
  // Enforce this in the shared scheduler as well as the persisted lifecycle
  // projection so callers cannot bypass dependency ordering with a forged
  // state snapshot.
  for (const step of plan.orderedSteps) {
    if ((states[step.stepId] === "running" || states[step.stepId] === "succeeded") &&
        step.dependsOn.some((dependency) => states[dependency] !== "succeeded")) {
      return { accepted: false, executable: false, reason: "invalid_snapshot" };
    }
  }

  const activeStepIds = stepIds.filter((id) => states[id] === "running");
  if (activeStepIds.length > maxConcurrency) {
    return { accepted: false, executable: false, reason: "invalid_snapshot" };
  }

  // A dependent step is blocked transitively when any prerequisite cannot succeed.
  let changed = true;
  while (changed) {
    changed = false;
    for (const step of plan.orderedSteps) {
      if (states[step.stepId] !== "pending") continue;
      if (step.dependsOn.some((dependency) =>
        ["failed", "cancelled", "blocked"].includes(states[dependency]))) {
        states[step.stepId] = "blocked";
        changed = true;
      }
    }
  }

  const slots = Math.max(0, maxConcurrency - activeStepIds.length);
  const readyForAuthorization = plan.orderedSteps
    .filter((step) => states[step.stepId] === "pending" &&
      step.dependsOn.every((dependency) => states[dependency] === "succeeded"))
    .slice(0, slots)
    .map((step) => step.stepId);
  const completedStepIds = stepIds.filter((id) => states[id] === "succeeded");
  const blockedStepIds = stepIds.filter((id) => states[id] === "blocked");
  const terminal = stepIds.every((id) =>
    ["succeeded", "failed", "cancelled", "blocked"].includes(states[id]));
  const failures = stepIds.filter((id) =>
    ["failed", "cancelled", "blocked"].includes(states[id])).length;

  let outcome: AiMissionProgress["outcome"];
  if (!terminal) outcome = activeStepIds.length > 0 ? "running" :
    readyForAuthorization.length > 0 ? "ready" : "running";
  else if (failures === 0) outcome = "succeeded";
  else if (completedStepIds.length > 0) outcome = "partial";
  else if (completedStepIds.length === 0 &&
    stepIds.some((id) => states[id] === "cancelled") &&
    stepIds.every((id) => ["cancelled", "blocked"].includes(states[id]))) outcome = "cancelled";
  else outcome = "failed";

  return {
    accepted: true,
    executable: false,
    outcome,
    states,
    readyForAuthorization,
    activeStepIds,
    completedStepIds,
    blockedStepIds,
  };
}
