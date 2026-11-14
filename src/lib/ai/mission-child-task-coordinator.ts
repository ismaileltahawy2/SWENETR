import type { D1Database } from "@cloudflare/workers-types";
import type { AiTaskAuthorizationContext } from "./task-authorization";
import type { ValidatedMissionPlan } from "./mission-plan-contract";
import { deriveAiMissionProgress, type AiMissionStepState } from "./mission-progress";
import { snapshotPlainData } from "./plain-data-snapshot";
import {
  persistAiMissionChildTask,
  type PersistMissionChildTaskResult,
} from "./mission-child-task-ledger";

type Database = Pick<D1Database, "prepare" | "batch">;

export type MissionChildPersistenceCandidate = {
  stepId: string;
  childTask: unknown;
  authorizationContext: AiTaskAuthorizationContext;
};

export type MissionChildBatchResult =
  | { accepted: true; executable: false; selectedStepIds: string[];
      persistence: {
        outcome: "none_selected" | "complete" | "partial" | "none_persisted";
        selectedCount: number;
        persistedStepIds: string[];
        failedStepIds: string[];
      };
      results: Array<{ stepId: string; result: PersistMissionChildTaskResult }> }
  | { accepted: false; executable: false; reason:
      "invalid_plan_or_snapshot" | "duplicate_candidate" | "candidate_not_ready" };

/**
 * Persists only the bounded set of dependency-ready child tasks. This is a
 * persistence coordinator, not a dispatcher: newly created children remain
 * queued and every child passes the independent authorization boundary.
 *
 * The caller supplies a fresh ledger-derived state snapshot and session-bound
 * candidates. It must not construct either from model output.
 */
export async function persistReadyMissionChildren(input: {
  db: Database;
  parentTask: unknown;
  plan: ValidatedMissionPlan;
  states: Record<string, AiMissionStepState>;
  candidates: MissionChildPersistenceCandidate[];
  now: string;
  maxConcurrency?: number;
}): Promise<MissionChildBatchResult> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { accepted: false, executable: false, reason: "invalid_plan_or_snapshot" };
  }
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const allowed = new Set([
    "db", "parentTask", "plan", "states", "candidates", "now", "maxConcurrency",
  ]);
  if (Reflect.ownKeys(input).some((key) =>
    typeof key !== "string" || !allowed.has(key) ||
    !("value" in (descriptors[key] ?? {}))
  )) {
    return { accepted: false, executable: false, reason: "invalid_plan_or_snapshot" };
  }
  const read = (key: string) => descriptors[key]?.value;
  const db = read("db") as Database;
  if (!db || typeof db.prepare !== "function" || typeof db.batch !== "function") {
    return { accepted: false, executable: false, reason: "invalid_plan_or_snapshot" };
  }
  const safePayload = snapshotPlainData({
    parentTask: read("parentTask"),
    plan: read("plan"),
    states: read("states"),
    candidates: read("candidates"),
    now: read("now"),
    ...(read("maxConcurrency") === undefined ? {} : { maxConcurrency: read("maxConcurrency") }),
  });
  if (!safePayload || typeof safePayload !== "object" || Array.isArray(safePayload)) {
    return { accepted: false, executable: false, reason: "invalid_plan_or_snapshot" };
  }
  const request = { ...(safePayload as object), db } as typeof input;
  const progress = deriveAiMissionProgress(
    request.plan,
    request.states,
    request.maxConcurrency ?? 2,
  );
  if (!progress.accepted) {
    return { accepted: false, executable: false, reason: "invalid_plan_or_snapshot" };
  }

  if (!Array.isArray(request.candidates) || request.candidates.length > 8) {
    return { accepted: false, executable: false, reason: "invalid_plan_or_snapshot" };
  }

  const candidateByStep = new Map<string, MissionChildPersistenceCandidate>();
  for (const candidate of request.candidates) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate) ||
        typeof candidate.stepId !== "string" || !/^[a-z][a-z0-9_-]{0,47}$/.test(candidate.stepId)) {
      return { accepted: false, executable: false, reason: "invalid_plan_or_snapshot" };
    }
    if (candidateByStep.has(candidate.stepId)) {
      return { accepted: false, executable: false, reason: "duplicate_candidate" };
    }
    candidateByStep.set(candidate.stepId, candidate);
  }

  const ready = new Set(progress.readyForAuthorization);
  if ([...candidateByStep.keys()].some((stepId) => !ready.has(stepId))) {
    return { accepted: false, executable: false, reason: "candidate_not_ready" };
  }

  const selectedStepIds = progress.readyForAuthorization
    .filter((stepId) => candidateByStep.has(stepId));
  const results: Array<{ stepId: string; result: PersistMissionChildTaskResult }> = [];

  // Sequential commits avoid races between candidates and preserve deterministic
  // audit ordering. Each insert remains independently atomic at the database.
  for (const stepId of selectedStepIds) {
    const candidate = candidateByStep.get(stepId)!;
    const result = await persistAiMissionChildTask(request.db, {
      parentTask: request.parentTask,
      plan: request.plan,
      stepId,
      childTask: candidate.childTask,
      authorizationContext: candidate.authorizationContext,
      now: request.now,
    });
    results.push({ stepId, result });
  }

  const persistedStepIds = results
    .filter((entry) => entry.result.ok)
    .map((entry) => entry.stepId);
  const failedStepIds = results
    .filter((entry) => !entry.result.ok)
    .map((entry) => entry.stepId);
  const outcome = selectedStepIds.length === 0 ? "none_selected" :
    persistedStepIds.length === selectedStepIds.length ? "complete" :
    persistedStepIds.length > 0 ? "partial" : "none_persisted";

  return {
    accepted: true,
    executable: false,
    selectedStepIds,
    persistence: { outcome, selectedCount: selectedStepIds.length, persistedStepIds, failedStepIds },
    results,
  };
}
