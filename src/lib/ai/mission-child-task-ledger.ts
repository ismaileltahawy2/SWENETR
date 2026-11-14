import type { D1Database } from "@cloudflare/workers-types";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { authorizeAiTask, type AiTaskAuthorizationContext } from "./task-authorization";
import { validateMissionChildTask } from "./mission-child-task-contract";
import type { ValidatedMissionPlan } from "./mission-plan-contract";
import { isValidAiTaskTimestamp } from "./task-timestamp";
import { snapshotPlainData } from "./plain-data-snapshot";

type Database = Pick<D1Database, "prepare" | "batch">;

export type PersistMissionChildTaskResult =
  | { ok: true; taskId: string; parentTaskId: string; stepId: string; assignedAgentId: string; state: "queued"; version: 0; executable: false }
  | { ok: false; reason:
      | "invalid_input" | "parent_not_ready" | "child_contract_rejected"
      | "authorization_rejected" | "persistence_conflict" };

/**
 * Atomically records one independently authorized read-only mission child,
 * its initial audit event, and its immutable parent-step link.
 *
 * The caller must derive authorizationContext from the current authenticated
 * session and fresh resource-owner lookups. This function never dispatches a
 * handler or advances the child beyond queued.
 */
export async function persistAiMissionChildTask(
  db: Database,
  input: {
    parentTask: unknown;
    plan: ValidatedMissionPlan;
    stepId: string;
    childTask: unknown;
    authorizationContext: AiTaskAuthorizationContext;
    now: string;
  },
): Promise<PersistMissionChildTaskResult> {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { ok: false, reason: "invalid_input" };
  }
  input = safeInput as typeof input;
  if (!isValidAiTaskTimestamp(input.now) ||
      !input.authorizationContext || input.authorizationContext.authenticated !== true ||
      input.authorizationContext.now !== input.now) {
    return { ok: false, reason: "invalid_input" };
  }

  const parent = aiTaskEnvelopeSchema.safeParse(input.parentTask);
  const child = aiTaskEnvelopeSchema.safeParse(input.childTask);
  if (!parent.success || !child.success) {
    return { ok: false, reason: "child_contract_rejected" };
  }

  const contract = validateMissionChildTask({
    parentTask: parent.data,
    plan: input.plan,
    stepId: input.stepId,
    childTask: child.data,
  });
  if (!contract.accepted) {
    return { ok: false, reason: "child_contract_rejected" };
  }

  const task = contract.task;
  const context = input.authorizationContext;
  if (context.actorId !== task.principal.id || context.tenantId !== task.tenantId ||
      context.role === null || context.authenticated !== true) {
    return { ok: false, reason: "authorization_rejected" };
  }
  const authorization = authorizeAiTask(task, context);
  if (!authorization.allowed || authorization.effect !== "read") {
    return { ok: false, reason: "authorization_rejected" };
  }

  const eventId = `ai-task-event:${task.taskId}:0`;
  try {
    const results = await db.batch([
      db.prepare(
        `INSERT INTO ai_task_runs
          (task_id,tenant_id,principal_kind,principal_id,mode,idempotency_key,
           approval_ref,envelope_json,state,version,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,'queued',0,?,?)`,
      ).bind(
        task.taskId, task.tenantId, task.principal.kind, task.principal.id,
        task.mode, task.idempotencyKey ?? null, task.approvalRef ?? null,
        JSON.stringify(task), task.createdAt, input.now,
      ),
      db.prepare(
        `INSERT INTO ai_task_state_events
          (id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at)
         VALUES (?,?,0,NULL,'queued','human',?,'mission_child_created',?)`,
      ).bind(eventId, task.taskId, task.principal.id, input.now),
      db.prepare(
        `INSERT INTO ai_mission_child_links
          (parent_task_id,step_id,child_task_id,tenant_id,principal_id,assigned_agent_id,created_at)
         VALUES (?,?,?,?,?,?,?)`,
      ).bind(
        parent.data.taskId, contract.stepId, task.taskId, task.tenantId,
        task.principal.id, contract.assignedAgentId, input.now,
      ),
    ]);
    if (results.some((result) => result.meta.changes !== 1)) {
      return { ok: false, reason: "persistence_conflict" };
    }
    return {
      ok: true,
      taskId: task.taskId,
      parentTaskId: parent.data.taskId,
      stepId: contract.stepId,
      assignedAgentId: contract.assignedAgentId,
      state: "queued",
      version: 0,
      executable: false,
    };
  } catch {
    // D1 batch is atomic: a rejected link cannot leave an orphan child task
    // or an initial event without its parent-step audit relationship.
    return { ok: false, reason: "persistence_conflict" };
  }
}
