import { describe, expect, test } from "bun:test";
import { createOwnerMonitoringSnapshot, type MonitorTask } from "../src/lib/agents/monitoring";
import type { AuditEvent, Principal } from "../src/lib/agents/governance";

const owner: Principal = { id: "owner-1", kind: "owner", authenticatedByServer: true };
const forgedOwner: Principal = { id: "owner-1", kind: "owner", authenticatedByServer: false };
const task = (overrides: Partial<MonitorTask> = {}): MonitorTask => ({
  request: { taskId: "task-1", agentId: "MOS-03", tenantId: "store-a", risk: "critical", action: "payment:refund" },
  status: "running",
  updatedAt: "2026-10-19T02:00:00.000Z",
  ...overrides,
});
const event = (overrides: Partial<AuditEvent> = {}): AuditEvent => ({
  eventId: "evt-1", occurredAt: "2026-10-19T02:00:00.000Z",
  actorId: "PAY-04", actorKind: "agent", action: "payment:refund",
  tenantId: "store-a", outcome: "denied",
  reason: "Potential secret token=do-not-return",
  ...overrides,
});

describe("SWENETR owner monitoring projection", () => {
  test("global snapshot requires server-verified owner identity", () => {
    expect(() => createOwnerMonitoringSnapshot(forgedOwner, [], [])).toThrow("server-authenticated owner");
    expect(() => createOwnerMonitoringSnapshot({ ...owner, id: " " }, [], [])).toThrow("server-authenticated owner");
  });

  test("rejects unknown runtime roles at the monitoring boundary", () => {
    const unknownRole = { ...owner, kind: "support-root" as Principal["kind"] };
    expect(() => createOwnerMonitoringSnapshot(unknownRole, [], [])).toThrow("server-authenticated owner");
  });

  test("summarizes task state and active agents across the network", () => {
    const snapshot = createOwnerMonitoringSnapshot(owner, [
      task(),
      task({ request: { ...task().request, taskId: "task-2", agentId: "ACC-01", risk: "low" }, status: "queued" }),
      task({ request: { ...task().request, taskId: "task-3", risk: "high" }, status: "completed" }),
    ], [], "2026-10-19T02:01:00.000Z");
    expect(snapshot.totalTasks).toBe(3);
    expect(snapshot.tasksByStatus.running).toBe(1);
    expect(snapshot.tasksByStatus.queued).toBe(1);
    expect(snapshot.tasksByStatus.completed).toBe(1);
    expect(snapshot.highRiskOpenTasks).toBe(1);
    expect(snapshot.activeAgents).toEqual(["MOS-03"]);
  });

  test("audit projection sorts recent events and omits raw reason content", () => {
    const snapshot = createOwnerMonitoringSnapshot(owner, [], [
      event(),
      event({ eventId: "evt-2", occurredAt: "2026-10-19T02:02:00.000Z", reason: "password=do-not-return" }),
    ]);
    expect(snapshot.recentAuditEvents[0]?.eventId).toBe("evt-2");
    expect(JSON.stringify(snapshot)).not.toContain("do-not-return");
    expect(snapshot.recentAuditEvents).toHaveLength(2);
  });

  test("sorts audit events by parsed instant and rejects malformed timestamps", () => {
    const snapshot = createOwnerMonitoringSnapshot(owner, [], [
      event({ eventId: "evt-offset", occurredAt: "2026-10-19T04:00:00+02:00" }),
      event({ eventId: "evt-utc", occurredAt: "2026-10-19T01:30:00Z" }),
    ], "2026-10-19T02:10:00.000Z");
    expect(snapshot.recentAuditEvents.map((item) => item.eventId)).toEqual(["evt-offset", "evt-utc"]);

    expect(() => createOwnerMonitoringSnapshot(owner, [], [], "not-a-date"))
      .toThrow("snapshot timestamp must be a valid date-time");
    expect(() => createOwnerMonitoringSnapshot(owner, [], [], "2026-10-19"))
      .toThrow("snapshot timestamp must be a valid date-time");
    expect(() => createOwnerMonitoringSnapshot(owner, [], [], "2026-02-30T10:00:00Z"))
      .toThrow("snapshot timestamp must be a valid date-time");
    expect(() => createOwnerMonitoringSnapshot(owner, [], [
      event({ eventId: "evt-invalid", occurredAt: "not-a-date" }),
    ])).toThrow("audit events must have valid date-time timestamps");
    expect(() => createOwnerMonitoringSnapshot(owner, [], [
      event({ eventId: "evt-date-only", occurredAt: "2026-10-19" }),
    ])).toThrow("audit events must have valid date-time timestamps");
  });
  test("rejects unreasonable event limits", () => {
    expect(() => createOwnerMonitoringSnapshot(owner, [], [], undefined, 500)).toThrow("between 1 and 200");
  });
});
