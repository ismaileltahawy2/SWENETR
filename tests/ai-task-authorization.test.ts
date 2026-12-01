import { describe, expect, test } from "bun:test";
import { authorizeAiTask, resourceOwnerLookupKey } from "../src/lib/ai/task-authorization";

const task = {
  schemaVersion: 1,
  taskId: "11111111-1111-4111-8111-111111111111",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "user-1" },
  tenantId: "tenant-1",
  intent: "read_merchant_order",
  mode: "read" as const,
  resourceScope: [{
    type: "merchant_order",
    id: "order-1",
    tenantId: "tenant-1",
    expectedVersion: "v1",
  }],
  capabilityIds: ["orders.merchant.read-own"],
  policyVersion: "policy-v1",
  correlationId: "22222222-2222-4222-8222-222222222222",
  createdAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:05:00.000Z",
};

const context = {
  authenticated: true,
  actorId: "user-1",
  role: "merchant" as const,
  tenantId: "tenant-1",
  now: "2026-11-13T10:02:00.000Z",
  resourceOwners: { [resourceOwnerLookupKey("merchant_order", "order-1")]: "user-1" },
};

describe("SWENETR AI task authorization preflight", () => {
  test("resource owner keys preserve tuple boundaries when identifiers contain delimiters", () => {
    expect(resourceOwnerLookupKey("resource:type", "id")).not.toBe(
      resourceOwnerLookupKey("resource", "type:id"),
    );
  });

  test("allows a valid role-, tenant-, owner- and resource-scoped read task", () => {
    expect(authorizeAiTask(task, context)).toEqual({
      allowed: true,
      taskId: task.taskId,
      effect: "read",
    });
  });

  test("allows the public merchant directory without requiring private account ownership binding", () => {
    const publicDirectoryTask = {
      ...task,
      intent: "merchants.public.directory.read",
      resourceScope: [{ type: "public_merchant_summary", id: "merchants", tenantId: "tenant-1" }],
      capabilityIds: ["merchants.public.directory.read"],
    };
    expect(authorizeAiTask(publicDirectoryTask, {
      ...context,
      role: "customer",
      resourceOwners: {},
    })).toMatchObject({ allowed: true, effect: "read" });
  });

  test("rejects accessor-backed task input without invoking getters", () => {
    let getterCalls = 0;
    const hostileTask = Object.defineProperty({ ...task }, "taskId", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return task.taskId;
      },
    });
    expect(authorizeAiTask(hostileTask, context)).toEqual({
      allowed: false,
      reason: "invalid_task",
    });
    expect(getterCalls).toBe(0);
  });

  test("rejects unauthenticated, mismatched actor and mismatched tenant", () => {
    expect(authorizeAiTask(task, { ...context, authenticated: false })).toEqual({
      allowed: false, reason: "unauthenticated",
    });
    expect(authorizeAiTask(task, { ...context, actorId: "user-2" })).toEqual({
      allowed: false, reason: "identity_mismatch",
    });
    expect(authorizeAiTask(task, { ...context, tenantId: "tenant-2" })).toEqual({
      allowed: false, reason: "tenant_mismatch",
    });
  });

  test("rejects agent principals until an independent delegation identity is verified", () => {
    expect(authorizeAiTask({
      ...task,
      principal: { kind: "agent", id: "user-1" },
    }, context)).toEqual({ allowed: false, reason: "identity_mismatch" });
  });

  test("rejects expired tasks and invalid evaluation clocks", () => {
    expect(authorizeAiTask(task, { ...context, now: "2026-11-13T10:05:00.000Z" })).toEqual({
      allowed: false, reason: "task_expired",
    });
    expect(authorizeAiTask(task, { ...context, now: "not-a-date" })).toEqual({
      allowed: false, reason: "invalid_clock",
    });
  });

  test("rejects future-dated and excessively long-lived task envelopes", () => {
    expect(authorizeAiTask(task, {
      ...context,
      now: "2026-11-13T09:58:59.000Z",
    })).toEqual({ allowed: false, reason: "task_window_invalid" });
    expect(authorizeAiTask({
      ...task,
      expiresAt: "2026-11-13T10:16:00.000Z",
    }, context)).toEqual({ allowed: false, reason: "task_window_invalid" });
  });

  test("does not accept legacy delimiter-based owner keys", () => {
    expect(authorizeAiTask(task, {
      ...context,
      resourceOwners: { "merchant_order:order-1": "user-1" },
    })).toEqual({ allowed: false, reason: "resource_owner_unresolved" });
  });

  test("ignores inherited resource-owner facts", () => {
    const key = resourceOwnerLookupKey("merchant_order", "order-1");
    const inheritedOwners = Object.create({ [key]: "user-1" }) as Record<string, string | null>;
    expect(authorizeAiTask(task, { ...context, resourceOwners: inheritedOwners }))
      .toEqual({ allowed: false, reason: "resource_owner_unresolved" });
  });

  test("does not invoke accessor-backed resource-owner facts", () => {
    const key = resourceOwnerLookupKey("merchant_order", "order-1");
    let getterCalls = 0;
    const owners = Object.defineProperty({}, key, {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "user-1";
      },
    }) as Record<string, string | null>;
    expect(authorizeAiTask(task, { ...context, resourceOwners: owners }))
      .toEqual({ allowed: false, reason: "resource_owner_unresolved" });
    expect(getterCalls).toBe(0);
  });

  test("rejects owner mismatch and unresolved private-resource ownership", () => {
    expect(authorizeAiTask(task, {
      ...context,
      resourceOwners: { [resourceOwnerLookupKey("merchant_order", "order-1")]: "user-2" },
    })).toEqual({ allowed: false, reason: "capability_denied" });
    expect(authorizeAiTask(task, { ...context, resourceOwners: {} })).toEqual({
      allowed: false, reason: "resource_owner_unresolved",
    });
  });

  test("rejects capability/resource confusion and task/capability mode mismatch", () => {
    expect(authorizeAiTask({
      ...task,
      resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1" }],
    }, context)).toEqual({ allowed: false, reason: "capability_denied" });
    expect(authorizeAiTask({
      ...task,
      mode: "prepare",
    }, context)).toEqual({ allowed: false, reason: "capability_mode_mismatch" });
  });

  test("never authorizes execution while the registry has no executable capabilities", () => {
    expect(authorizeAiTask({
      ...task,
      mode: "execute",
      approvalRef: "approval-1",
      idempotencyKey: "stable-key-0001",
    }, context)).toEqual({ allowed: false, reason: "execution_disabled" });
  });

  test("authorizes a customer timeline only against an explicitly resolved owned order", () => {
    const timelineTask = {
      ...task,
      intent: "orders.customer.timeline.read-own",
      resourceScope: [{ type: "customer_order", id: "order-1", tenantId: "tenant-1" }],
      capabilityIds: ["orders.customer.timeline.read-own"],
    };
    expect(authorizeAiTask(timelineTask, {
      ...context,
      role: "customer",
      resourceOwners: { [resourceOwnerLookupKey("customer_order", "order-1")]: "user-1" },
    })).toMatchObject({ allowed: true, effect: "read" });
    expect(authorizeAiTask(timelineTask, {
      ...context,
      role: "customer",
      resourceOwners: {},
    })).toEqual({ allowed: false, reason: "resource_owner_unresolved" });
  });

  test("allows supplier preparation only for its own supplier workspace", () => {
    const supplierTask = {
      ...task,
      principal: { kind: "human" as const, id: "supplier-1" },
      intent: "prepare_supplier_offer",
      mode: "prepare" as const,
      resourceScope: [{ type: "supplier_workspace", id: "supplier-1", tenantId: "tenant-1" }],
      capabilityIds: ["supplier.workspace.prepare"],
    };
    expect(authorizeAiTask(supplierTask, {
      ...context,
      actorId: "supplier-1",
      role: "supplier",
      resourceOwners: { [resourceOwnerLookupKey("supplier_workspace", "supplier-1")]: "supplier-1" },
    })).toMatchObject({ allowed: true, effect: "prepare_only" });
  });
  test("allows public platform statistics without resolving a private resource owner", () => {
    const publicStatsTask = {
      ...task,
      intent: "platform.public.stats.read",
      resourceScope: [{ type: "public_platform_stats", id: "platform", tenantId: "tenant-1" }],
      capabilityIds: ["platform.public.stats.read"],
    };
    expect(authorizeAiTask(publicStatsTask, {
      ...context,
      resourceOwners: {},
    })).toMatchObject({ allowed: true, effect: "read" });
  });


});
