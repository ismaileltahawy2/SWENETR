/**
 * Deterministic, side-effect-free mission plan validation.
 *
 * This module accepts planner proposals as untrusted data. It validates the
 * dependency graph and canonicalizes the plan, but does not authorize agents,
 * create database rows, dispatch work or grant capabilities.
 */

export type MissionRequesterType = "agent" | "service" | "user" | "system";

export interface MissionTaskProposal {
  readonly taskKey: string;
  readonly assignedAgentId: string;
  readonly requiredCapabilityId: string;
  readonly tenantId: string;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly operation: string;
  readonly policyVersion: string;
  readonly inputSchemaVersion: string;
  readonly input: unknown;
  readonly outputSchemaVersion: string;
  readonly dependsOn: readonly string[];
  readonly notBeforeEpochSeconds: number;
  readonly deadlineEpochSeconds?: number;
  readonly maxAttempts: number;
}

export interface MissionPlanProposal {
  readonly missionType: string;
  readonly tenantId: string;
  readonly requesterPrincipalType: MissionRequesterType;
  readonly requesterPrincipalId: string;
  readonly inputSchemaVersion: string;
  readonly input: unknown;
  readonly policyVersion: string;
  readonly deadlineEpochSeconds?: number;
  readonly tasks: readonly MissionTaskProposal[];
}

export type MissionPlanErrorCode =
  | "invalid_mission"
  | "invalid_task"
  | "task_limit_exceeded"
  | "duplicate_task_key"
  | "duplicate_dependency"
  | "unknown_dependency"
  | "self_dependency"
  | "dependency_cycle"
  | "tenant_scope_mismatch"
  | "policy_version_mismatch"
  | "deadline_out_of_bounds"
  | "invalid_retry_limit"
  | "invalid_json"
  | "payload_too_large";

export interface MissionPlanError {
  readonly code: MissionPlanErrorCode;
  readonly taskKey?: string;
  readonly detail: string;
}

export interface ValidatedMissionPlan {
  readonly canonicalPlanJson: string;
  readonly planSha256Input: string;
  readonly taskCount: number;
  readonly topologicalLayers: readonly (readonly string[])[];
}

const MAX_TASKS = 100;
const MAX_TASK_INPUT_BYTES = 65_536;
const MAX_PLAN_BYTES = 524_288;
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9:._/-]{0,127}$/;
const INVALID = Symbol("invalid-json");

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Stable JSON: sorted object keys, finite numbers, no cycles or exotic values. */
export function canonicalMissionJson(value: unknown): string | null {
  const seen = new Set<object>();
  const normalize = (item: unknown): unknown | typeof INVALID => {
    if (item === null || typeof item === "string" || typeof item === "boolean") return item;
    if (typeof item === "number") return Number.isFinite(item) ? item : INVALID;
    if (typeof item !== "object") return INVALID;
    if (seen.has(item)) return INVALID;
    seen.add(item);
    try {
      if (Array.isArray(item)) {
        const result = item.map(normalize);
        return result.some(entry => entry === INVALID) ? INVALID : result;
      }
      if (!isRecord(item)) return INVALID;
      const result: Record<string, unknown> = {};
      for (const key of Object.keys(item).sort()) {
        if (key === "__proto__" || key === "prototype" || key === "constructor") return INVALID;
        const entry = normalize(item[key]);
        if (entry === INVALID) return INVALID;
        result[key] = entry;
      }
      return result;
    } finally {
      seen.delete(item);
    }
  };
  const normalized = normalize(value);
  if (normalized === INVALID) return null;
  try {
    const serialized = JSON.stringify(normalized);
    if (typeof serialized !== "string") return null;
    return serialized;
  } catch {
    return null;
  }
}

function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && IDENTIFIER.test(value);
}

function isEpoch(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === "number" && value >= 0;
}

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function fail(code: MissionPlanErrorCode, detail: string, taskKey?: string): {
  readonly ok: false;
  readonly error: MissionPlanError;
} {
  return { ok: false, error: { code, detail, ...(taskKey ? { taskKey } : {}) } };
}

