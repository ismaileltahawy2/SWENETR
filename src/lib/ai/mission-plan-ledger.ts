import type { D1Database } from "@cloudflare/workers-types";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { isValidAiTaskTimestamp } from "./task-timestamp";
import { snapshotPlainData } from "./plain-data-snapshot";
import { validateAiMissionPlanProposal } from "./mission-plan-contract";
import type { SwenetrRole } from "./capability-registry";

type Database = Pick<D1Database, "prepare">;

export type PersistAiMissionPlanResult =
  | { ok: true; parentTaskId: string; planDigest: string; repeated: boolean; executable: false }
  | { ok: false; reason:
      | "invalid_input"
      | "parent_not_found"
      | "parent_scope_mismatch"
      | "parent_not_ready"
      | "plan_rejected"
      | "parent_capability_mismatch"
      | "plan_conflict"
      | "persistence_failed" };

async function digestPlan(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Stores a validated mission plan once, bound to a trusted persisted root task.
 * The database trigger independently rechecks parent, tenant, principal, state,
 * and capability containment. Plans are immutable and never executable here.
 */
export async function persistAiMissionPlan(
  db: Database,
  input: {
    parentTaskId: string;
    tenantId: string;
    principalId: string;
    role: SwenetrRole;
    proposal: unknown;
    now: string;
  },
): Promise<PersistAiMissionPlanResult> {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { ok: false, reason: "invalid_input" };
  }
  input = safeInput as typeof input;
  if (typeof input.parentTaskId !== "string" || !input.parentTaskId.trim() ||
      typeof input.tenantId !== "string" || !input.tenantId.trim() ||
      typeof input.principalId !== "string" || !input.principalId.trim() ||
      !isValidAiTaskTimestamp(input.now)) {
    return { ok: false, reason: "invalid_input" };
  }

  type ParentRow = {
    tenant_id: string; principal_kind: string; principal_id: string;
    envelope_json: string; state: string;
  };
  let row: ParentRow | null;
  try {
    row = await db.prepare(
      "SELECT tenant_id,principal_kind,principal_id,envelope_json,state FROM ai_task_runs WHERE task_id=? LIMIT 1",
    ).bind(input.parentTaskId).first<ParentRow>();
  } catch {
    return { ok: false, reason: "persistence_failed" };
  }
  if (!row) return { ok: false, reason: "parent_not_found" };

  let envelope;
  try {
    envelope = aiTaskEnvelopeSchema.parse(JSON.parse(row.envelope_json));
  } catch {
    return { ok: false, reason: "parent_scope_mismatch" };
  }
  if (row.tenant_id !== input.tenantId || row.principal_kind !== "human" ||
      row.principal_id !== input.principalId || envelope.taskId !== input.parentTaskId ||
      envelope.tenantId !== input.tenantId || envelope.principal.kind !== "human" ||
      envelope.principal.id !== input.principalId || envelope.parentTaskId !== null ||
      envelope.mode !== "read" || Date.parse(input.now) < Date.parse(envelope.createdAt) ||
      Date.parse(input.now) >= Date.parse(envelope.expiresAt)) {
    return { ok: false, reason: "parent_scope_mismatch" };
  }

  const validated = validateAiMissionPlanProposal(input.proposal, input.role);
  if (!validated.accepted) return { ok: false, reason: "plan_rejected" };
  if (validated.orderedSteps.some((step) => !envelope.capabilityIds.includes(step.capabilityId))) {
    return { ok: false, reason: "parent_capability_mismatch" };
  }

  const planJson = JSON.stringify(validated);
  const planDigest = await digestPlan(planJson);
  try {
    const existing = await db.prepare(
      "SELECT tenant_id,principal_id,plan_digest FROM ai_mission_plans WHERE parent_task_id=? LIMIT 1",
    ).bind(input.parentTaskId).first<{ tenant_id: string; principal_id: string; plan_digest: string }>();
    if (existing) {
      if (existing.tenant_id === input.tenantId && existing.principal_id === input.principalId &&
          existing.plan_digest === planDigest) {
        return { ok: true, parentTaskId: input.parentTaskId, planDigest, repeated: true, executable: false };
      }
      return { ok: false, reason: "plan_conflict" };
    }
    if (row.state !== "policy_checked") return { ok: false, reason: "parent_not_ready" };
    const inserted = await db.prepare(
      `INSERT INTO ai_mission_plans
        (parent_task_id,tenant_id,principal_id,plan_json,plan_digest,created_at)
       VALUES (?,?,?,?,?,?)`,
    ).bind(input.parentTaskId, input.tenantId, input.principalId, planJson, planDigest, input.now).run();
    if (inserted.meta.changes !== 1) return { ok: false, reason: "plan_conflict" };
    return { ok: true, parentTaskId: input.parentTaskId, planDigest, repeated: false, executable: false };
  } catch {
    // A concurrent insert or a database trigger rejection is never treated as success.
    return { ok: false, reason: "plan_conflict" };
  }
}

