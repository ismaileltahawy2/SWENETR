import type { D1Database } from "@cloudflare/workers-types";
import type { SwenetrRole } from "./capability-registry";
import type { AiTaskEnvelope } from "./task-contract";
import type { ValidatedMissionPlan } from "./mission-plan-contract";
import { loadMissionChildAuditSnapshot } from "./mission-child-audit-snapshot";
import { snapshotPlainData } from "./plain-data-snapshot";
import { assessMissionChildRecovery } from "./mission-child-recovery";
import { projectMissionLifecycle } from "./mission-lifecycle-projection";
import {
  planMissionChildCancellation,
  type MissionCancellationPlan,
} from "./mission-cancellation-plan";

type Database = Pick<D1Database, "prepare" | "batch">;
type ClaimRow = {
  task_id: string; parent_task_id: string; tenant_id: string; principal_id: string;
  task_version: number; parent_version: number; lease_expires_at: string;
};

export type MissionRecoverySnapshotResult =
  | {
      ok: true;
      executable: false;
      parentTaskId: string;
      parentTask: AiTaskEnvelope;
      plan: ValidatedMissionPlan;
      parentState: string;
      parentVersion: number;
      children: Array<{
        stepId: string; taskId: string; assignedAgentId: string;
        state: string; version: number; latestEventAt: string;
        leaseExpiresAt: string | null;
      }>;
      projection: Extract<ReturnType<typeof projectMissionLifecycle>, { accepted: true }>;
      recovery: Extract<ReturnType<typeof assessMissionChildRecovery>, { accepted: true }>;
      cancellation: MissionCancellationPlan;
    }
  | {
      ok: false;
      executable: false;
      reason:
        | "child_snapshot_failed"
        | "lifecycle_projection_failed"
        | "recovery_assessment_failed";
      detail?: string;
    };

/**
 * Produces one verified, read-only recovery view from persisted mission data.
 * The audit-chain loader is the sole source of child records; lifecycle and
 * recovery projections are derived from that same verified snapshot.
 */
export async function loadMissionRecoverySnapshot(
  db: Database,
  input: {
    parentTaskId: string;
    tenantId: string;
    principalId: string;
    role: SwenetrRole;
    now: string;
    staleAfterMs: number;
    maxConcurrency?: number;
  },
): Promise<MissionRecoverySnapshotResult> {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { ok: false, executable: false, reason: "child_snapshot_failed", detail: "invalid_input" };
  }
  input = safeInput as typeof input;
  const loaded = await loadMissionChildAuditSnapshot(db, input);
  if (!loaded.ok) {
    return {
      ok: false, executable: false, reason: "child_snapshot_failed",
      detail: loaded.reason,
    };
  }

  const lifecycleChildren = loaded.children.map((child) => ({
    stepId: child.stepId,
    taskId: child.taskId,
    parentTaskId: loaded.parentTaskId,
    state: child.state,
  }));
  const projection = projectMissionLifecycle({
    parentTaskId: loaded.parentTaskId,
    plan: loaded.plan,
    children: lifecycleChildren,
    ...(input.maxConcurrency === undefined ? {} : { maxConcurrency: input.maxConcurrency }),
  });
  if (!projection.accepted) {
    return {
      ok: false, executable: false, reason: "lifecycle_projection_failed",
      detail: projection.reason,
    };
  }

  const cancellation = planMissionChildCancellation({
    parentTaskId: loaded.parentTaskId,
    children: loaded.children.map((child) => ({
      stepId: child.stepId,
      taskId: child.taskId,
      parentTaskId: loaded.parentTaskId,
      state: child.state,
      version: child.version,
    })),
  });

  let claims: ClaimRow[] = [];
  if (loaded.parentState === "policy_checked" && loaded.children.length > 0) {
    try {
      const claimResult = await db.prepare(
        "SELECT task_id,parent_task_id,tenant_id,principal_id,task_version,parent_version,lease_expires_at FROM ai_mission_child_claims WHERE parent_task_id=?",
      ).bind(loaded.parentTaskId).all<ClaimRow>();
      claims = claimResult.results ?? [];
    } catch {
      return { ok: false, executable: false, reason: "child_snapshot_failed", detail: "claim_snapshot_unavailable" };
    }
  }
  const claimByTaskId = new Map(claims
    .filter((claim) => claim.parent_task_id === loaded.parentTaskId &&
      claim.tenant_id === input.tenantId && claim.principal_id === input.principalId &&
      claim.parent_version === loaded.parentVersion)
    .map((claim) => [claim.task_id, claim]));

  const recovery = assessMissionChildRecovery({
    parentTaskId: loaded.parentTaskId,
    children: loaded.children.map((child) => ({
      stepId: child.stepId,
      taskId: child.taskId,
      parentTaskId: loaded.parentTaskId,
      state: child.state,
      version: child.version,
      updatedAt: child.latestEventAt,
      expiresAt: child.task.expiresAt,
      leaseExpiresAt: (() => {
        const claim = claimByTaskId.get(child.taskId);
        return claim && claim.task_version === child.version ? claim.lease_expires_at : null;
      })(),
    })),
    now: input.now,
    staleAfterMs: input.staleAfterMs,
  });
  if (!recovery.accepted) {
    return {
      ok: false, executable: false, reason: "recovery_assessment_failed",
      detail: recovery.reason,
    };
  }

  return {
    ok: true,
    executable: false,
    parentTaskId: loaded.parentTaskId,
    parentTask: loaded.parentTask,
    plan: loaded.plan,
    parentState: loaded.parentState,
    parentVersion: loaded.parentVersion,
    children: loaded.children.map(({ task: _task, ...child }) => ({
      ...child,
      leaseExpiresAt: (() => {
        const claim = claimByTaskId.get(child.taskId);
        return claim && claim.task_version === child.version ? claim.lease_expires_at : null;
      })(),
    })),
    projection,
    recovery,
    cancellation,
  };
}
