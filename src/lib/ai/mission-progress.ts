import type { ValidatedMissionPlan } from "./mission-plan-contract";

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
  if (!plan.accepted || plan.executable !== false || !Array.isArray(plan.orderedSteps) ||
      plan.orderedSteps.length < 1 || plan.orderedSteps.length > 8) {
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