export type LoadAiMissionPlanResult =
  | { ok: true; parentTaskId: string; plan: Extract<ReturnType<typeof validateAiMissionPlanProposal>, { accepted: true }>; executable: false }
  | { ok: false; reason: "invalid_input" | "parent_not_found" | "plan_not_found" | "parent_scope_mismatch" | "plan_integrity_failure" };

function isStoredProposal(value: unknown): value is {
  goal: string;
  orderedSteps: Array<{
    stepId: string; capabilityId: string; assignedAgentId: string;
    resourceId?: string; dependsOn: string[];
  }>;
} {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.accepted !== true || candidate.executable !== false ||
      typeof candidate.goal !== "string" || !Array.isArray(candidate.orderedSteps) ||
      candidate.orderedSteps.length < 1 || candidate.orderedSteps.length > 8) return false;
  return candidate.orderedSteps.every((raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
    const step = raw as Record<string, unknown>;
    return typeof step.stepId === "string" && typeof step.capabilityId === "string" &&
      typeof step.assignedAgentId === "string" &&
      (step.resourceId === undefined || typeof step.resourceId === "string") &&
      Array.isArray(step.dependsOn) && step.dependsOn.every((id) => typeof id === "string");
  });
}

/**
 * Loads an immutable plan only for its authenticated parent owner. It verifies
 * the stored digest and recomputes server-side capability/agent assignments;
 * persisted JSON is never trusted as an executable instruction.
 */
export async function loadAiMissionPlan(
  db: Database,
  input: { parentTaskId: string; tenantId: string; principalId: string; role: SwenetrRole },
): Promise<LoadAiMissionPlanResult> {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { ok: false, reason: "invalid_input" };
  }
  input = safeInput as typeof input;
  if (typeof input.parentTaskId !== "string" || !input.parentTaskId.trim() ||
      typeof input.tenantId !== "string" || !input.tenantId.trim() ||
      typeof input.principalId !== "string" || !input.principalId.trim()) {
    return { ok: false, reason: "invalid_input" };
  }
  type Row = {
    tenant_id: string; principal_kind: string; principal_id: string; envelope_json: string;
  };
  try {
    const parent = await db.prepare(
      "SELECT tenant_id,principal_kind,principal_id,envelope_json FROM ai_task_runs WHERE task_id=? LIMIT 1",
    ).bind(input.parentTaskId).first<Row>();
    if (!parent) return { ok: false, reason: "parent_not_found" };
    if (parent.tenant_id !== input.tenantId || parent.principal_kind !== "human" ||
        parent.principal_id !== input.principalId) {
      return { ok: false, reason: "parent_scope_mismatch" };
    }
    const envelope = aiTaskEnvelopeSchema.safeParse(JSON.parse(parent.envelope_json));
    if (!envelope.success || envelope.data.taskId !== input.parentTaskId ||
        envelope.data.tenantId !== input.tenantId || envelope.data.principal.kind !== "human" ||
        envelope.data.principal.id !== input.principalId || envelope.data.parentTaskId !== null ||
        envelope.data.mode !== "read") {
      return { ok: false, reason: "parent_scope_mismatch" };
    }
    const stored = await db.prepare(
      "SELECT tenant_id,principal_id,plan_json,plan_digest FROM ai_mission_plans WHERE parent_task_id=? LIMIT 1",
    ).bind(input.parentTaskId).first<{
      tenant_id: string; principal_id: string; plan_json: string; plan_digest: string;
    }>();
    if (!stored) return { ok: false, reason: "plan_not_found" };
    if (stored.tenant_id !== input.tenantId || stored.principal_id !== input.principalId) {
      return { ok: false, reason: "parent_scope_mismatch" };
    }
    if (await digestPlan(stored.plan_json) !== stored.plan_digest) {
      return { ok: false, reason: "plan_integrity_failure" };
    }
    const parsed: unknown = JSON.parse(stored.plan_json);
    if (!isStoredProposal(parsed)) return { ok: false, reason: "plan_integrity_failure" };
    const revalidated = validateAiMissionPlanProposal({
      goal: parsed.goal,
      steps: parsed.orderedSteps.map((step) => ({
        stepId: step.stepId,
        capabilityId: step.capabilityId,
        ...(step.resourceId ? { resourceId: step.resourceId } : {}),
        dependsOn: step.dependsOn,
      })),
    }, input.role);
    if (!revalidated.accepted ||
        JSON.stringify(revalidated) !== JSON.stringify(parsed) ||
        revalidated.orderedSteps.some((step) => !envelope.data.capabilityIds.includes(step.capabilityId))) {
      return { ok: false, reason: "plan_integrity_failure" };
    }
    return { ok: true, parentTaskId: input.parentTaskId, plan: revalidated, executable: false };
  } catch {
    return { ok: false, reason: "plan_integrity_failure" };
  }
}
