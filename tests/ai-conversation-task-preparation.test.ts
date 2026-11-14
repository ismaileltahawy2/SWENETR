import { describe, expect, test } from "bun:test";
import { prepareAiConversationTask } from "../src/lib/ai/conversation-task-preparation";

const correlationId = "11111111-1111-4111-8111-111111111111";
const taskId = "22222222-2222-4222-8222-222222222222";
const fixedNow = "2026-11-14T09:00:00.000Z";

describe("conversation task preparation", () => {
  test("composes a bounded request and one valid read proposal into a session-bound task", () => {
    const result = prepareAiConversationTask({
      requestInput: {
        message: "اعرض المنتجات المتاحة",
        locale: "ar",
        correlationId,
      },
      classifierProposal: {
        candidates: [{ capabilityId: "catalog.public.read", confidence: 0.96 }],
      },
      actor: { id: "customer-1", role: "customer" },
      now: fixedNow,
      idempotencyKey: "conversation-request-1",
      createId: () => taskId,
    });

    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.request.message).toBe("اعرض المنتجات المتاحة");
    expect(result.task).toMatchObject({
      taskId,
      correlationId,
      principal: { kind: "human", id: "customer-1" },
      tenantId: "customer-1",
      intent: "catalog.public.read",
      mode: "read",
      capabilityIds: ["catalog.public.read"],
      resourceScope: [{
        type: "public_catalog_product",
        id: "catalog",
        tenantId: "customer-1",
      }],
      idempotencyKey: "conversation-request-1",
    });
  });

  test("returns clarification without creating a task for ambiguous intent", () => {
    const result = prepareAiConversationTask({
      requestInput: { message: "اعرض البيانات", correlationId },
      classifierProposal: {
        candidates: [
          { capabilityId: "catalog.public.read", confidence: 0.95 },
          { capabilityId: "merchants.public.directory.read", confidence: 0.94 },
        ],
      },
      actor: { id: "customer-1", role: "customer" },
      now: fixedNow,
      idempotencyKey: "conversation-request-2",
      createId: () => taskId,
    });

    expect(result).toMatchObject({
      status: "clarification_required",
      resolution: { reason: "ambiguous_candidates" },
    });
  });

  test("requires a specific order before preparing a timeline task", () => {
    const result = prepareAiConversationTask({
      requestInput: { message: "أين وصل طلبي؟", correlationId },
      classifierProposal: {
        candidates: [{
          capabilityId: "orders.customer.timeline.read-own",
          confidence: 0.99,
        }],
      },
      actor: { id: "customer-1", role: "customer" },
      now: fixedNow,
      idempotencyKey: "conversation-request-3",
      createId: () => taskId,
    });

    expect(result).toMatchObject({
      status: "clarification_required",
      resolution: { reason: "resource_required" },
    });
  });

  test("does not allow classifier proposals to cross the authenticated role boundary", () => {
    const result = prepareAiConversationTask({
      requestInput: { message: "اعرض مخزوني", correlationId },
      classifierProposal: {
        candidates: [{
          capabilityId: "inventory.merchant.read-own",
          confidence: 0.99,
        }],
      },
      actor: { id: "customer-1", role: "customer" },
      now: fixedNow,
      idempotencyKey: "conversation-request-4",
      createId: () => taskId,
    });

    expect(result).toMatchObject({
      status: "clarification_required",
      resolution: { reason: "role_not_allowed" },
    });
  });

  test("rejects client-supplied identity and invalid request fields before task creation", () => {
    const result = prepareAiConversationTask({
      requestInput: {
        message: "Show catalog",
        correlationId,
        actor: { id: "attacker", role: "merchant" },
      },
      classifierProposal: {
        candidates: [{ capabilityId: "catalog.public.read", confidence: 1 }],
      },
      actor: { id: "customer-1", role: "customer" },
      now: fixedNow,
      idempotencyKey: "conversation-request-5",
      createId: () => taskId,
    });

    expect(result).toEqual({ status: "invalid_request", reason: "invalid_request" });
  });

  test("rejects malformed classifier proposals without falling back to a guessed capability", () => {
    const result = prepareAiConversationTask({
      requestInput: { message: "Show catalog", correlationId },
      classifierProposal: { candidates: [{ capabilityId: "catalog.public.read", confidence: 3 }] },
      actor: { id: "customer-1", role: "customer" },
      now: fixedNow,
      idempotencyKey: "conversation-request-6",
      createId: () => taskId,
    });

    expect(result).toEqual({ status: "rejected", reason: "invalid_proposal" });
  });

  test("reports invalid server task context without mislabeling it as a role denial", () => {
    const result = prepareAiConversationTask({
      requestInput: { message: "Show catalog", correlationId },
      classifierProposal: {
        candidates: [{ capabilityId: "catalog.public.read", confidence: 0.99 }],
      },
      actor: { id: "customer-1", role: "customer" },
      now: "not-a-timestamp",
      idempotencyKey: "conversation-request-7",
      createId: () => taskId,
    });

    expect(result).toEqual({ status: "rejected", reason: "task_creation_failed" });
  });
});
