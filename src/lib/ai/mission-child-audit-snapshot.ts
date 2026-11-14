import type { D1Database } from "@cloudflare/workers-types";
import { aiTaskEnvelopeSchema, isAiTaskState, type AiTaskEnvelope } from "./task-contract";
import type { ValidatedMissionPlan } from "./mission-plan-contract";
import { loadAiMissionPlan } from "./mission-plan-ledger";
import type { SwenetrRole } from "./capability-registry";
import { validateMissionChildTask } from "./mission-child-task-contract";
import { isValidAiTaskTimestamp } from "./task-timestamp";
import { snapshotPlainData } from "./plain-data-snapshot";
import { validateMissionRootAuditChain } from "./mission-root-audit-chain";
import {
  validateMissionChildAuditChain,
  type MissionChildAuditChainResult,
} from "./mission-child-audit-chain";

type Database = Pick<D1Database, "prepare" | "batch">;
type LinkRow = {
  parent_task_id: string; step_id: string; child_task_id: string;
  tenant_id: string; principal_id: string; assigned_agent_id: string; created_at: string;
};
type TaskRow = {
  task_id: string; tenant_id: string; principal_kind: string; principal_id: string;
  mode: string; envelope_json: string; state: string; version: number;
  created_at: string; updated_at: string;
};
type EventRow = {
  id: string; task_id: string; version: number; from_state: string | null;
  to_state: string; actor_kind: string; actor_id: string;
  reason_code: string; occurred_at: string;
};

export type MissionChildAuditSnapshotResult =
  | {
      ok: true;
      parentTaskId: string;
      parentTask: AiTaskEnvelope;
      plan: ValidatedMissionPlan;
      parentState: string;
      parentVersion: number;
      children: Array<{
        stepId: string;
        taskId: string;
        assignedAgentId: string;
        state: string;
        version: number;
        task: ReturnType<typeof aiTaskEnvelopeSchema.parse>;
        latestEventAt: string;
      }>;
      executable: false;
    }
  | {
      ok: false;
      executable: false;
      reason:
        | "invalid_input"
        | "parent_not_found"
        | "parent_scope_mismatch"
        | "plan_step_mismatch"
        | "stored_plan_unavailable"
        | "child_rows_incomplete"
        | "audit_chain_invalid"
        | "persistence_read_failed";
      stepId?: string;
      auditReason?: Extract<MissionChildAuditChainResult, { accepted: false }>["reason"];
    };

/**
 * Loads a parent mission's immutable child links and verifies each child row
 * against its full append-only state-event chain. Child task rows and events
 * are read in one D1 batch so a concurrent atomic state transition cannot
 * produce a mixed row/event snapshot. No writes, repairs, retries or dispatch.
 *
 * The immutable stored plan is digest-verified and revalidated for the
 * authenticated role before its exact step set is compared with the links.
 */
