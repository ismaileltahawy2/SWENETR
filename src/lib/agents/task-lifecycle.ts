/**
 * SWENETR task lifecycle policy.
 *
 * In-memory reference implementation only. Production must serialize transitions
 * in a trusted backend transaction and persist immutable history durably.
 */
import type { Principal, TaskRequest } from "./governance";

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

export class TaskLifecycle {
  #tasks = new Map<string, GovernedTask>();
  #history: TaskTransitionRecord[] = [];

  create(request: TaskRequest, actor: Principal, at = new Date().toISOString()): GovernedTask {
    if (!actor.authenticatedByServer) throw new Error("Task creation requires a server-authenticated principal.");
    if (!request.taskId.trim() || !request.agentId.trim() || !request.requesterId.trim()) {
      throw new Error("Task ID, requester ID, and agent ID are required.");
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

  get(taskId: string): GovernedTask | undefined {
    return this.#tasks.get(taskId);
  }

  history(taskId: string, actor: Principal): readonly TaskTransitionRecord[] {
    if (!actor.authenticatedByServer) throw new Error("Task history read is not authorized.");
    const task = this.#tasks.get(taskId);
    if (!task) throw new Error("Unknown task.");
    const owner = actor.kind === "owner" && actor.authenticatedByServer;
    const scoped = Boolean(actor.tenantId && actor.tenantId === task.request.tenantId);
    const involved = actor.id === task.request.requesterId || actor.id === task.request.agentId;
    if (!owner && !scoped && !involved) throw new Error("Task history read is not authorized.");
    return this.#history.filter((entry) => entry.taskId === taskId).slice();
  }

  transition(
    taskId: string,
    transition: TaskTransition,
    actor: Principal,
    reason: string,
    at = new Date().toISOString(),
    transitionId = `${taskId}:v${(this.#tasks.get(taskId)?.version ?? -1) + 1}`,
  ): TransitionResult {
    const current = this.#tasks.get(taskId);
    if (!current) return { ok: false, reason: "Unknown task." };
    if (!actor.authenticatedByServer) return { ok: false, reason: "Transition requires a server-authenticated principal." };
    if (!reason.trim()) return { ok: false, reason: "A transition reason is required." };
    if (/password|secret|token|card_number|cvv/i.test(reason)) {
      return { ok: false, reason: "Potential secret in transition reason; redact before recording." };
    }

    const next = NEXT_STATUS[current.status][transition];
    if (!next) return { ok: false, reason: `Transition '${transition}' is invalid from '${current.status}'.` };
    if (this.#history.some((entry) => entry.transitionId === transitionId)) {
      return { ok: false, reason: "Duplicate transition ID." };
    }

    if (transition === "validate" && actor.id === current.request.agentId) {
      return { ok: false, reason: "An agent cannot validate its own work." };
    }
    if (transition === "approve" || transition === "reject" && current.status === "awaiting_approval") {
      if (!APPROVAL_ROLES.has(actor.kind)) {
        return { ok: false, reason: "Only an authorized owner, administrator, or independent reviewer may decide an approval." };
      }
      if (actor.id === current.request.agentId || actor.id === current.request.requesterId) {
        return { ok: false, reason: "The requester or assigned agent cannot approve its own work." };
      }
    }
    if ((transition === "start" || transition === "complete" || transition === "fail") &&
      actor.kind === "agent" && actor.id !== current.request.agentId) {
      return { ok: false, reason: "Only the assigned agent may update its execution state." };
    }

    const record: TaskTransitionRecord = Object.freeze({
      transitionId,
      taskId,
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
