import { aiTaskEnvelopeSchema, canTransitionAiTask, isAiTaskState, type AiTaskEnvelope, type AiTaskState } from "./task-contract";
import { isValidAiTaskTimestamp } from "./task-timestamp";
import { findAgentsForCapability } from "./agent-registry";
import { snapshotPlainData } from "./plain-data-snapshot";

type AuditEvent = {
  id: string;
  task_id: string;
  version: number;
  from_state: string | null;
  to_state: string;
  actor_kind: string;
  actor_id: string;
  reason_code: string;
  occurred_at: string;
};

type TaskRow = {
  task_id: string;
  tenant_id: string;
  principal_kind: string;
  principal_id: string;
  mode: string;
  envelope_json: string;
  state: string;
  version: number;
  created_at: string;
  updated_at: string;
};

type ChildLink = {
  parent_task_id: string;
  step_id: string;
  child_task_id: string;
  tenant_id: string;
  principal_id: string;
  assigned_agent_id: string;
  created_at: string;
};

export type MissionChildAuditChainResult =
  | {
      accepted: true;
      executable: false;
      task: AiTaskEnvelope;
      state: AiTaskState;
      version: number;
      latestEventAt: string;
    }
  | {
      accepted: false;
      executable: false;
      reason:
        | "invalid_input"
        | "link_mismatch"
        | "invalid_task_row"
        | "invalid_envelope"
        | "task_identity_mismatch"
        | "invalid_event_count"
        | "invalid_event"
        | "event_identity_mismatch"
        | "event_version_gap"
        | "event_transition_mismatch"
        | "event_timestamp_mismatch";
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID = /^[a-z][a-z0-9_-]{0,47}$/;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * Verifies one persisted mission-child row against its immutable link and the
 * complete append-only state-event chain. It is a pure read-model validator:
 * it does not query, repair, authorize, mutate, or dispatch anything.
 */
export function validateMissionChildAuditChain(input: {
  link: unknown;
  taskRow: unknown;
  events: unknown;
  now: string;
}): MissionChildAuditChainResult {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  input = safeInput as typeof input;
  if (!input || !isValidAiTaskTimestamp(input.now) ||
      !record(input.link) || !record(input.taskRow) || !Array.isArray(input.events)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }

  const link = input.link as unknown as ChildLink;
  const row = input.taskRow as unknown as TaskRow;
  if (typeof link.parent_task_id !== "string" || !UUID.test(link.parent_task_id) ||
      typeof link.step_id !== "string" || !ID.test(link.step_id) ||
      typeof link.child_task_id !== "string" || !UUID.test(link.child_task_id) ||
      typeof link.tenant_id !== "string" || !link.tenant_id.trim() ||
      typeof link.principal_id !== "string" || !link.principal_id.trim() ||
      typeof link.assigned_agent_id !== "string" || !link.assigned_agent_id.trim() ||
      !isValidAiTaskTimestamp(link.created_at)) {
    return { accepted: false, executable: false, reason: "link_mismatch" };
  }

  if (!Number.isSafeInteger(row.version) || row.version < 0 ||
      typeof row.envelope_json !== "string" ||
      !isValidAiTaskTimestamp(row.created_at) || !isValidAiTaskTimestamp(row.updated_at) ||
      Date.parse(row.created_at) > Date.parse(input.now) ||
      Date.parse(row.updated_at) > Date.parse(input.now) ||
      Date.parse(link.created_at) > Date.parse(input.now)) {
    return { accepted: false, executable: false, reason: "invalid_task_row" };
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(row.envelope_json);
  } catch {
    return { accepted: false, executable: false, reason: "invalid_envelope" };
  }
  const parsed = aiTaskEnvelopeSchema.safeParse(decoded);
  if (!parsed.success) {
    return { accepted: false, executable: false, reason: "invalid_envelope" };
  }
  const task = parsed.data;
  if (row.task_id !== link.child_task_id || row.tenant_id !== link.tenant_id ||
      row.principal_kind !== "human" || row.principal_id !== link.principal_id ||
      row.mode !== "read" || task.taskId !== row.task_id ||
      task.parentTaskId !== link.parent_task_id ||
      task.tenantId !== row.tenant_id || task.principal.kind !== row.principal_kind ||
      task.principal.id !== row.principal_id || task.mode !== "read" ||
      task.createdAt !== row.created_at ||
      task.principal.kind !== "human" ||
      task.capabilityIds.length !== 1 ||
      task.intent !== task.capabilityIds[0] ||
      task.resourceScope.length !== 1 ||
      findAgentsForCapability(task.capabilityIds[0]!).length !== 1 ||
      findAgentsForCapability(task.capabilityIds[0]!)[0]?.id !== link.assigned_agent_id ||
      Date.parse(link.created_at) < Date.parse(task.createdAt) ||
      Date.parse(link.created_at) >= Date.parse(task.expiresAt)) {
    return { accepted: false, executable: false, reason: "task_identity_mismatch" };
  }

  if (!isAiTaskState(row.state) || input.events.length !== row.version + 1) {
    return { accepted: false, executable: false, reason: "invalid_event_count" };
  }

  let priorState: AiTaskState | null = null;
  let priorAt = Date.parse(task.createdAt);
  for (let index = 0; index < input.events.length; index += 1) {
    const raw = input.events[index];
    if (!record(raw)) {
      return { accepted: false, executable: false, reason: "invalid_event" };
    }
    const event = raw as unknown as AuditEvent;
    if (event.task_id !== task.taskId ||
        !Number.isSafeInteger(event.version) || event.version < 0 ||
        !isAiTaskState(event.to_state) ||
        !(event.from_state === null || isAiTaskState(event.from_state)) ||
        !["human", "system", "agent"].includes(event.actor_kind) ||
        typeof event.actor_id !== "string" || !event.actor_id.trim() || event.actor_id.length > 128 ||
        typeof event.reason_code !== "string" || !event.reason_code.trim() || event.reason_code.length > 128 ||
        !isValidAiTaskTimestamp(event.occurred_at)) {
      return { accepted: false, executable: false, reason: "invalid_event" };
    }
    if (event.version !== index || event.id !== `ai-task-event:${task.taskId}:${index}`) {
      return { accepted: false, executable: false, reason: "event_version_gap" };
    }
    if (index === 0) {
      if (event.from_state !== null || event.to_state !== "queued" ||
          event.actor_kind !== "human" || event.actor_id !== task.principal.id ||
          event.reason_code !== "mission_child_created") {
        return { accepted: false, executable: false, reason: "event_transition_mismatch" };
      }
    } else if (event.from_state !== priorState ||
        !canTransitionAiTask(priorState, event.to_state)) {
      return { accepted: false, executable: false, reason: "event_transition_mismatch" };
    }

    const occurredAt = Date.parse(event.occurred_at);
    if (occurredAt < priorAt || occurredAt > Date.parse(input.now)) {
      return { accepted: false, executable: false, reason: "event_timestamp_mismatch" };
    }
    priorAt = occurredAt;
    priorState = event.to_state;
  }

  const firstEvent = input.events[0] as AuditEvent | undefined;
  const lastEvent = input.events[input.events.length - 1] as AuditEvent | undefined;
  if (!firstEvent || firstEvent.occurred_at !== link.created_at ||
      !lastEvent || priorState !== row.state || lastEvent.version !== row.version ||
      lastEvent.occurred_at !== row.updated_at) {
    return { accepted: false, executable: false, reason: "event_timestamp_mismatch" };
  }

  return {
    accepted: true,
    executable: false,
    task,
    state: row.state as AiTaskState,
    version: row.version,
    latestEventAt: lastEvent.occurred_at,
  };
}
