import {
  parseAiConversationRequest,
  resolveAiIntentProposal,
  type AiConversationRequest,
  type IntentResolution,
} from "./conversation-request-contract";
import { isReadCapabilityId, type SwenetrRole } from "./capability-registry";
import { createSessionBoundAiTask } from "./server-task-factory";
import type { AiTaskEnvelope } from "./task-contract";

export type AiConversationPreparation =
  | { status: "invalid_request"; reason: "invalid_request" }
  | { status: "clarification_required"; request: AiConversationRequest; resolution: Extract<IntentResolution, { status: "clarification_required" }> }
  | { status: "rejected"; reason: "invalid_proposal" }
  | { status: "ready"; request: AiConversationRequest; task: AiTaskEnvelope };

/**
 * Joins the bounded message envelope, untrusted classifier proposal and
 * server-authenticated actor into one session-bound read task.
 *
 * The classifier proposal is never treated as authority: capability, role,
 * read mode and resource requirements are revalidated against the registry.
 * Callers must supply actor data from the authenticated server session and a
 * fresh server-generated idempotency key; neither belongs in browser input.
 */
export function prepareAiConversationTask(input: {
  requestInput: unknown;
  classifierProposal: unknown;
  actor: { id: string; role: SwenetrRole };
  now: string;
  idempotencyKey: string;
  createId?: () => string;
}): AiConversationPreparation {
  const parsedRequest = parseAiConversationRequest(input.requestInput);
  if (!parsedRequest.accepted) {
    return { status: "invalid_request", reason: "invalid_request" };
  }

  const resolution = resolveAiIntentProposal(
    input.classifierProposal,
    input.actor.role,
  );
  if (resolution.status === "rejected") {
    return { status: "rejected", reason: resolution.reason };
  }
  if (resolution.status === "clarification_required") {
    return {
      status: "clarification_required",
      request: parsedRequest.request,
      resolution,
    };
  }
  if (!isReadCapabilityId(resolution.capabilityId)) {
    return { status: "rejected", reason: "invalid_proposal" };
  }

  const generated = createSessionBoundAiTask({
    actor: input.actor,
    capabilityId: resolution.capabilityId,
    now: input.now,
    idempotencyKey: input.idempotencyKey,
    ...(resolution.resourceId ? { resourceId: resolution.resourceId } : {}),
    ...(input.createId ? { createId: input.createId } : {}),
  });
  if (!generated) {
    return {
      status: "clarification_required",
      request: parsedRequest.request,
      resolution: { status: "clarification_required", reason: "role_not_allowed" },
    };
  }

  return {
    status: "ready",
    request: parsedRequest.request,
    task: generated.task,
  };
}
