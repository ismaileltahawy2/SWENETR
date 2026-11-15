import type { AiTaskAuthorizationContext } from "./task-authorization";
import type { SwenetrRole } from "./capability-registry";
import { isValidAiTaskTimestamp } from "./task-timestamp";
import { snapshotPlainData } from "./plain-data-snapshot";
import { planAgentDispatch, type AgentHandler } from "./agent-orchestrator";
import { projectMissionLifecycle } from "./mission-lifecycle-projection";
import { validateMissionChildTask } from "./mission-child-task-contract";
import { validateAiMissionPlanProposal } from "./mission-plan-contract";
import type { ValidatedMissionPlan } from "./mission-plan-contract";
import {
  aiTaskEnvelopeSchema,
  isAiTaskState,
  type AiTaskEnvelope,
  type AiTaskState,
} from "./task-contract";

export type MissionChildDispatchReadiness =
  | {
      accepted: true;
      executable: false;
      ready: Array<{
        stepId: string;
        taskId: string;
        expectedVersion: number;
        agentId: string;
      }>;
      deferred: Array<{
        stepId: string;
        taskId: string;
        state: AiTaskState;
        reason: "not_queued" | "dependency_or_concurrency" | "handler_unavailable" | "active_claim" | "expired";
      }>;
    }
  | {
      accepted: false;
      executable: false;
      reason:
        | "invalid_parent"
        | "parent_expired"
        | "invalid_handler_registry"
        | "invalid_authorization_context"
        | "invalid_plan"
        | "invalid_children"
        | "duplicate_step"
        | "duplicate_task"
        | "parent_link_mismatch"
        | "invalid_state"
        | "invalid_version"
        | "child_contract_rejected"
        | "agent_dispatch_rejected";
      stepId?: string;
      detail?: string;
    };

type ChildInput = {
  stepId: string;
  taskId: string;
  parentTaskId: string;
  state: AiTaskState;
  version: number;
  task: AiTaskEnvelope;
  authorizationContext: AiTaskAuthorizationContext;
  leaseExpiresAt?: string | null;
};

/**
 * Builds a proposal-only dispatch readiness view from an already verified
 * mission snapshot plus independently server-derived authorization contexts.
 * It checks dependency/concurrency readiness, child contracts, active agent
 * routing, authorization, and own-property handler registration. It never
 * invokes a handler or changes task state.
 */
function isServerAuthorizationContext(
  value: unknown,
  parent: AiTaskEnvelope,
  role: SwenetrRole,
  now: string,
): value is AiTaskAuthorizationContext {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const prototype = Object.getPrototypeOf(record);
  if (prototype !== Object.prototype && prototype !== null) return false;

  const descriptors = Object.getOwnPropertyDescriptors(record);
  const read = (key: string) => {
    const descriptor = descriptors[key];
    return descriptor && "value" in descriptor ? descriptor.value : undefined;
  };
  // The context is a server-created capability object, not an extensible
  // bag supplied by a model/client. Reject accessors and unknown authority fields.
  const allowedKeys = new Set([
    "authenticated", "actorId", "role", "tenantId", "now", "resourceOwners",
  ]);
  if (Reflect.ownKeys(record).some((key) =>
    typeof key !== "string" || !allowedKeys.has(key) ||
    !("value" in (descriptors[key] ?? {}))
  )) return false;

  const resourceOwners = read("resourceOwners");
  if (!resourceOwners || typeof resourceOwners !== "object" ||
      Array.isArray(resourceOwners)) return false;
  const owners = resourceOwners as Record<string, unknown>;
  const ownersPrototype = Object.getPrototypeOf(owners);
  if (ownersPrototype !== Object.prototype && ownersPrototype !== null) return false;
  const ownerDescriptors = Object.getOwnPropertyDescriptors(owners);
  for (const key of Reflect.ownKeys(owners)) {
    if (typeof key !== "string") return false;
    const descriptor = ownerDescriptors[key];
    if (!descriptor || !("value" in descriptor) ||
        !(descriptor.value === null ||
          (typeof descriptor.value === "string" && descriptor.value.length > 0 &&
            descriptor.value.length <= 128))) return false;
  }

  return read("authenticated") === true &&
    read("actorId") === parent.principal.id &&
    read("tenantId") === parent.tenantId &&
    read("role") === role &&
    read("now") === now;
}

