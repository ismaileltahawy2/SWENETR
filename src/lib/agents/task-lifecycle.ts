/**
 * SWENETR task lifecycle policy.
 *
 * In-memory reference implementation only. Production must serialize transitions
 * in a trusted backend transaction and persist immutable history durably.
 */
import { canAssignAgentAction, findAgent, type Principal, type TaskRequest } from "./governance";

export type TaskStatus =
  | "proposed"
  | "validated"
  | "awaiting_approval"
  | "approved"
  | "queued"
  | "running"
  | "completed"
  | "rejected"
  | "failed"
  | "cancelled";

export type TaskTransition =
  | "validate"
  | "request_approval"
  | "approve"
  | "reject"
  | "queue"
  | "start"
  | "complete"
  | "fail"
  | "cancel"
  | "retry";

export interface GovernedTask {
  readonly request: Readonly<TaskRequest>;
  readonly status: TaskStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface TaskTransitionRecord {
  readonly transitionId: string;
  readonly taskId: string;
  /** Exact task version and action observed before this transition; approval evidence must bind to both. */
  readonly taskVersion: number;
  readonly taskAction: TaskRequest["action"];
  readonly from: TaskStatus;
  readonly to: TaskStatus;
  readonly actorId: string;
  readonly actorKind: Principal["kind"];
  readonly at: string;
  readonly reason: string;
}

export interface TransitionResult {
  readonly ok: boolean;
  readonly task?: GovernedTask;
  readonly record?: TaskTransitionRecord;
  readonly reason: string;
}

const NEXT_STATUS: Record<TaskStatus, Partial<Record<TaskTransition, TaskStatus>>> = {
  proposed: { validate: "validated", reject: "rejected", cancel: "cancelled" },
  validated: { request_approval: "awaiting_approval", queue: "queued", reject: "rejected", cancel: "cancelled" },
  awaiting_approval: { approve: "approved", reject: "rejected", cancel: "cancelled" },
  approved: { queue: "queued", cancel: "cancelled" },
  queued: { start: "running", cancel: "cancelled" },
  running: { complete: "completed", fail: "failed", cancel: "cancelled" },
  failed: { retry: "queued", cancel: "cancelled" },
  completed: {},
  rejected: {},
  cancelled: {},
};

const APPROVAL_ROLES = new Set<Principal["kind"]>(["owner", "admin", "reviewer"]);
const VALID_PRINCIPAL_KINDS = new Set<Principal["kind"]>(["owner", "admin", "merchant", "agent", "reviewer"]);

function hasValidPrincipalKind(actor: Principal): boolean {
  return VALID_PRINCIPAL_KINDS.has(actor.kind);
}
const HIGH_IMPACT_ACTIONS = new Set<TaskRequest["action"]>([
  "store:configure", "catalog:write", "inventory:write", "order:transition",
  "finance:post_ledger", "payment:initiate", "payment:refund", "money:transfer", "access:grant",
]);

function isValidDateTime(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/i.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export class TaskLifecycle {
  #tasks = new Map<string, GovernedTask>();
  #history: TaskTransitionRecord[] = [];

  create(request: TaskRequest, actor: Principal, at = new Date().toISOString()): GovernedTask {
    if (!actor.authenticatedByServer || !actor.id.trim() || !hasValidPrincipalKind(actor)) throw new Error("Task creation requires a server-authenticated principal with a valid role and non-empty ID.");
    if (!request.taskId.trim() || !request.agentId.trim() || !request.requesterId.trim()) {
      throw new Error("Task ID, requester ID, and agent ID are required.");
    }
    if (!request.reason.trim()) {
      throw new Error("A non-empty task reason is required.");
    }
    if (/password|secret|token|card_number|cvv/i.test(request.reason)) {
      throw new Error("Potential secret in task reason; redact before recording.");
    }
    if (request.tenantId !== undefined && !request.tenantId.trim()) {
      throw new Error("Task tenant scope must be non-empty when provided.");
    }
    if (!isValidDateTime(at)) {
      throw new Error("Task creation timestamp must be a valid date-time.");
    }
    if (!findAgent(request.agentId)) throw new Error("Task must be assigned to a registered SWENETR agent.");
    if (!canAssignAgentAction(request.agentId, request.action)) {
      throw new Error("Task action is outside the assigned agent allow-list or is reserved for a trusted backend/human workflow.");
    }
    if (!["low", "medium", "high", "critical"].includes(request.risk)) {
      throw new Error("Task risk must be a recognized risk level.");
    }
    const sameTenant = Boolean(actor.tenantId?.trim() && request.tenantId?.trim() && actor.tenantId === request.tenantId);
    const isVerifiedOwner = actor.kind === "owner";
    const isSameTenantAdmin = actor.kind === "admin" && sameTenant;
    const isScopedOrchestrator = actor.kind === "agent" && actor.id === "ORCH-01" && sameTenant;
    const mayCreateForAnother = isVerifiedOwner || isSameTenantAdmin || isScopedOrchestrator;
    // Only the verified owner may create unscoped tasks. Every other principal,
    // including the orchestrator, must carry a non-empty matching tenant scope.
    if (!isVerifiedOwner && !sameTenant) {
      throw new Error("A principal may create tasks only within its own tenant scope; an explicit matching tenant scope is required.");
    }
    if (!mayCreateForAnother && actor.id !== request.requesterId) {
      throw new Error("A principal may create tasks only for itself unless it is the verified owner or an authorized same-tenant administrator/orchestrator.");
    }
    if (this.#tasks.has(request.taskId)) throw new Error("Duplicate task ID.");
    const task: GovernedTask = Object.freeze({
      request: Object.freeze({ ...request }),
      status: "proposed",
      createdAt: at,
      updatedAt: at,
      version: 0,
    });
    this.#tasks.set(request.taskId, task);
    return task;
  }

  get(taskId: string, actor: Principal): GovernedTask | undefined {
    if (!actor.authenticatedByServer || !actor.id.trim() || !hasValidPrincipalKind(actor)) throw new Error("Task read is not authorized.");
    const task = this.#tasks.get(taskId);
    if (!task) return undefined;
    const owner = actor.kind === "owner" && Boolean(actor.id.trim());
    const sameTaskTenant = Boolean(actor.tenantId?.trim() && task.request.tenantId?.trim() && actor.tenantId === task.request.tenantId);
    const involved = sameTaskTenant && (actor.id === task.request.requesterId ||
      (actor.kind === "agent" && actor.id === task.request.agentId));
    if (!owner && !sameTaskTenant && !involved) throw new Error("Task read is not authorized.");
    return task;
  }

  history(taskId: string, actor: Principal): readonly TaskTransitionRecord[] {
    if (!actor.authenticatedByServer || !actor.id.trim() || !hasValidPrincipalKind(actor)) throw new Error("Task history read is not authorized.");
    const task = this.#tasks.get(taskId);
    if (!task) throw new Error("Unknown task.");
    const owner = actor.kind === "owner" && actor.authenticatedByServer && Boolean(actor.id.trim());
    // Reject empty/whitespace tenant IDs consistently with get() and transition().
    const sameTaskTenant = Boolean(actor.tenantId?.trim() && task.request.tenantId?.trim() && actor.tenantId === task.request.tenantId);
    const involved = sameTaskTenant && (actor.id === task.request.requesterId ||
      (actor.kind === "agent" && actor.id === task.request.agentId));
    if (!owner && !sameTaskTenant && !involved) throw new Error("Task history read is not authorized.");
    return this.#history.filter((entry) => entry.taskId === taskId).slice();
  }

  transition(
    taskId: string,
    transition: TaskTransition,
    actor: Principal,
    reason: string,
    at = new Date().toISOString(),
    transitionId = `${taskId}:v${(this.#tasks.get(taskId)?.version ?? -1) + 1}`,
    expectedVersion?: number,
  ): TransitionResult {
    const current = this.#tasks.get(taskId);
    if (!current) return { ok: false, reason: "Unknown task." };
    if (!actor.authenticatedByServer || !hasValidPrincipalKind(actor)) return { ok: false, reason: "Transition requires a server-authenticated principal with a valid role." };
    if (!actor.id.trim() || !transitionId.trim() || !at.trim()) {
      return { ok: false, reason: "Transition actor ID, transition ID, and timestamp are required." };
    }
    if (!isValidDateTime(at)) {
      return { ok: false, reason: "Transition timestamp must be a valid date-time." };
    }
    // Optional optimistic-concurrency guard for callers that captured a prior version.
    // Durable production adapters must enforce this atomically in the database transaction.
    if (expectedVersion !== undefined &&
      (!Number.isInteger(expectedVersion) || expectedVersion !== current.version)) {
      return { ok: false, reason: "Stale task version; reload the task before retrying." };
    }
    if (!reason.trim()) return { ok: false, reason: "A transition reason is required." };
    if (/password|secret|token|card_number|cvv/i.test(reason)) {
      return { ok: false, reason: "Potential secret in transition reason; redact before recording." };
    }

    const next = NEXT_STATUS[current.status][transition];
    if (!next) return { ok: false, reason: `Transition '${transition}' is invalid from '${current.status}'.` };
    if (this.#history.some((entry) => entry.transitionId === transitionId)) {
      return { ok: false, reason: "Duplicate transition ID." };
    }

    // Identity IDs alone are not sufficient: tenant membership must match too,
    // otherwise colliding IDs across stores could read or mutate another store task.
    const sameTaskTenant = Boolean(actor.tenantId?.trim() && current.request.tenantId?.trim() && actor.tenantId === current.request.tenantId);
    const isRequester = actor.id === current.request.requesterId && sameTaskTenant;
    const isAssignedAgent = actor.id === current.request.agentId && actor.kind === "agent" && sameTaskTenant;
    const isOrchestrator = actor.id === "ORCH-01" && actor.kind === "agent" && sameTaskTenant;
    const sameTenant = Boolean(actor.tenantId?.trim() && current.request.tenantId?.trim() && actor.tenantId === current.request.tenantId);
    const isOwnerOrAdmin = actor.kind === "owner" || (actor.kind === "admin" && sameTenant);
    const isReviewer = actor.kind === "reviewer" && sameTenant;
    const canManageTask = isOwnerOrAdmin || isRequester || isAssignedAgent || isOrchestrator || sameTenant || isReviewer;

    if (!canManageTask) return { ok: false, reason: "Actor is outside this task's authorized scope." };
    if (transition === "validate" && (
      actor.id === current.request.agentId ||
      actor.id === current.request.requesterId ||
      !(isOwnerOrAdmin || actor.kind === "reviewer")
    )) {
      return { ok: false, reason: "Validation must be performed by an independent reviewer or authorized administrator who is neither the requester nor the assigned agent." };
    }
    if (transition === "reject" && current.status !== "awaiting_approval" &&
      !(isOwnerOrAdmin || isRequester || isOrchestrator)) {
      return { ok: false, reason: "Only the requester, orchestrator, or authorized administrator may reject a task before approval." };
    }
    if (transition === "request_approval" && !(isOwnerOrAdmin || isRequester || isOrchestrator)) {
      return { ok: false, reason: "Only the requester, orchestrator, or authorized administrator may request approval." };
    }
    if (transition === "queue" && !(isOwnerOrAdmin || isOrchestrator)) {
      return { ok: false, reason: "Only the orchestrator or authorized administrator may queue a task." };
    }
    if (transition === "queue" && current.status === "validated" &&
      (current.request.risk === "high" || current.request.risk === "critical" || HIGH_IMPACT_ACTIONS.has(current.request.action))) {
      return { ok: false, reason: "High-impact work must pass through the separate approval state before queueing." };
    }
    if (transition === "cancel" && !(isOwnerOrAdmin || isRequester || isOrchestrator)) {
      return { ok: false, reason: "Only the requester, orchestrator, or authorized administrator may cancel a task." };
    }
    if (transition === "approve" || (transition === "reject" && current.status === "awaiting_approval")) {
      if (!APPROVAL_ROLES.has(actor.kind) ||
        ((actor.kind === "reviewer" || actor.kind === "admin") && !sameTenant)) {
        return { ok: false, reason: "Only an authorized owner, administrator, or independent reviewer may decide an approval." };
      }
      if (actor.id === current.request.agentId || actor.id === current.request.requesterId) {
        return { ok: false, reason: "The requester or assigned agent cannot approve its own work." };
      }
      const validator = [...this.#history].reverse().find((entry) => entry.taskId === taskId && entry.to === "validated");
      if (validator?.actorId === actor.id) {
        return { ok: false, reason: "The validator cannot approve the same task; a second independent reviewer is required." };
      }
    }
    if ((transition === "start" || transition === "complete" || transition === "fail" || transition === "retry") &&
      !(isOwnerOrAdmin || isAssignedAgent || isOrchestrator)) {
      return { ok: false, reason: "Only the assigned agent, orchestrator, or authorized administrator may update execution state." };
    }

    const record: TaskTransitionRecord = Object.freeze({
      transitionId,
      taskId,
      taskVersion: current.version,
      taskAction: current.request.action,
      from: current.status,
      to: next,
      actorId: actor.id,
      actorKind: actor.kind,
      at,
      reason: reason.trim(),
    });
    const updated: GovernedTask = Object.freeze({
      ...current,
      status: next,
      updatedAt: at,
      version: current.version + 1,
    });
    this.#history.push(record);
    this.#tasks.set(taskId, updated);
    return { ok: true, task: updated, record, reason: "Transition recorded." };
  }
}
