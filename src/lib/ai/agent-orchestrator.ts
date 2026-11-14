import { aiTaskEnvelopeSchema, type AiTaskEnvelope } from "./task-contract";
import { authorizeAiTask, type AiTaskAuthorizationContext } from "./task-authorization";
import { findAgentsForCapability, type AgentDefinition } from "./agent-registry";
import { validateAiTaskResult, type AiTaskResult } from "./task-result-contract";

export type AgentDispatchPlan =
  | { accepted: true; agent: AgentDefinition; task: AiTaskEnvelope }
  | { accepted: false; reason:
      | "invalid_task"
      | "unsupported_task_shape"
      | "no_active_agent"
      | "ambiguous_agent"
      | "agent_role_denied"
      | "agent_capability_denied"
      | "authorization_denied" };

export interface AgentExecutionContext {
  /** Immutable task scope; adapters must not widen it. */
  readonly task: AiTaskEnvelope;
  readonly signal?: AbortSignal;
}

export type AgentHandler = (
  context: AgentExecutionContext,
) => Promise<unknown>;

export type AgentDispatchResult =
  | { status: "succeeded"; agentId: string; result: AiTaskResult }
  | { status: "rejected"; reason: AgentDispatchPlan extends { accepted: false; reason: infer R } ? R : never }
  | { status: "failed"; agentId: string; reason: "handler_unavailable" | "handler_failed" | "invalid_agent_result" };

/**
 * Deterministic, fail-closed routing. One task -> one capability -> one active
 * agent -> one resource. Human identity and resource ownership are rechecked
 * before a handler is selected. No model-provided agent name is trusted.
 */
export function planAgentDispatch(
  taskInput: unknown,
  authorization: AiTaskAuthorizationContext,
): AgentDispatchPlan {
  const parsed = aiTaskEnvelopeSchema.safeParse(taskInput);
  if (!parsed.success) return { accepted: false, reason: "invalid_task" };
  const task = parsed.data;

  if (task.mode !== "read" || task.capabilityIds.length !== 1 ||
      task.intent !== task.capabilityIds[0] || task.resourceScope.length !== 1) {
    return { accepted: false, reason: "unsupported_task_shape" };
  }

  const candidates = findAgentsForCapability(task.capabilityIds[0]);
  if (candidates.length === 0) return { accepted: false, reason: "no_active_agent" };
  if (candidates.length !== 1) return { accepted: false, reason: "ambiguous_agent" };

  const agent = candidates[0];
  if (!agent || !agent.allowedRoles.includes(authorization.role ?? ("" as never))) {
    return { accepted: false, reason: "agent_role_denied" };
  }
  if (!agent.capabilityIds.includes(task.capabilityIds[0] as never) ||
      agent.maxResourcesPerTask < task.resourceScope.length) {
    return { accepted: false, reason: "agent_capability_denied" };
  }

  const decision = authorizeAiTask(task, authorization);
  if (!decision.allowed || decision.effect !== "read") {
    return { accepted: false, reason: "authorization_denied" };
  }
  return { accepted: true, agent, task };
}

/**
 * Invokes only a server-registered handler after successful planning.
 * Errors are contained and output is validated against the existing strict
 * capability result contract. Retries and state mutation are deliberately
 * outside this first runtime slice.
 */
export async function dispatchAgentTask(input: {
  task: unknown;
  authorization: AiTaskAuthorizationContext;
  handlers: Readonly<Record<string, AgentHandler | undefined>>;
  signal?: AbortSignal;
}): Promise<AgentDispatchResult> {
  const plan = planAgentDispatch(input.task, input.authorization);
  if (!plan.accepted) {
    return { status: "rejected", reason: plan.reason };
  }
  const handler = input.handlers[plan.agent.id];
  if (!handler) {
    return { status: "failed", agentId: plan.agent.id, reason: "handler_unavailable" };
  }

  try {
    const rawResult = await handler({ task: plan.task, signal: input.signal });
    const validated = validateAiTaskResult(plan.task, rawResult);
    if (!validated.accepted || validated.result.sideEffectsPerformed !== false) {
      return { status: "failed", agentId: plan.agent.id, reason: "invalid_agent_result" };
    }
    return { status: "succeeded", agentId: plan.agent.id, result: validated.result };
  } catch {
    return { status: "failed", agentId: plan.agent.id, reason: "handler_failed" };
  }
}
