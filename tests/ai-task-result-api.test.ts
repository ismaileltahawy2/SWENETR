import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const source = readFileSync("src/lib/api/commerce.functions.ts", "utf8");
const routeSource = readFileSync("src/routes/ai.tsx", "utf8");
const eventQuerySource = readFileSync("src/lib/ai/task-state-event-queries.ts", "utf8");

describe("AI task result API read boundaries", () => {
  test("task history maps the selected creation timestamp", () => {
    expect(source).toContain("r.created_at AS task_created_at");
    expect(source).toContain("createdAt: row.task_created_at");
    expect(source).toContain("CASE WHEN r.state IN ('succeeded','failed','rejected') THEN x.status ELSE NULL END AS result_status");
  });

  test("stored result retrieval requires a terminal task state", () => {
    const start = source.indexOf("export const getMyAiTaskResult");
    const end = source.indexOf("/** Admin-only queue", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const handler = source.slice(start, end);
    expect(handler).toContain("r.state,x.result_json");
    expect(handler).toContain('if (!["succeeded","failed","rejected"].includes(row.state) || !row.result_json)');
  });
  test("task event history is scoped to the authenticated task owner", () => {
    const start = source.indexOf("export const listMyAiTaskStateEvents");
    const end = source.indexOf("/** Return a persisted result", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const handler = source.slice(start, end);
    expect(handler).toContain("listOwnedAiTaskStateEvents(db");
    expect(handler).toContain("tenantId: actor.id");
    expect(handler).toContain("principalId: actor.id");
    expect(eventQuerySource).toContain("JOIN ai_task_runs r ON r.task_id=e.task_id");
    expect(eventQuerySource).toContain("r.tenant_id=?");
    expect(eventQuerySource).toContain("r.principal_kind='human' AND r.principal_id=?");
    expect(eventQuerySource).toContain("ORDER BY e.version DESC LIMIT 50");
    expect(eventQuerySource).toContain("[...(rows.results ?? [])].reverse().map");
    expect(eventQuerySource).not.toContain("actor_id");
  });

  test("AI workspace exposes the owner-scoped state history without actor identifiers", () => {
    expect(routeSource).toContain("listMyAiTaskStateEvents");
    expect(routeSource).toContain("عرض سجل انتقالات المهمة");
    expect(routeSource).toContain("selectedTaskEvents.events.map");
    expect(routeSource).toContain("TASK_STATE_LABELS[event.toState]");
    expect(routeSource).toContain("selectedTaskEvents.events.length === 0");
    expect(routeSource).toContain("event.fromState");
    expect(routeSource).toContain("TASK_STATE_LABELS[task.state]");
    expect(routeSource).toContain("TASK_MODE_LABELS[task.mode]");
    expect(routeSource).not.toContain("event.actorId");
  });


  test("read API capability validation is derived from the canonical registry", () => {
    const start = source.indexOf("export const readAiCommerceResource");
    const end = source.indexOf("export const prepareAiSupplierWorkspace", start);
    const handler = source.slice(start, end);
    expect(source).toContain('import { isReadCapabilityId, type ReadCapabilityId } from "../ai/capability-registry"');
    expect(handler).toContain("capabilityId: z.custom<ReadCapabilityId>(isReadCapabilityId)");
    expect(handler).not.toContain("capabilityId: z.enum([");
    expect(handler).toContain("capabilityId: request.capabilityId,");
    expect(handler).not.toContain("request.capabilityId as AiUserCapability");
    expect(handler).toContain("const unsupportedCapability: never = capabilityId");
  });

});