export async function loadMissionChildAuditSnapshot(
  db: Database,
  input: {
    parentTaskId: string;
    tenantId: string;
    principalId: string;
    role: SwenetrRole;
    now: string;
  },
): Promise<MissionChildAuditSnapshotResult> {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { ok: false, executable: false, reason: "invalid_input" };
  }
  input = safeInput as typeof input;
  if (!input || typeof input.parentTaskId !== "string" || !input.parentTaskId.trim() ||
      typeof input.tenantId !== "string" || !input.tenantId.trim() ||
      typeof input.principalId !== "string" || !input.principalId.trim() ||
      !["customer", "merchant", "supplier"].includes(input.role) ||
      !isValidAiTaskTimestamp(input.now)) {
    return { ok: false, executable: false, reason: "invalid_input" };
  }

  try {
    const storedPlan = await loadAiMissionPlan(db, {
      parentTaskId: input.parentTaskId,
      tenantId: input.tenantId,
      principalId: input.principalId,
      role: input.role,
    });
    if (!storedPlan.ok) {
      return { ok: false, executable: false, reason: "stored_plan_unavailable" };
    }
    const plan: ValidatedMissionPlan = storedPlan.plan;

    const [parentResult, linksResult, rootEventsResult] = await db.batch([
      db.prepare(
        "SELECT task_id,tenant_id,principal_kind,principal_id,mode,envelope_json,state,version,created_at,updated_at FROM ai_task_runs WHERE task_id=? LIMIT 1",
      ).bind(input.parentTaskId),
      db.prepare(
        "SELECT parent_task_id,step_id,child_task_id,tenant_id,principal_id,assigned_agent_id,created_at FROM ai_mission_child_links WHERE parent_task_id=? ORDER BY step_id",
      ).bind(input.parentTaskId),
      db.prepare(
        "SELECT id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at FROM ai_task_state_events WHERE task_id=? ORDER BY version",
      ).bind(input.parentTaskId),
    ]);
    const parent = parentResult.results?.[0] as {
      task_id: string; tenant_id: string; principal_kind: string;
      principal_id: string; mode: string; envelope_json: string; state: string;
      version: number; created_at: string; updated_at: string;
    } | undefined;
    if (!parent) return { ok: false, executable: false, reason: "parent_not_found" };

    let parentEnvelope: ReturnType<typeof aiTaskEnvelopeSchema.parse>;
    try {
      parentEnvelope = aiTaskEnvelopeSchema.parse(JSON.parse(parent.envelope_json));
    } catch {
      return { ok: false, executable: false, reason: "parent_scope_mismatch" };
    }
    if (parent.task_id !== input.parentTaskId || parent.tenant_id !== input.tenantId ||
        parent.principal_kind !== "human" || parent.principal_id !== input.principalId ||
        parentEnvelope.taskId !== input.parentTaskId || parentEnvelope.tenantId !== input.tenantId ||
        parentEnvelope.principal.kind !== "human" || parentEnvelope.principal.id !== input.principalId ||
        parentEnvelope.parentTaskId !== null || parentEnvelope.mode !== "read" ||
        parent.mode !== "read" || parent.created_at !== parentEnvelope.createdAt ||
        !isAiTaskState(parent.state) || !Number.isSafeInteger(parent.version) || parent.version < 0 ||
        Date.parse(input.now) < Date.parse(parentEnvelope.createdAt)) {
      return { ok: false, executable: false, reason: "parent_scope_mismatch" };
    }
    const rootAudit = validateMissionRootAuditChain({
      row: parent,
      events: rootEventsResult.results ?? [],
      now: input.now,
    });
    if (!rootAudit.accepted) {
      return { ok: false, executable: false, reason: "parent_scope_mismatch" };
    }

    const links = (linksResult.results ?? []) as LinkRow[];
    const expectedSteps = plan.orderedSteps.map((step) => step.stepId);
    const actualSteps = links.map((link) => link.step_id);
    const linkedChildIds = links.map((link) => link.child_task_id);
    if (links.length > expectedSteps.length ||
        new Set(actualSteps).size !== actualSteps.length ||
        new Set(expectedSteps).size !== expectedSteps.length ||
        new Set(linkedChildIds).size !== linkedChildIds.length ||
        links.some((link) => typeof link.assigned_agent_id !== "string" || !link.assigned_agent_id.trim()) ||
        actualSteps.some((stepId) => !expectedSteps.includes(stepId)) ||
        links.some((link) => link.parent_task_id !== input.parentTaskId ||
          link.tenant_id !== input.tenantId || link.principal_id !== input.principalId)) {
      return { ok: false, executable: false, reason: "plan_step_mismatch" };
    }

    const placeholders = links.map(() => "?").join(",");
    const ids = links.map((link) => link.child_task_id);
    const [tasksResult, eventsResult] = await db.batch([
      db.prepare(
        `SELECT task_id,tenant_id,principal_kind,principal_id,mode,envelope_json,state,version,created_at,updated_at
         FROM ai_task_runs WHERE task_id IN (${placeholders})`,
      ).bind(...ids),
      db.prepare(
        `SELECT id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at
         FROM ai_task_state_events WHERE task_id IN (${placeholders}) ORDER BY task_id,version`,
      ).bind(...ids),
    ]);
    const tasks = (tasksResult.results ?? []) as TaskRow[];
    const events = (eventsResult.results ?? []) as EventRow[];
    if (tasks.length !== links.length) {
      return { ok: false, executable: false, reason: "child_rows_incomplete" };
    }

    const taskById = new Map(tasks.map((task) => [task.task_id, task]));
    const eventsByTask = new Map<string, EventRow[]>();
    for (const event of events) {
      const group = eventsByTask.get(event.task_id) ?? [];
      group.push(event);
      eventsByTask.set(event.task_id, group);
    }

    const children: Extract<MissionChildAuditSnapshotResult, { ok: true }>["children"] = [];
    for (const link of links) {
      const taskRow = taskById.get(link.child_task_id);
      if (!taskRow) return { ok: false, executable: false, reason: "child_rows_incomplete" };
      const checked = validateMissionChildAuditChain({
        link,
        taskRow,
        events: eventsByTask.get(link.child_task_id) ?? [],
        now: input.now,
      });
      if (!checked.accepted) {
        return {
          ok: false, executable: false, reason: "audit_chain_invalid",
          stepId: link.step_id, auditReason: checked.reason,
        };
      }
      const contract = validateMissionChildTask({
        parentTask: parentEnvelope,
        plan,
        stepId: link.step_id,
        childTask: checked.task,
      });
      if (!contract.accepted || contract.assignedAgentId !== link.assigned_agent_id) {
        return { ok: false, executable: false, reason: "plan_step_mismatch", stepId: link.step_id };
      }
      children.push({
        stepId: link.step_id,
        taskId: link.child_task_id,
        assignedAgentId: link.assigned_agent_id,
        state: checked.state,
        version: checked.version,
        task: checked.task,
        latestEventAt: checked.latestEventAt,
      });
    }

    // Re-read every child row and its complete event chain after validation.
    // A transition committed after the first batched read invalidates this
    // composite snapshot even when the parent itself has not changed.
    const [tasksAfterResult, eventsAfterResult, linksAfterResult] = await db.batch([
      db.prepare(
        "SELECT task_id,tenant_id,principal_kind,principal_id,mode,envelope_json,state,version,created_at,updated_at FROM ai_task_runs WHERE task_id IN (" + placeholders + ")",
      ).bind(...ids),
      db.prepare(
        "SELECT id,task_id,version,from_state,to_state,actor_kind,actor_id,reason_code,occurred_at FROM ai_task_state_events WHERE task_id IN (" + placeholders + ") ORDER BY task_id,version",
      ).bind(...ids),
      db.prepare(
        "SELECT parent_task_id,step_id,child_task_id,tenant_id,principal_id,assigned_agent_id,created_at FROM ai_mission_child_links WHERE parent_task_id=? ORDER BY step_id",
      ).bind(input.parentTaskId),
    ]);
    const tasksAfter = (tasksAfterResult.results ?? []) as TaskRow[];
    const eventsAfter = (eventsAfterResult.results ?? []) as EventRow[];
    const linksAfter = (linksAfterResult.results ?? []) as LinkRow[];
    const stableRows = <T>(rows: T[], keys: (keyof T)[]) =>
      rows.map((row) => keys.map((key) => row[key])).sort((a, b) =>
        JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const taskKeys: (keyof TaskRow)[] = [
      "task_id", "tenant_id", "principal_kind", "principal_id", "mode",
      "envelope_json", "state", "version", "created_at", "updated_at",
    ];
    const eventKeys: (keyof EventRow)[] = [
      "id", "task_id", "version", "from_state", "to_state", "actor_kind",
      "actor_id", "reason_code", "occurred_at",
    ];
    const linkKeys: (keyof LinkRow)[] = [
      "parent_task_id", "step_id", "child_task_id", "tenant_id",
      "principal_id", "assigned_agent_id", "created_at",
    ];
    if (JSON.stringify(stableRows(links, linkKeys)) !==
        JSON.stringify(stableRows(linksAfter, linkKeys))) {
      return { ok: false, executable: false, reason: "snapshot_changed" };
    }
    if (tasksAfter.length !== tasks.length || eventsAfter.length !== events.length ||
        JSON.stringify(stableRows(tasks, taskKeys)) !== JSON.stringify(stableRows(tasksAfter, taskKeys)) ||
        JSON.stringify(stableRows(events, eventKeys)) !== JSON.stringify(stableRows(eventsAfter, eventKeys))) {
      return { ok: false, executable: false, reason: "audit_chain_invalid" };
    }

    // Re-read the parent after child/event validation. A concurrent parent
    // transition invalidates this composite read model; callers must reload.
    const parentAfter = await db.prepare(
      "SELECT task_id,tenant_id,principal_kind,principal_id,mode,envelope_json,state,version,created_at,updated_at FROM ai_task_runs WHERE task_id=? LIMIT 1",
    ).bind(input.parentTaskId).first<{
      task_id: string; tenant_id: string; principal_kind: string;
      principal_id: string; mode: string; envelope_json: string; state: string;
      version: number; created_at: string; updated_at: string;
    }>();
    if (!parentAfter || parentAfter.task_id !== parent.task_id ||
        parentAfter.tenant_id !== parent.tenant_id ||
        parentAfter.principal_kind !== parent.principal_kind ||
        parentAfter.principal_id !== parent.principal_id ||
        parentAfter.mode !== parent.mode ||
        parentAfter.envelope_json !== parent.envelope_json ||
        parentAfter.created_at !== parent.created_at ||
        parentAfter.updated_at !== parent.updated_at ||
        parentAfter.state !== parent.state || parentAfter.version !== parent.version) {
      return { ok: false, executable: false, reason: "parent_scope_mismatch" };
    }

    return {
      ok: true, parentTaskId: input.parentTaskId,
      parentTask: parentEnvelope,
      plan,
      parentState: parent.state, parentVersion: parent.version,
      children, executable: false,
    };
  } catch {
    return { ok: false, executable: false, reason: "persistence_read_failed" };
  }
}
