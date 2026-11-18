import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { AI_ACTION_COMMANDS, getAiActionCommand } from "../src/lib/ai/action-command-registry";
import {
  canonicalizeAiActionPayload,
  deriveAiActionManifestDigest,
  validateAiActionManifest,
  validateAiActionCommandBinding,
} from "../src/lib/ai/action-manifest-contract";

const task = {
  schemaVersion: 1 as const,
  taskId: "44444444-4444-4444-8444-444444444444",
  parentTaskId: null,
  principal: { kind: "human" as const, id: "merchant-1" },
  tenantId: "merchant-1",
  intent: "orders.merchant.command",
  mode: "execute" as const,
  resourceScope: [{
    type: "merchant_order",
    id: "order-1",
    tenantId: "merchant-1",
    expectedVersion: "v7",
  }],
  capabilityIds: ["orders.merchant.read-own"],
  policyVersion: "commerce-ai-v1",
  correlationId: "55555555-5555-4555-8555-555555555555",
  idempotencyKey: "order-command-1",
  approvalRef: "approval-order-1",
  createdAt: "2026-11-13T10:00:00.000Z",
  expiresAt: "2026-11-13T10:05:00.000Z",
};

const unsigned = {
  schemaVersion: 1 as const,
  manifestId: "66666666-6666-4666-8666-666666666666",
  taskId: task.taskId,
  tenantId: task.tenantId,
  requesterId: task.principal.id,
  capabilityId: task.capabilityIds[0],
  actionType: "orders.fulfillment.prepare",
  resourceType: "merchant_order",
  resourceId: "order-1",
  expectedVersion: "v7",
  policyVersion: task.policyVersion,
  payload: { fulfillment: { method: "merchant_delivery", quantity: 2 }, note: "confirm stock" },
  createdAt: "2026-11-13T10:01:00.000Z",
};

const digest = await deriveAiActionManifestDigest(unsigned);
const manifest = { ...unsigned, manifestDigest: digest };

