import { describe, expect, test } from "bun:test";
import { createSessionBoundAiTask } from "../src/lib/ai/server-task-factory";

const ids = () => {
  let next = 0;
  return () => (++next === 1
    ? "11111111-1111-4111-8111-111111111111"
    : "22222222-2222-4222-8222-222222222222");
};

describe("server-generated AI task envelopes", () => {
  test("derives principal, tenant, scope, policy and expiry from trusted session context", () => {
    const generated = createSessionBoundAiTask({
      actor: { id: "merchant-1", role: "merchant" },
      capabilityId: "orders.merchant.read-own",
      now: "2026-11-13T12:00:00.000Z",
      idempotencyKey: "request-12345678",
      createId: ids(),
    });
    expect(generated).not.toBeNull();
    expect(generated?.task).toMatchObject({
      principal: { kind: "human", id: "merchant-1" },
      tenantId: "merchant-1",
      intent: "orders.merchant.read-own",
      mode: "read",
      resourceScope: [{ type: "merchant_order", id: "merchant-1", tenantId: "merchant-1" }],
      capabilityIds: ["orders.merchant.read-own"],
      idempotencyKey: "request-12345678",
      policyVersion: "commerce-ai-v1",
      createdAt: "2026-11-13T12:00:00.000Z",
      expiresAt: "2026-11-13T12:05:00.000Z",
    });
  });

  test("allows public catalog reads while keeping tenant identity server-derived", () => {
    const generated = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "catalog.public.read",
      now: "2026-11-13T12:00:00.000Z",
      idempotencyKey: "request-12345678",
      createId: ids(),
    });
    expect(generated?.resource).toEqual({
      type: "public_catalog_product", id: "catalog", tenantId: "customer-1",
    });
    expect(generated?.task.tenantId).toBe("customer-1");
  });

  test("rejects role/capability mismatches and invalid server clocks", () => {
    expect(createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "orders.merchant.read-own",
      now: "2026-11-13T12:00:00.000Z",
      idempotencyKey: "request-12345678",
      createId: ids(),
    })).toBeNull();
    expect(createSessionBoundAiTask({
      actor: { id: "supplier-1", role: "supplier" },
      capabilityId: "supplier.workspace.prepare",
      now: "not-a-time",
      idempotencyKey: "request-12345678",
      createId: ids(),
    })).toBeNull();
  });

  test("binds customer timeline reads to the requested order resource", () => {
    const generated = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "orders.customer.timeline.read-own",
      resourceId: "order-123",
      now: "2026-11-13T12:00:00.000Z",
      idempotencyKey: "request-12345678",
      createId: ids(),
    });
    expect(generated?.resource).toEqual({
      type: "customer_order", id: "order-123", tenantId: "customer-1",
    });
    expect(createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "orders.customer.timeline.read-own",
      now: "2026-11-13T12:00:00.000Z",
      idempotencyKey: "request-12345678",
      createId: ids(),
    })).toBeNull();
  });

  test("binds merchant timeline reads to the requested merchant order", () => {
    const generated = createSessionBoundAiTask({
      actor: { id: "merchant-1", role: "merchant" },
      capabilityId: "orders.merchant.timeline.read-own",
      resourceId: "order-789",
      now: "2026-11-13T12:00:00.000Z",
      idempotencyKey: "request-merchant-123",
      createId: ids(),
    });
    expect(generated?.resource).toEqual({
      type: "merchant_order", id: "order-789", tenantId: "merchant-1",
    });
    expect(createSessionBoundAiTask({
      actor: { id: "merchant-1", role: "merchant" },
      capabilityId: "orders.merchant.timeline.read-own",
      now: "2026-11-13T12:00:00.000Z",
      idempotencyKey: "request-merchant-123",
      createId: ids(),
    })).toBeNull();
  });

  test("creates a profile-only supplier prepare task, not an executable task", () => {
    const generated = createSessionBoundAiTask({
      actor: { id: "supplier-1", role: "supplier" },
      capabilityId: "supplier.workspace.prepare",
      now: "2026-11-13T12:00:00.000Z",
      idempotencyKey: "request-12345678",
      createId: ids(),
    });
    expect(generated?.task).toMatchObject({
      mode: "prepare",
      capabilityIds: ["supplier.workspace.prepare"],
      resourceScope: [{ type: "supplier_workspace", id: "supplier-1" }],
    });
    expect(generated?.task.mode).not.toBe("execute");
  });
  test("derives every registered capability from the canonical registry", async () => {
    const { AGENT_CAPABILITIES } = await import("../src/lib/ai/capability-registry");
    const entries = Object.values(AGENT_CAPABILITIES);
    for (const entry of entries) {
      const role = entry.allowedRoles[0];
      expect(role).toBeDefined();
      const timeline = entry.id === "orders.customer.timeline.read-own" ||
        entry.id === "orders.merchant.timeline.read-own";
      const generated = createSessionBoundAiTask({
        actor: { id: "registry-actor", role: role! },
        capabilityId: entry.id,
        resourceId: timeline ? "registry-order" : undefined,
        now: "2026-11-13T12:00:00.000Z",
        idempotencyKey: "registry-request-123",
        createId: ids(),
      });
      expect(generated?.resource.type).toBe(entry.resourceTypes[0]);
      expect(generated?.task.mode).toBe(entry.mode);
    }
  });

  test("binds public platform statistics to the public platform collection", () => {
    const generated = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "platform.public.stats.read",
      now: "2026-11-13T12:00:00.000Z",
      idempotencyKey: "request-platform-123",
      createId: ids(),
    });
    expect(generated?.resource).toEqual({
      type: "public_platform_stats", id: "platform", tenantId: "customer-1",
    });
  });


});
