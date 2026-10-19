/**
 * SWENETR operational monitoring projection.
 *
 * Produces a metadata-only snapshot for the owner dashboard. It deliberately
 * excludes raw reasons, credentials, payment details, and arbitrary payloads.
 * Production must source inputs from authorized server-side queries.
 */
import { isValidPrincipalKind, type AuditEvent, type Principal, type TaskRequest } from "./governance";
import type { TaskStatus } from "./task-lifecycle";

export interface MonitorTask {
  readonly request: Pick<TaskRequest, "taskId" | "agentId" | "tenantId" | "risk" | "action">;
  readonly status: TaskStatus;
  readonly updatedAt: string;
}

export interface MonitorAuditEvent {
  readonly eventId: string;
  readonly occurredAt: string;
  readonly actorId: string;
  readonly actorKind: AuditEvent["actorKind"];
  readonly action: AuditEvent["action"];
  readonly tenantId?: string;
  readonly outcome: AuditEvent["outcome"];
}

export interface MonitoringSnapshot {
  readonly generatedAt: string;
  readonly totalTasks: number;
  readonly tasksByStatus: Readonly<Record<TaskStatus, number>>;
  readonly highRiskOpenTasks: number;
  readonly activeAgents: readonly string[];
  readonly recentAuditEvents: readonly MonitorAuditEvent[];
}

const OPEN_STATUSES = new Set<TaskStatus>(["proposed", "validated", "awaiting_approval", "approved", "queued", "running", "failed"]);

// Require an explicit ISO-8601 date-time and timezone; Date.parse alone also
// accepts ambiguous date-only strings and normalizes some impossible dates.
function isValidDateTime(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/i.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function createOwnerMonitoringSnapshot(
  principal: Principal,
  tasks: readonly MonitorTask[],
  auditEvents: readonly AuditEvent[],
  generatedAt = new Date().toISOString(),
  recentLimit = 50,
): MonitoringSnapshot {
  if (!isValidPrincipalKind(principal.kind) || principal.kind !== "owner" || !principal.authenticatedByServer || !principal.id.trim()) {
    throw new Error("Global monitoring requires a server-authenticated owner.");
  }
  if (!Number.isInteger(recentLimit) || recentLimit < 1 || recentLimit > 200) {
    throw new Error("Recent event limit must be an integer between 1 and 200.");
  }
  if (!isValidDateTime(generatedAt)) {
    throw new Error("Monitoring snapshot timestamp must be a valid date-time.");
  }
  if (auditEvents.some((event) => !isValidDateTime(event.occurredAt))) {
    throw new Error("Monitoring audit events must have valid date-time timestamps.");
  }

  const statuses: TaskStatus[] = [
    "proposed", "validated", "awaiting_approval", "approved", "queued",
    "running", "completed", "rejected", "failed", "cancelled",
  ];
  const tasksByStatus = Object.fromEntries(statuses.map((status) => [status, 0])) as Record<TaskStatus, number>;
  for (const task of tasks) tasksByStatus[task.status] += 1;

  const activeAgents = [...new Set(tasks
    .filter((task) => task.status === "running")
    .map((task) => task.request.agentId))].sort();

  const recentAuditEvents = auditEvents
    .slice()
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) ||
      b.eventId.localeCompare(a.eventId))
    .slice(0, recentLimit)
    .map((event) => Object.freeze({
      eventId: event.eventId,
      occurredAt: event.occurredAt,
      actorId: event.actorId,
      actorKind: event.actorKind,
      action: event.action,
      ...(event.tenantId ? { tenantId: event.tenantId } : {}),
      outcome: event.outcome,
    }));

  return Object.freeze({
    generatedAt,
    totalTasks: tasks.length,
    tasksByStatus: Object.freeze(tasksByStatus),
    highRiskOpenTasks: tasks.filter((task) =>
      OPEN_STATUSES.has(task.status) &&
      (task.request.risk === "high" || task.request.risk === "critical")
    ).length,
    activeAgents: Object.freeze(activeAgents),
    recentAuditEvents: Object.freeze(recentAuditEvents),
  });
}
