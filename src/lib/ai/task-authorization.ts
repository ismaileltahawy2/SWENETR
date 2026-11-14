import { authorizeAgentCapability, type SwenetrRole } from "./capability-registry";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { snapshotPlainData } from "./plain-data-snapshot";

export interface AiTaskAuthorizationContext {
  authenticated: boolean;
  actorId: string | null;
  role: SwenetrRole | null;
  tenantId: string | null;
  now: string;
  resourceOwners: Readonly<Record<string, string | null>>;
}

export type AiTaskAuthorizationDecision =
  | { allowed: true; taskId: string; effect: "read" | "prepare_only" }
  | { allowed: false; reason:
      | "invalid_task"
      | "unauthenticated"
      | "identity_mismatch"
      | "tenant_mismatch"
      | "invalid_clock"
      | "task_window_invalid"
      | "task_expired"
      | "capability_mode_mismatch"
      | "resource_owner_unresolved"
      | "capability_denied"
      | "execution_disabled" };

/** Canonical collision-safe key for resolving a resource owner in trusted context. */
export function resourceOwnerLookupKey(type: string, id: string): string {
  return JSON.stringify([type, id]);
}

/**
 * Pure preflight only: validates a proposed task against trusted session
 * context and the static capability registry. It does not dispatch work,
 * read application records, or mutate state.
 */
export function authorizeAiTask(
  input: unknown,
  context: AiTaskAuthorizationContext,
): AiTaskAuthorizationDecision {
  const parsed = aiTaskEnvelopeSchema.safeParse(snapshotPlainData(input));
  if (!parsed.success) return { allowed: false, reason: "invalid_task" };

  const task = parsed.data;
  if (!context.authenticated) return { allowed: false, reason: "unauthenticated" };
  // Agent principals require a separately verified delegation identity.
  // Until that trust path exists, only the authenticated human may own a task.
  if (!context.actorId || task.principal.kind !== "human" ||
      task.principal.id !== context.actorId) {
    return { allowed: false, reason: "identity_mismatch" };
  }
  if (!context.tenantId || task.tenantId !== context.tenantId) {
    return { allowed: false, reason: "tenant_mismatch" };
  }
  const now = Date.parse(context.now);
  if (!Number.isFinite(now)) return { allowed: false, reason: "invalid_clock" };
  const createdAt = Date.parse(task.createdAt);
  const expiresAt = Date.parse(task.expiresAt);
  // Task envelopes are short-lived requests, not durable authorization grants.
  // Allow one minute of client clock skew, but cap the declared lifetime at 15 minutes.
  if (createdAt > now + 60_000 || expiresAt - createdAt > 15 * 60_000) {
    return { allowed: false, reason: "task_window_invalid" };
  }
  if (expiresAt <= now) return { allowed: false, reason: "task_expired" };

  if (task.mode === "execute") {
    // The current registry intentionally has no executable capabilities.
    return { allowed: false, reason: "execution_disabled" };
  }

  for (const capabilityId of task.capabilityIds) {
    for (const resource of task.resourceScope) {
      const ownerKey = resourceOwnerLookupKey(resource.type, resource.id);
      const ownerDescriptor = Object.getOwnPropertyDescriptor(context.resourceOwners, ownerKey);
      // Ownership facts must be own data properties; ignore inherited values and never invoke getters.
      const owner = ownerDescriptor && "value" in ownerDescriptor
        ? ownerDescriptor.value as string | null
        : undefined;
      if (resource.type !== "public_catalog_product" && resource.type !== "public_merchant_summary" && resource.type !== "public_platform_stats" && owner === undefined) {
        return { allowed: false, reason: "resource_owner_unresolved" };
      }

      const decision = authorizeAgentCapability({
        capabilityId,
        authenticated: context.authenticated,
        actorId: context.actorId,
        role: context.role,
        tenantId: context.tenantId,
        resourceTenantId: resource.tenantId,
        resourceType: resource.type,
        resourceOwnerId: owner,
      });
      if (!decision.allowed) return { allowed: false, reason: "capability_denied" };
      if (decision.effect !== task.mode) {
        return { allowed: false, reason: "capability_mode_mismatch" };
      }
    }
  }

  return {
    allowed: true,
    taskId: task.taskId,
    effect: task.mode === "read" ? "read" : "prepare_only",
  };
}
