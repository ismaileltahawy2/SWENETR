import { aiTaskEnvelopeSchema, type AiTaskEnvelope } from "./task-contract";
import { authorizeAiTask, type AiTaskAuthorizationContext } from "./task-authorization";
import { findAgentsForCapability, type AgentDefinition } from "./agent-registry";
import { validateAiTaskResult, type AiTaskResult } from "./task-result-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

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

/** Freeze the complete parsed envelope before exposing it to an untrusted handler. */
function freezeAgentTaskScope(task: AiTaskEnvelope): AiTaskEnvelope {
  Object.freeze(task.principal);
  for (const resource of task.resourceScope) Object.freeze(resource);
  Object.freeze(task.resourceScope);
  Object.freeze(task.capabilityIds);
  return Object.freeze(task);
}

export type AgentDispatchResult =
  | { status: "succeeded"; agentId: string; result: AiTaskResult }
  | { status: "rejected"; reason: Extract<AgentDispatchPlan, { accepted: false }>["reason"] }
  | { status: "failed"; agentId: string; reason: "handler_unavailable" | "handler_failed" | "invalid_agent_result" }
  | { status: "timed_out"; agentId: string; reason: "deadline_exceeded" | "cancelled" };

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
  const task = freezeAgentTaskScope(parsed.data);

  if (task.mode !== "read" || task.capabilityIds.length !== 1 ||
      task.intent !== task.capabilityIds[0] || task.resourceScope.length !== 1) {
    return { accepted: false, reason: "unsupported_task_shape" };
  }

  const candidates = findAgentsForCapability(task.capabilityIds[0]);
  if (candidates.length === 0) return { accepted: false, reason: "no_active_agent" };
  if (candidates.length !== 1) return { accepted: false, reason: "ambiguous_agent" };

  const agent = candidates[0];
  if (!agent || !authorization.role || !agent.allowedRoles.includes(authorization.role)) {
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
 * Transitional legacy dispatcher. The handler map is caller-supplied and is
 * NOT a server-owned trusted registry; this path must not be used as production
 * invocation authority. Durable mission-child execution remains the only
 * approved direction, and this legacy path is not yet governed by that ledger.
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
  // Transitional internal server API: reject exotic objects, unknown keys and
  // accessors before reading caller-controlled properties.
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)) {
    return { status: "rejected", reason: "invalid_task" };
  }
  const inputDescriptors = Object.getOwnPropertyDescriptors(input);
  const allowedInputKeys = new Set(["task", "authorization", "handlers", "signal"]);
  if (Reflect.ownKeys(input).some((key) =>
    typeof key !== "string" || !allowedInputKeys.has(key) ||
    !("value" in (inputDescriptors[key] ?? {}))
  )) {
    return { status: "rejected", reason: "invalid_task" };
  }
  const taskInput = inputDescriptors.task?.value;
  const authorizationSnapshot = snapshotPlainData(inputDescriptors.authorization?.value);
  if (!authorizationSnapshot || typeof authorizationSnapshot !== "object" || Array.isArray(authorizationSnapshot)) {
    return { status: "rejected", reason: "invalid_task" };
  }
  const authorization = authorizationSnapshot as AiTaskAuthorizationContext;
  if (authorization.authenticated !== true ||
      typeof authorization.actorId !== "string" || authorization.actorId.length === 0 ||
      typeof authorization.tenantId !== "string" || authorization.tenantId.length === 0 ||
      typeof authorization.now !== "string" || authorization.now.length === 0 ||
      !["customer", "merchant", "supplier"].includes(authorization.role) ||
      !authorization.resourceOwners || typeof authorization.resourceOwners !== "object" ||
      Array.isArray(authorization.resourceOwners)) {
    return { status: "rejected", reason: "invalid_task" };
  }
  const handlers = inputDescriptors.handlers?.value as Readonly<Record<string, AgentHandler | undefined>>;
  const signal = inputDescriptors.signal?.value as AbortSignal | undefined;
  if (!handlers || typeof handlers !== "object" || Array.isArray(handlers) ||
      (Object.getPrototypeOf(handlers) !== Object.prototype && Object.getPrototypeOf(handlers) !== null) ||
      Reflect.ownKeys(handlers).some((key) => {
        const descriptor = Object.getOwnPropertyDescriptor(handlers, key);
        return typeof key !== "string" || !descriptor || !("value" in descriptor) ||
          (descriptor.value !== undefined && typeof descriptor.value !== "function");
      }) ||
      (signal !== undefined && (
        !signal || typeof signal !== "object" || typeof signal.aborted !== "boolean" ||
        typeof signal.addEventListener !== "function" ||
        typeof signal.removeEventListener !== "function"
      ))) {
    return { status: "rejected", reason: "invalid_task" };
  }
  const plan = planAgentDispatch(taskInput, authorization);
  if (!plan.accepted) {
    return { status: "rejected", reason: plan.reason };
  }
  const handlerDescriptor = Object.getOwnPropertyDescriptor(handlers, plan.agent.id);
  // Only own data properties are valid registrations; never execute registry getters.
  const handler = handlerDescriptor && "value" in handlerDescriptor
    ? handlerDescriptor.value
    : undefined;
  if (typeof handler !== "function") {
    return { status: "failed", agentId: plan.agent.id, reason: "handler_unavailable" };
  }

  const deadline = Date.parse(plan.task.expiresAt);
  const remainingMs = deadline - Date.now();
  if (!Number.isFinite(deadline) || remainingMs <= 0) {
    return { status: "timed_out", agentId: plan.agent.id, reason: "deadline_exceeded" };
  }
  if (signal?.aborted) {
    return { status: "timed_out", agentId: plan.agent.id, reason: "cancelled" };
  }

  const controller = new AbortController();
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  let onCallerAbort: (() => void) | undefined;
  const interrupted = new Promise<"deadline_exceeded" | "cancelled">((resolve) => {
    timeoutHandle = setTimeout(() => {
      controller.abort("task_deadline_expired");
      resolve("deadline_exceeded");
    }, remainingMs);
    onCallerAbort = () => {
      controller.abort(signal?.reason);
      resolve("cancelled");
    };
    signal?.addEventListener("abort", onCallerAbort, { once: true });
    // Close the race between the initial aborted check and listener registration.
    if (signal?.aborted) onCallerAbort();
  });

  try {
    const execution = handler({ task: plan.task, signal: controller.signal });
    const outcome = await Promise.race([
      execution.then((value) => ({ kind: "result" as const, value })),
      interrupted.then((reason) => ({ kind: "interrupted" as const, reason })),
    ]);
    if (outcome.kind === "interrupted") {
      return { status: "timed_out", agentId: plan.agent.id, reason: outcome.reason };
    }
    const validated = validateAiTaskResult(plan.task, outcome.value);
    if (!validated.accepted || validated.result.sideEffectsPerformed !== false) {
      return { status: "failed", agentId: plan.agent.id, reason: "invalid_agent_result" };
    }
    return { status: "succeeded", agentId: plan.agent.id, result: validated.result };
  } catch {
    return { status: "failed", agentId: plan.agent.id, reason: "handler_failed" };
  } finally {
    if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
    if (onCallerAbort) signal?.removeEventListener("abort", onCallerAbort);
  }
}
