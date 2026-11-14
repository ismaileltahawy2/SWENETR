import type { D1Database } from "@cloudflare/workers-types";
import type { AiTaskAuthorizationContext } from "./task-authorization";
import type { ValidatedMissionPlan } from "./mission-plan-contract";
import { deriveAiMissionProgress, type AiMissionStepState } from "./mission-progress";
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
  const progress = deriveAiMissionProgress(
    input.plan,
    input.states,
    input.maxConcurrency ?? 2,
  );
  if (!progress.accepted) {
    return { accepted: false, executable: false, reason: "invalid_plan_or_snapshot" };
  }

  const candidateByStep = new Map<string, MissionChildPersistenceCandidate>();
  for (const candidate of input.candidates) {
    if (!candidate || typeof candidate.stepId !== "string" ||
        candidateByStep.has(candidate.stepId)) {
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
    const result = await persistAiMissionChildTask(input.db, {
      parentTask: input.parentTask,
      plan: input.plan,
      stepId,
      childTask: candidate.childTask,
      authorizationContext: candidate.authorizationContext,
      now: input.now,
    });
    results.push({ stepId, result });
  }

  return {
    accepted: true,
    executable: false,
    selectedStepIds,
    results,
  };
}