export function planReadyMissionChildDispatches(input: {
  parentTask: unknown;
  plan: ValidatedMissionPlan;
  children: unknown;
  handlers: Readonly<Record<string, AgentHandler | undefined>>;
  role: SwenetrRole;
  now: string;
}): MissionChildDispatchReadiness {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const allowedKeys = new Set(["parentTask", "plan", "children", "handlers", "role", "now"]);
  if (Reflect.ownKeys(input).some((key) =>
    typeof key !== "string" || !allowedKeys.has(key) ||
    !("value" in (descriptors[key] ?? {}))
  )) {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  const read = (key: string) => descriptors[key]?.value;
  const safePayload = snapshotPlainData({
    parentTask: read("parentTask"),
    plan: read("plan"),
    children: read("children"),
    role: read("role"),
    now: read("now"),
  });
  if (!safePayload || typeof safePayload !== "object" || Array.isArray(safePayload)) {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  const request = {
    ...(safePayload as object),
    handlers: read("handlers"),
  } as typeof input;
  const parentResult = aiTaskEnvelopeSchema.safeParse(request.parentTask);
  if (!parentResult.success || parentResult.data.mode !== "read" ||
      parentResult.data.parentTaskId !== null ||
      parentResult.data.principal.kind !== "human") {
    return { accepted: false, executable: false, reason: "invalid_parent" };
  }
  const parent: AiTaskEnvelope = parentResult.data;
  if (Date.parse(parent.expiresAt) <= Date.parse(request.now)) {
    return { accepted: false, executable: false, reason: "parent_expired" };
  }
  const plan = snapshotPlainData(request.plan) as ValidatedMissionPlan | null;
  const childrenInput = snapshotPlainData(request.children);
  if (!["customer", "merchant", "supplier"].includes(request.role) ||
      !isValidAiTaskTimestamp(request.now)) {
    return { accepted: false, executable: false, reason: "invalid_authorization_context" };
  }
  if (!request.handlers || typeof request.handlers !== "object" || Array.isArray(request.handlers)) {
    return { accepted: false, executable: false, reason: "invalid_handler_registry" };
  }
  const handlerPrototype = Object.getPrototypeOf(request.handlers);
  if (handlerPrototype !== Object.prototype && handlerPrototype !== null) {
    return { accepted: false, executable: false, reason: "invalid_handler_registry" };
  }
  const handlerDescriptors = Object.getOwnPropertyDescriptors(request.handlers);
  for (const key of Reflect.ownKeys(request.handlers)) {
    if (typeof key !== "string" || !("value" in (handlerDescriptors[key] ?? {}))) {
      return { accepted: false, executable: false, reason: "invalid_handler_registry" };
    }
  }
  if (!plan || plan.accepted !== true || plan.executable !== false ||
      typeof plan.goal !== "string" ||
      !Array.isArray(plan.orderedSteps) || plan.orderedSteps.length < 1 ||
      plan.orderedSteps.length > 8 ||
      plan.orderedSteps.some((step) =>
        !step || typeof step !== "object" ||
        typeof step.stepId !== "string" ||
        typeof step.capabilityId !== "string" ||
        typeof step.assignedAgentId !== "string" ||
        !Array.isArray(step.dependsOn)
      )) {
    return { accepted: false, executable: false, reason: "invalid_plan" };
  }
  const revalidatedPlan = validateAiMissionPlanProposal({
    goal: plan.goal,
    steps: plan.orderedSteps.map((step) => ({
      stepId: step.stepId,
      capabilityId: step.capabilityId,
      ...(step.resourceId !== undefined ? { resourceId: step.resourceId } : {}),
      dependsOn: step.dependsOn,
    })),
  }, request.role);
  if (!revalidatedPlan.accepted ||
      revalidatedPlan.orderedSteps.length !== plan.orderedSteps.length ||
      revalidatedPlan.orderedSteps.some((step, index) =>
        step.assignedAgentId !== plan.orderedSteps[index]?.assignedAgentId
      )) {
    return { accepted: false, executable: false, reason: "invalid_plan" };
  }
  const safePlan = revalidatedPlan;
  if (!Array.isArray(childrenInput) || childrenInput.length > safePlan.orderedSteps.length) {
    return { accepted: false, executable: false, reason: "invalid_children" };
  }
  const stepIds = new Set(safePlan.orderedSteps.map((step) => step.stepId));
  const seenSteps = new Set<string>();
  const seenTasks = new Set<string>();
  const children: ChildInput[] = [];
  for (const raw of childrenInput) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { accepted: false, executable: false, reason: "invalid_children" };
    }
    const child = raw as Record<string, unknown>;
    if (typeof child.stepId !== "string" || !stepIds.has(child.stepId) ||
        typeof child.taskId !== "string" || !child.taskId.trim() ||
        typeof child.parentTaskId !== "string" || child.parentTaskId !== parent.taskId) {
      return { accepted: false, executable: false, reason: "parent_link_mismatch" };
    }
    if (seenSteps.has(child.stepId)) {
      return { accepted: false, executable: false, reason: "duplicate_step" };
    }
    if (seenTasks.has(child.taskId)) {
      return { accepted: false, executable: false, reason: "duplicate_task" };
    }
    if (!isAiTaskState(child.state)) {
      return { accepted: false, executable: false, reason: "invalid_state" };
    }
    if (!Number.isSafeInteger(child.version) || (child.version as number) < 0) {
      return { accepted: false, executable: false, reason: "invalid_version" };
    }
    if (!isServerAuthorizationContext(child.authorizationContext, parent, request.role, request.now)) {
      return { accepted: false, executable: false, reason: "invalid_authorization_context" };
    }
    const contract = validateMissionChildTask({
      parentTask: parent,
      plan: safePlan,
      stepId: child.stepId,
      childTask: child.task,
    });
    if (!contract.accepted || contract.task.taskId !== child.taskId) {
      return {
        accepted: false,
        executable: false,
        reason: "child_contract_rejected",
        stepId: child.stepId,
        detail: contract.accepted ? "child_task_id_mismatch" : contract.reason,
      };
    }
    seenSteps.add(child.stepId);
    seenTasks.add(child.taskId);
    children.push({
      stepId: child.stepId,
      taskId: child.taskId,
      parentTaskId: child.parentTaskId,
      state: child.state,
      version: child.version as number,
      task: contract.task,
      authorizationContext: child.authorizationContext as AiTaskAuthorizationContext,
      ...(typeof child.leaseExpiresAt === "string" ? { leaseExpiresAt: child.leaseExpiresAt } : {}),
    });
  }

  const lifecycle = projectMissionLifecycle({
    parentTaskId: parent.taskId,
    plan: safePlan,
    children: children.map((child) => ({
      stepId: child.stepId,
      taskId: child.taskId,
      parentTaskId: child.parentTaskId,
      state: child.state,
    })),
  });
  if (!lifecycle.accepted) {
    return { accepted: false, executable: false, reason: "invalid_children", detail: lifecycle.reason };
  }
  const readySteps = new Set(lifecycle.progress.readyForAuthorization);
  const stepById = new Map(safePlan.orderedSteps.map((step) => [step.stepId, step]));
  const ready: Extract<MissionChildDispatchReadiness, { accepted: true }>["ready"] = [];
  const deferred: Extract<MissionChildDispatchReadiness, { accepted: true }>["deferred"] = [];

  for (const child of children) {
    if (child.leaseExpiresAt && Date.parse(child.leaseExpiresAt) > Date.parse(request.now)) {
      deferred.push({
        stepId: child.stepId, taskId: child.taskId, state: child.state,
        reason: "active_claim",
      });
      continue;
    }
    if (Date.parse(child.task.expiresAt) <= Date.parse(request.now)) {
      deferred.push({
        stepId: child.stepId, taskId: child.taskId, state: child.state,
        reason: "expired",
      });
      continue;
    }
    if (child.state !== "queued") {
      deferred.push({
        stepId: child.stepId, taskId: child.taskId, state: child.state,
        reason: "not_queued",
      });
      continue;
    }
    if (!readySteps.has(child.stepId)) {
      deferred.push({
        stepId: child.stepId, taskId: child.taskId, state: child.state,
        reason: "dependency_or_concurrency",
      });
      continue;
    }

    const dispatch = planAgentDispatch(child.task, child.authorizationContext);
    if (!dispatch.accepted) {
      return {
        accepted: false, executable: false, reason: "agent_dispatch_rejected",
        stepId: child.stepId, detail: dispatch.reason,
      };
    }
    const step = stepById.get(child.stepId);
    if (!step || dispatch.agent.id !== step.assignedAgentId) {
      return {
        accepted: false, executable: false, reason: "agent_dispatch_rejected",
        stepId: child.stepId, detail: "server_agent_assignment_mismatch",
      };
    }

    const descriptor = Object.getOwnPropertyDescriptor(request.handlers, dispatch.agent.id);
    const handler = descriptor && "value" in descriptor ? descriptor.value : undefined;
    if (typeof handler !== "function") {
      deferred.push({
        stepId: child.stepId, taskId: child.taskId, state: child.state,
        reason: "handler_unavailable",
      });
      continue;
    }

    ready.push({
      stepId: child.stepId,
      taskId: child.taskId,
      expectedVersion: child.version,
      agentId: dispatch.agent.id,
    });
  }

  return { accepted: true, executable: false, ready, deferred };
}