/**
 * Validate untrusted mission intent and return deterministic execution layers.
 * Tasks in one layer have no dependency on one another and may be scheduled
 * concurrently, subject to separate runtime policy and resource limits.
 */
export function validateMissionPlan(
  proposal: MissionPlanProposal,
): { readonly ok: true; readonly value: ValidatedMissionPlan } | {
  readonly ok: false;
  readonly error: MissionPlanError;
} {
  if (!isRecord(proposal) ||
      !isIdentifier(proposal.missionType) ||
      !isIdentifier(proposal.tenantId) ||
      !isIdentifier(proposal.requesterPrincipalId) ||
      !isIdentifier(proposal.inputSchemaVersion) ||
      !isIdentifier(proposal.policyVersion) ||
      !["agent", "service", "user", "system"].includes(proposal.requesterPrincipalType) ||
      !Array.isArray(proposal.tasks) || proposal.tasks.length === 0) {
    return fail("invalid_mission", "Mission identity, requester, schemas and non-empty task list are required.");
  }
  if (proposal.tasks.length > MAX_TASKS) {
    return fail("task_limit_exceeded", `A mission may contain at most ${MAX_TASKS} tasks.`);
  }
  if (proposal.deadlineEpochSeconds !== undefined && !isEpoch(proposal.deadlineEpochSeconds)) {
    return fail("deadline_out_of_bounds", "Mission deadline must be a non-negative safe integer epoch.");
  }

  const missionInputJson = canonicalMissionJson(proposal.input);
  if (missionInputJson === null) return fail("invalid_json", "Mission input must be finite, acyclic JSON data.");
  if (utf8Bytes(missionInputJson) > MAX_TASK_INPUT_BYTES) {
    return fail("payload_too_large", "Mission input exceeds the 64 KiB limit.");
  }

  const byKey = new Map<string, MissionTaskProposal>();
  for (const rawTask of proposal.tasks) {
    if (!isRecord(rawTask) ||
        !isIdentifier(rawTask.taskKey) ||
        !isIdentifier(rawTask.assignedAgentId) ||
        !isIdentifier(rawTask.requiredCapabilityId) ||
        !isIdentifier(rawTask.tenantId) ||
        !isIdentifier(rawTask.resourceType) ||
        !isIdentifier(rawTask.resourceId) ||
        !isIdentifier(rawTask.operation) ||
        !isIdentifier(rawTask.policyVersion) ||
        !isIdentifier(rawTask.inputSchemaVersion) ||
        !isIdentifier(rawTask.outputSchemaVersion) ||
        !Array.isArray(rawTask.dependsOn) ||
        !rawTask.dependsOn.every(isIdentifier) ||
        !isEpoch(rawTask.notBeforeEpochSeconds) ||
        (rawTask.deadlineEpochSeconds !== undefined && !isEpoch(rawTask.deadlineEpochSeconds)) ||
        typeof rawTask.maxAttempts !== "number" || !Number.isSafeInteger(rawTask.maxAttempts) || rawTask.maxAttempts < 1 || rawTask.maxAttempts > 10) {
      return fail("invalid_task", "Task identity, scope, schema, dependencies, time and retry fields are invalid.");
    }
    const task = rawTask as unknown as MissionTaskProposal;
    if (byKey.has(task.taskKey)) return fail("duplicate_task_key", "Task keys must be unique.", task.taskKey);
    if (task.tenantId !== proposal.tenantId) return fail("tenant_scope_mismatch", "Every task must remain in the mission tenant.", task.taskKey);
    if (task.policyVersion !== proposal.policyVersion) return fail("policy_version_mismatch", "Task policy version must match the mission policy snapshot.", task.taskKey);
    if (task.dependsOn.includes(task.taskKey)) return fail("self_dependency", "A task cannot depend on itself.", task.taskKey);
    if (new Set(task.dependsOn).size !== task.dependsOn.length) return fail("duplicate_dependency", "Dependency keys must be unique.", task.taskKey);
    if (task.deadlineEpochSeconds !== undefined &&
        (task.deadlineEpochSeconds <= task.notBeforeEpochSeconds ||
         (proposal.deadlineEpochSeconds !== undefined && task.deadlineEpochSeconds > proposal.deadlineEpochSeconds))) {
      return fail("deadline_out_of_bounds", "Task deadline must follow its not-before time and cannot exceed mission deadline.", task.taskKey);
    }
    if (proposal.deadlineEpochSeconds !== undefined && task.notBeforeEpochSeconds >= proposal.deadlineEpochSeconds) {
      return fail("deadline_out_of_bounds", "Task cannot become eligible at or after the mission deadline.", task.taskKey);
    }
    const taskInputJson = canonicalMissionJson(task.input);
    if (taskInputJson === null) return fail("invalid_json", "Task input must be finite, acyclic JSON data.", task.taskKey);
    if (utf8Bytes(taskInputJson) > MAX_TASK_INPUT_BYTES) return fail("payload_too_large", "Task input exceeds the 64 KiB limit.", task.taskKey);
    byKey.set(task.taskKey, task);
  }

  for (const task of byKey.values()) {
    for (const dependency of task.dependsOn) {
      if (!byKey.has(dependency)) return fail("unknown_dependency", `Dependency ${dependency} is not part of this mission.`, task.taskKey);
    }
  }

  const remaining = new Set(byKey.keys());
  const completed = new Set<string>();
  const layers: string[][] = [];
  while (remaining.size > 0) {
    const layer = [...remaining]
      .filter(key => byKey.get(key)!.dependsOn.every(dependency => completed.has(dependency)))
      .sort();
    if (layer.length === 0) return fail("dependency_cycle", "Mission dependency graph contains a cycle.");
    layers.push(layer);
    for (const key of layer) {
      remaining.delete(key);
      completed.add(key);
    }
  }

  const canonicalTasks = [...byKey.values()]
    .sort((a, b) => a.taskKey.localeCompare(b.taskKey))
    .map(task => ({
      taskKey: task.taskKey,
      assignedAgentId: task.assignedAgentId,
      requiredCapabilityId: task.requiredCapabilityId,
      tenantId: task.tenantId,
      resourceType: task.resourceType,
      resourceId: task.resourceId,
      operation: task.operation,
      policyVersion: task.policyVersion,
      inputSchemaVersion: task.inputSchemaVersion,
      input: JSON.parse(canonicalMissionJson(task.input)!),
      outputSchemaVersion: task.outputSchemaVersion,
      dependsOn: [...task.dependsOn].sort(),
      notBeforeEpochSeconds: task.notBeforeEpochSeconds,
      ...(task.deadlineEpochSeconds !== undefined ? { deadlineEpochSeconds: task.deadlineEpochSeconds } : {}),
      maxAttempts: task.maxAttempts,
    }));
  const canonicalPlanJson = canonicalMissionJson({
    missionType: proposal.missionType,
    tenantId: proposal.tenantId,
    requesterPrincipalType: proposal.requesterPrincipalType,
    requesterPrincipalId: proposal.requesterPrincipalId,
    inputSchemaVersion: proposal.inputSchemaVersion,
    input: JSON.parse(missionInputJson),
    policyVersion: proposal.policyVersion,
    ...(proposal.deadlineEpochSeconds !== undefined ? { deadlineEpochSeconds: proposal.deadlineEpochSeconds } : {}),
    tasks: canonicalTasks,
  });
  if (canonicalPlanJson === null) return fail("invalid_json", "Canonical mission plan serialization failed.");
  if (utf8Bytes(canonicalPlanJson) > MAX_PLAN_BYTES) return fail("payload_too_large", "Canonical mission plan exceeds 512 KiB.");
  return {
    ok: true,
    value: {
      canonicalPlanJson,
      planSha256Input: canonicalPlanJson,
      taskCount: canonicalTasks.length,
      topologicalLayers: layers,
    },
  };
}
