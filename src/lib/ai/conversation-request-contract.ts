import { z } from "zod";
import { listAgentCapabilities, type SwenetrRole } from "./capability-registry";

const boundedMessage = z.string().trim().min(1).max(2_000);
const boundedId = z.string().trim().min(1).max(128);

/**
 * The message envelope is deliberately content-only. Identity, tenant,
 * permissions, capability scope and handler selection are never accepted
 * from the browser or from a language model.
 */
export const aiConversationRequestSchema = z.object({
  message: boundedMessage,
  locale: z.enum(["ar", "en"]).default("ar"),
  correlationId: z.string().uuid(),
  requestId: z.string().uuid().optional(),
}).strict();

export type AiConversationRequest = z.infer<typeof aiConversationRequestSchema>;

export type IntentResolution =
  | { status: "resolved"; capabilityId: string; resourceId?: string; confidence: number }
  | { status: "clarification_required"; reason: "no_candidate" | "ambiguous_candidates" | "low_confidence" | "role_not_allowed" | "non_read_capability" | "resource_required" | "resource_not_allowed" }
  | { status: "rejected"; reason: "invalid_request" | "invalid_proposal" };

/**
 * Candidate proposal returned by a classifier/model. It is untrusted input:
 * this function intersects it with the server registry and authenticated role.
 * It never accepts an agent ID, SQL, URL, tool name, tenant or actor identity.
 */
const intentCandidateSchema = z.object({
  capabilityId: boundedId,
  confidence: z.number().min(0).max(1),
  resourceId: boundedId.optional(),
}).strict();

export const aiIntentProposalSchema = z.object({
  candidates: z.array(intentCandidateSchema).max(8),
}).strict();

const orderTimelineCapabilities = new Set([
  "orders.customer.timeline.read-own",
  "orders.merchant.timeline.read-own",
]);

export function resolveAiIntentProposal(
  proposalInput: unknown,
  authenticatedRole: SwenetrRole,
  minimumConfidence = 0.8,
): IntentResolution {
  const parsed = aiIntentProposalSchema.safeParse(proposalInput);
  if (!parsed.success || !Number.isFinite(minimumConfidence) ||
      minimumConfidence < 0 || minimumConfidence > 1) {
    return { status: "rejected", reason: "invalid_proposal" };
  }
  if (parsed.data.candidates.length === 0) {
    return { status: "clarification_required", reason: "no_candidate" };
  }
  // A capability may appear only once in a proposal. Repeated entries can
  // disguise duplicate or conflicting resource claims as separate evidence.
  const proposedCapabilityIds = parsed.data.candidates.map((candidate) => candidate.capabilityId);
  if (new Set(proposedCapabilityIds).size !== proposedCapabilityIds.length) {
    return { status: "rejected", reason: "invalid_proposal" };
  }

  const registered = new Map(listAgentCapabilities().map((capability) => [capability.id, capability]));
  const eligible = parsed.data.candidates.filter((candidate) => {
    const capability = registered.get(candidate.capabilityId);
    return capability !== undefined && capability.allowedRoles.includes(authenticatedRole);
  });

  if (eligible.length === 0) {
    const known = parsed.data.candidates
      .map((candidate) => registered.get(candidate.capabilityId))
      .filter((capability) => capability !== undefined);
    if (known.length > 0 && known.every((capability) => !capability.allowedRoles.includes(authenticatedRole))) {
      return { status: "clarification_required", reason: "role_not_allowed" };
    }
    if (known.length > 0 && known.every((capability) => capability.mode !== "read")) {
      return { status: "clarification_required", reason: "non_read_capability" };
    }
    return { status: "clarification_required", reason: "no_candidate" };
  }
  if (eligible.length !== 1) {
    return { status: "clarification_required", reason: "ambiguous_candidates" };
  }

  const candidate = eligible[0]!;
  const capability = registered.get(candidate.capabilityId)!;
  if (capability.mode !== "read") {
    return { status: "clarification_required", reason: "non_read_capability" };
  }
  if (candidate.confidence < minimumConfidence) {
    return { status: "clarification_required", reason: "low_confidence" };
  }

  const needsResourceId = orderTimelineCapabilities.has(capability.id);
  if (needsResourceId && !candidate.resourceId) {
    return { status: "clarification_required", reason: "resource_required" };
  }
  if (!needsResourceId && candidate.resourceId !== undefined) {
    return { status: "clarification_required", reason: "resource_not_allowed" };
  }

  return {
    status: "resolved",
    capabilityId: capability.id,
    ...(candidate.resourceId ? { resourceId: candidate.resourceId } : {}),
    confidence: candidate.confidence,
  };
}

export function parseAiConversationRequest(input: unknown):
  | { accepted: true; request: AiConversationRequest }
  | { accepted: false; reason: "invalid_request" } {
  const parsed = aiConversationRequestSchema.safeParse(input);
  if (!parsed.success) return { accepted: false, reason: "invalid_request" };
  // Strip C0 controls and DEL while preserving Arabic and other Unicode text.
  const message = parsed.data.message.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (!message) return { accepted: false, reason: "invalid_request" };
  return { accepted: true, request: { ...parsed.data, message } };
}