describe("immutable AI action manifest contract", () => {
  test("the domain command allow-list remains empty until a real owner-domain contract exists", () => {
    expect(Object.keys(AI_ACTION_COMMANDS)).toHaveLength(0);
    expect(getAiActionCommand("orders.fulfillment.prepare")).toBeUndefined();
  });

  test("keeps action-manifest validation V1-only until release-bound V2 is implemented", async () => {
    const v2Task: Record<string, unknown> = {
      ...task,
      schemaVersion: 2,
      policyReleaseId: "commerce-ai-v1",
      policyManifestDigest: "sha256:" + "a".repeat(64),
    };
    delete v2Task.policyVersion;
    await expect(validateAiActionManifest(v2Task, manifest)).resolves.toEqual({
      accepted: false,
      reason: "invalid_task",
    });
  });

  test("owner command binding requires matching capability, risk, resource, payload and fresh version", () => {
    const capability = {
      id: "orders.merchant.fulfill", version: 1 as const, domain: "orders" as const,
      mode: "execute" as const, risk: "material" as const, scope: "same_tenant" as const,
      resourceTypes: ["merchant_order"], allowedRoles: ["merchant"] as const,
      executionEnabled: false as const, description: "Test-only command capability",
    };
    const command = {
      actionType: "orders.fulfillment.prepare", capabilityId: capability.id,
      resourceTypes: ["merchant_order"], risk: "material" as const,
      payloadSchema: z.object({ status: z.enum(["ready", "held"]) }).strict(),
      requiresFreshResourceVersion: true as const, executionEnabled: false as const,
    };
    const proposal = { capabilityId: capability.id, resourceType: "merchant_order",
      expectedVersion: "v7", payload: { status: "ready" } };
    expect(validateAiActionCommandBinding(proposal, command, capability)).toBeNull();
    expect(validateAiActionCommandBinding({ ...proposal, capabilityId: "orders.other" }, command, capability))
      .toBe("command_capability_mismatch");
    expect(validateAiActionCommandBinding({ ...proposal, resourceType: "customer_order" }, command, capability))
      .toBe("command_resource_mismatch");
    expect(validateAiActionCommandBinding(proposal, { ...command, risk: "low" }, capability))
      .toBe("command_risk_mismatch");
    expect(validateAiActionCommandBinding({ ...proposal, expectedVersion: null }, command, capability))
      .toBe("resource_version_required");
    expect(validateAiActionCommandBinding({ ...proposal, payload: { status: "unknown" } }, command, capability))
      .toBe("command_payload_invalid");
  });

  test("does not execute top-level manifest accessors during digest derivation", async () => {
    let getterCalled = false;
    const hostileManifest = Object.defineProperty({ ...unsigned }, "requesterId", {
      enumerable: true,
      get() {
        getterCalled = true;
        throw new Error("manifest getter must not execute");
      },
    });

    await expect(deriveAiActionManifestDigest(hostileManifest)).rejects.toThrow();
    expect(getterCalled).toBe(false);
  });

  test("rejects direct command-binding accessor payloads without invoking getters", () => {
    let getterCalls = 0;
    const hostilePayload = Object.defineProperty({}, "status", {
      enumerable: true,
      get() { getterCalls += 1; return "ready"; },
    });
    const capability = {
      id: "orders.merchant.fulfill", version: 1 as const, domain: "orders" as const,
      mode: "execute" as const, risk: "material" as const, scope: "same_tenant" as const,
      resourceTypes: ["merchant_order"], allowedRoles: ["merchant"] as const,
      executionEnabled: false as const, description: "Test-only command capability",
    };
    const command = {
      actionType: "orders.fulfillment.prepare", capabilityId: capability.id,
      resourceTypes: ["merchant_order"], risk: "material" as const,
      payloadSchema: z.object({ status: z.enum(["ready", "held"]) }).strict(),
      requiresFreshResourceVersion: true as const, executionEnabled: false as const,
    };
    expect(validateAiActionCommandBinding({
      capabilityId: capability.id, resourceType: "merchant_order",
      expectedVersion: "v7", payload: hostilePayload,
    }, command, capability)).toBe("command_payload_invalid");
    expect(getterCalls).toBe(0);
  });

  test("validates the canonical proposal digest before requiring a registered command", async () => {
    await expect(validateAiActionManifest(task, manifest)).resolves.toEqual({
      accepted: false,
      reason: "unknown_action_type",
    });
  });

  test("rejects accessor-backed payload data without executing getters", async () => {
    let getterCalled = false;
    const hostilePayload = Object.defineProperty({ fulfillment: { method: "merchant_delivery", quantity: 2 } }, "note", {
      enumerable: true,
      get() {
        getterCalled = true;
        throw new Error("payload getter must not execute");
      },
    });

    expect(() => canonicalizeAiActionPayload(hostilePayload)).toThrow();
    await expect(validateAiActionManifest(task, {
      ...manifest,
      payload: hostilePayload,
    })).resolves.toEqual({ accepted: false, reason: "invalid_manifest" });
    expect(getterCalled).toBe(false);
  });

  test("rejects symbol and inherited object data in canonical payloads", () => {
    expect(() => canonicalizeAiActionPayload({
      value: "safe",
      [Symbol("hidden")]: "not JSON",
    })).toThrow();
    expect(() => canonicalizeAiActionPayload(
      Object.assign(Object.create({ inherited: "not JSON" }), { value: "safe" }),
    )).toThrow();
  });

  test("rejects a payload changed after the manifest digest was calculated", async () => {
    await expect(validateAiActionManifest(task, {
      ...manifest,
      payload: { ...manifest.payload, note: "different action" },
    })).resolves.toEqual({ accepted: false, reason: "manifest_digest_mismatch" });
  });

  test("rejects a different task, tenant, requester, policy or target resource", async () => {
    await expect(validateAiActionManifest({ ...task, taskId: "77777777-7777-4777-8777-777777777777" }, manifest))
      .resolves.toEqual({ accepted: false, reason: "task_identity_mismatch" });
    await expect(validateAiActionManifest(task, { ...manifest, tenantId: "other-tenant" }))
      .resolves.toEqual({ accepted: false, reason: "task_identity_mismatch" });
    await expect(validateAiActionManifest(task, { ...manifest, requesterId: "other-user" }))
      .resolves.toEqual({ accepted: false, reason: "task_identity_mismatch" });
    await expect(validateAiActionManifest(task, { ...manifest, policyVersion: "policy-v2" }))
      .resolves.toEqual({ accepted: false, reason: "task_identity_mismatch" });
    await expect(validateAiActionManifest(task, { ...manifest, resourceId: "order-2" }))
      .resolves.toEqual({ accepted: false, reason: "resource_scope_mismatch" });
    await expect(validateAiActionManifest(task, { ...manifest, expectedVersion: "v8" }))
      .resolves.toEqual({ accepted: false, reason: "resource_scope_mismatch" });
  });

  test("rejects a capability absent from the task and all non-execute task modes", async () => {
    await expect(validateAiActionManifest(task, {
      ...manifest,
      capabilityId: "inventory.merchant.read-own",
    })).resolves.toEqual({ accepted: false, reason: "capability_not_granted" });
    await expect(validateAiActionManifest({ ...task, mode: "read" }, manifest))
      .resolves.toEqual({ accepted: false, reason: "task_not_executable" });
  });

  test("rejects proposals outside the task deadline and non-canonical payload ordering", async () => {
    const late = {
      ...unsigned,
      createdAt: "2026-11-13T10:06:00.000Z",
    };
    await expect(validateAiActionManifest(task, {
      ...late,
      manifestDigest: await deriveAiActionManifestDigest(late),
    })).resolves.toEqual({ accepted: false, reason: "manifest_outside_task_window" });

    const nonCanonical = {
      ...manifest,
      payload: { note: "confirm stock", fulfillment: { quantity: 2, method: "merchant_delivery" } },
    };
    await expect(validateAiActionManifest(task, nonCanonical))
      .resolves.toEqual({ accepted: false, reason: "payload_not_canonical" });
  });
});
