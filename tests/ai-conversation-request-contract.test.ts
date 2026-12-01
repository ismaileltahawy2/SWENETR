import { describe, expect, test } from "bun:test";
import {
  parseAiConversationRequest,
  resolveAiIntentProposal,
} from "../src/lib/ai/conversation-request-contract";

const correlationId = "11111111-1111-4111-8111-111111111111";

describe("bounded AI conversation request and intent resolution", () => {
  test("accepts bounded Arabic and English message envelopes without trusting identity fields", () => {
    expect(parseAiConversationRequest({
      message: "  اعرض المنتجات المتاحة  ",
      locale: "ar",
      correlationId,
      requestId: "22222222-2222-4222-8222-222222222222",
    })).toMatchObject({
      accepted: true,
      request: {
        message: "اعرض المنتجات المتاحة",
        locale: "ar",
        correlationId,
        requestId: "22222222-2222-4222-8222-222222222222",
      },
    });
    expect(parseAiConversationRequest({
      message: "Show my orders",
      locale: "en",
      correlationId,
      actorId: "attacker",
      tenantId: "other-tenant",
    })).toEqual({ accepted: false, reason: "invalid_request" });
  });

  test("rejects client-supplied classifier proposals from the conversation envelope", () => {
    expect(parseAiConversationRequest({
      message: "Show catalog",
      correlationId,
      intentProposal: {
        candidates: [{ capabilityId: "catalog.public.read", confidence: 1 }],
      },
    })).toEqual({ accepted: false, reason: "invalid_request" });
  });

  test("rejects malformed stable request IDs without accepting client identity", () => {
    expect(parseAiConversationRequest({
      message: "Show catalog",
      correlationId,
      requestId: "not-a-uuid",
    })).toEqual({ accepted: false, reason: "invalid_request" });
  });

  test("rejects empty, oversized and control-only message content", () => {
    expect(parseAiConversationRequest({ message: "  ", correlationId }))
      .toEqual({ accepted: false, reason: "invalid_request" });
    expect(parseAiConversationRequest({ message: "x".repeat(2_001), correlationId }))
      .toEqual({ accepted: false, reason: "invalid_request" });
    expect(parseAiConversationRequest({ message: "\u0000\u0007", correlationId }))
      .toEqual({ accepted: false, reason: "invalid_request" });
  });

  test("strips embedded C0 controls and DEL without damaging Arabic or Unicode text", () => {
    expect(parseAiConversationRequest({
      message: "مر\u0000حب\u007Fا\u0007",
      correlationId,
    })).toMatchObject({
      accepted: true,
      request: { message: "مرحبا" },
    });
  });

  test("resolves one registered read capability for the authenticated role", () => {
    expect(resolveAiIntentProposal({
      candidates: [{ capabilityId: "catalog.public.read", confidence: 0.95 }],
    }, "customer")).toMatchObject({
      status: "resolved",
      capabilityId: "catalog.public.read",
      confidence: 0.95,
    });
  });

  test("requires clarification for no, multiple or low-confidence candidates", () => {
    expect(resolveAiIntentProposal({ candidates: [] }, "customer"))
      .toEqual({ status: "clarification_required", reason: "no_candidate" });
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "catalog.public.read", confidence: 0.99 },
      { capabilityId: "merchants.public.directory.read", confidence: 0.98 },
    ] }, "customer")).toEqual({
      status: "clarification_required", reason: "ambiguous_candidates",
    });
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "catalog.public.read", confidence: 0.79 },
    ] }, "customer")).toEqual({
      status: "clarification_required", reason: "low_confidence",
    });
  });

  test("does not discard denied alternatives to make an ambiguous proposal appear unique", () => {
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "catalog.public.read", confidence: 0.99 },
      { capabilityId: "inventory.merchant.read-own", confidence: 0.99 },
    ] }, "customer")).toEqual({
      status: "clarification_required",
      reason: "ambiguous_candidates",
    });
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "catalog.public.read", confidence: 0.99 },
      { capabilityId: "future.unregistered.read", confidence: 0.99 },
    ] }, "customer")).toEqual({
      status: "clarification_required",
      reason: "ambiguous_candidates",
    });
  });

  test("does not let a classifier select unknown, role-denied or non-read capabilities", () => {
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "finance.money.move", confidence: 1 },
    ] }, "customer")).toEqual({
      status: "clarification_required", reason: "no_candidate",
    });
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "inventory.merchant.read-own", confidence: 0.99 },
    ] }, "customer")).toEqual({
      status: "clarification_required", reason: "role_not_allowed",
    });
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "supplier.workspace.prepare", confidence: 0.99 },
    ] }, "supplier")).toEqual({
      status: "clarification_required", reason: "non_read_capability",
    });
  });

  test("requires an explicit order resource only for order timeline reads", () => {
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "orders.customer.timeline.read-own", confidence: 0.99 },
    ] }, "customer")).toEqual({
      status: "clarification_required", reason: "resource_required",
    });
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "orders.customer.timeline.read-own", confidence: 0.99, resourceId: "order-123" },
    ] }, "customer")).toMatchObject({
      status: "resolved",
      capabilityId: "orders.customer.timeline.read-own",
      resourceId: "order-123",
    });
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "catalog.public.read", confidence: 0.99, resourceId: "catalog" },
    ] }, "customer")).toEqual({
      status: "clarification_required", reason: "resource_not_allowed",
    });
  });

  test("rejects repeated capability IDs, including conflicting resource claims", () => {
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "catalog.public.read", confidence: 0.99 },
      { capabilityId: "catalog.public.read", confidence: 0.98 },
    ] }, "customer")).toEqual({
      status: "rejected",
      reason: "invalid_proposal",
    });
    expect(resolveAiIntentProposal({ candidates: [
      { capabilityId: "orders.customer.timeline.read-own", confidence: 0.99, resourceId: "order-123" },
      { capabilityId: "orders.customer.timeline.read-own", confidence: 0.99, resourceId: "order-456" },
    ] }, "customer")).toEqual({
      status: "rejected",
      reason: "invalid_proposal",
    });
  });

  test("rejects malformed proposals and out-of-range confidence thresholds", () => {
    expect(resolveAiIntentProposal({ candidates: [{ capabilityId: "catalog.public.read", confidence: 2 }] }, "customer"))
      .toEqual({ status: "rejected", reason: "invalid_proposal" });
    expect(resolveAiIntentProposal({ candidates: [] }, "customer", 1.1))
      .toEqual({ status: "rejected", reason: "invalid_proposal" });
  });
});
