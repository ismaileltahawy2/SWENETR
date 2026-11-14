import {
  aiTaskEnvelopeSchema,
  canTransitionAiTask,
  isAiTaskState,
  type AiTaskEnvelope,
  type AiTaskState,
} from "./task-contract";
import { isValidAiTaskTimestamp } from "./task-timestamp";
import { snapshotPlainData } from "./plain-data-snapshot";

type RootTaskRow = {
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

type RootAuditEvent = {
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export type MissionRootAuditChainResult =
  | { accepted: true; executable: false; state: AiTaskState; version: number }
  | {
      accepted: false;
      executable: false;
      reason:
        | "invalid_input"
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

/**
 * Verifies the root mission row against its immutable envelope and complete
 * append-only state history. Root creation is human-originated; later policy
 * and lifecycle transitions are checked against the canonical task state machine.
 */
export function validateMissionRootAuditChain(input: {
  row: unknown;
  events: unknown;
  now: string;
}): MissionRootAuditChainResult {
  const safeInput = snapshotPlainData(input);
  if (!safeInput || typeof safeInput !== "object" || Array.isArray(safeInput)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  input = safeInput as typeof input;
  if (!input || !isValidAiTaskTimestamp(input.now) ||
      !isRecord(input.row) || !Array.isArray(input.events)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }

  const row = input.row as unknown as RootTaskRow;
  if (!Number.isSafeInteger(row.version) || row.version < 0 ||
      typeof row.envelope_json !== "string" ||
      !isValidAiTaskTimestamp(row.created_at) ||
      !isValidAiTaskTimestamp(row.updated_at) ||
      Date.parse(row.created_at) > Date.parse(input.now) ||
      Date.parse(row.updated_at) > Date.parse(input.now)) {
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
  const task: AiTaskEnvelope = parsed.data;
  if (task.taskId !== row.task_id ||
      task.tenantId !== row.tenant_id ||
      task.principal.kind !== row.principal_kind ||
      task.principal.id !== row.principal_id ||
      task.mode !== row.mode ||
      task.mode !== "read" ||
      task.parentTaskId !== null ||
      task.principal.kind !== "human" ||
      task.createdAt !== row.created_at ||
      !isAiTaskState(row.state)) {
    return { accepted: false, executable: false, reason: "task_identity_mismatch" };
  }

  if (input.events.length !== row.version + 1) {
    return { accepted: false, executable: false, reason: "invalid_event_count" };
  }

  let priorState: AiTaskState | null = null;
  let priorAt = Date.parse(task.createdAt);
  for (let index = 0; index < input.events.length; index += 1) {
    const raw = input.events[index];
    if (!isRecord(raw)) {
      return { accepted: false, executable: false, reason: "invalid_event" };
    }
    const event = raw as unknown as RootAuditEvent;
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
    if (event.version !== index ||
        event.id !== `ai-task-event:${task.taskId}:${index}`) {
      return { accepted: false, executable: false, reason: "event_version_gap" };
    }
    if (index === 0) {
      if (event.from_state !== null ||
          event.to_state !== "queued" ||
          event.actor_kind !== "human" ||
          event.actor_id !== task.principal.id ||
          event.reason_code !== "task_created") {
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

  const last = input.events[input.events.length - 1] as RootAuditEvent | undefined;
  if (!last || priorState !== row.state ||
      last.version !== row.version ||
      last.occurred_at !== row.updated_at) {
    return { accepted: false, executable: false, reason: "event_timestamp_mismatch" };
  }

  return {
    accepted: true,
    executable: false,
    state: row.state as AiTaskState,
    version: row.version,
  };
}
