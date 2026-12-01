import type { D1Database } from "@cloudflare/workers-types";
import type { AiTaskAuthorizationContext } from "./task-authorization";
import type { SwenetrRole } from "./capability-registry";
import type { AgentHandler } from "./agent-orchestrator";
import { loadMissionChildAuditSnapshot } from "./mission-child-audit-snapshot";
import { snapshotPlainData } from "./plain-data-snapshot";
import {
  planReadyMissionChildDispatches,
  type MissionChildDispatchReadiness,
} from "./mission-child-dispatch-readiness";

type Database = Pick<D1Database, "prepare" | "batch">;
type ClaimRow = {
  task_id: string; parent_task_id: string; tenant_id: string; principal_id: string;
  task_version: number; parent_version: number; lease_expires_at: string;
};

export type PersistedMissionDispatchReadinessResult =
  | {
      accepted: true;
      executable: false;
      parentTaskId: string;
      parentVersion: number;
      readiness: Extract<MissionChildDispatchReadiness, { accepted: true }>;
    }
  | {
      accepted: false;
      executable: false;
      reason: "snapshot_unavailable" | "authorization_context_missing" | "readiness_rejected" | "parent_not_dispatchable";
      detail?: string;
    };

/**
 * Composes the durable audit-verified mission snapshot with per-child,
 * server-derived authorization contexts and the server-owned handler registry.
 * The returned candidates are readiness proposals only; this function never
 * transitions tasks or invokes a handler.
 */
export async function planPersistedMissionChildDispatchReadiness(
  db: Database,
  input: {
    parentTaskId: string;
    tenantId: string;
    principalId: string;
    role: SwenetrRole;
    now: string;
    authorizationByTaskId: Readonly<Record<string, AiTaskAuthorizationContext>>;
    handlers: Readonly<Record<string, AgentHandler | undefined>>;
  },
): Promise<PersistedMissionDispatchReadinessResult> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { accepted: false, executable: false, reason: "snapshot_unavailable" };
  }
  const requestDescriptors = Object.getOwnPropertyDescriptors(input);
  const allowedRequestKeys = new Set([
    "parentTaskId", "tenantId", "principalId", "role", "now",
    "authorizationByTaskId", "handlers",
  ]);
  const requestKeys = Reflect.ownKeys(input);
  if (requestKeys.some((key) => typeof key !== "string" ||
      !allowedRequestKeys.has(key) ||
      !( "value" in (requestDescriptors[key] ?? {}) ))) {
    return { accepted: false, executable: false, reason: "snapshot_unavailable" };
  }
  const readRequest = (key: string) => requestDescriptors[key]?.value;
  if (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null) {
    return { accepted: false, executable: false, reason: "snapshot_unavailable" };
  }
  const request = {
    parentTaskId: readRequest("parentTaskId"),
    tenantId: readRequest("tenantId"),
    principalId: readRequest("principalId"),
    role: readRequest("role"),
    now: readRequest("now"),
    authorizationByTaskId: readRequest("authorizationByTaskId"),
    handlers: readRequest("handlers"),
  } as typeof input;
  if (!request.authorizationByTaskId ||
      typeof request.authorizationByTaskId !== "object" ||
      Array.isArray(request.authorizationByTaskId)) {
    return {
      accepted: false,
      executable: false,
      reason: "authorization_context_missing",
    };
  }
  const authorizationMap = request.authorizationByTaskId as Readonly<Record<string, unknown>>;
  const mapPrototype = Object.getPrototypeOf(authorizationMap);
  if (mapPrototype !== Object.prototype && mapPrototype !== null) {
    return {
      accepted: false,
      executable: false,
      reason: "authorization_context_missing",
    };
  }
  const authorizationDescriptors = Object.getOwnPropertyDescriptors(authorizationMap);
  const authorizationKeys = Reflect.ownKeys(authorizationMap);
  if (authorizationKeys.some((key) =>
    typeof key !== "string" ||
    !("value" in (authorizationDescriptors[key] ?? {}))
  )) {
    return {
      accepted: false,
      executable: false,
      reason: "authorization_context_missing",
    };
  }
  const safeAuthorizationMap = Object.create(null) as Record<string, unknown>;
  for (const key of authorizationKeys as string[]) {
    const safeContext = snapshotPlainData(authorizationDescriptors[key]!.value);
    if (!safeContext || typeof safeContext !== "object" || Array.isArray(safeContext)) {
      return { accepted: false, executable: false, reason: "authorization_context_missing" };
    }
    safeAuthorizationMap[key] = safeContext;
  }

  const handlerRegistry = request.handlers;
  if (!handlerRegistry || typeof handlerRegistry !== "object" || Array.isArray(handlerRegistry)) {
    return { accepted: false, executable: false, reason: "readiness_rejected", detail: "invalid_handler_registry" };
  }
  const handlerPrototype = Object.getPrototypeOf(handlerRegistry);
  if (handlerPrototype !== Object.prototype && handlerPrototype !== null) {
    return { accepted: false, executable: false, reason: "readiness_rejected", detail: "invalid_handler_registry" };
  }
  const handlerDescriptors = Object.getOwnPropertyDescriptors(handlerRegistry);
  const handlerKeys = Reflect.ownKeys(handlerRegistry);
  if (handlerKeys.some((key) => typeof key !== "string" ||
      !("value" in (handlerDescriptors[key] ?? {})) ||
      !(handlerDescriptors[key]!.value === undefined || typeof handlerDescriptors[key]!.value === "function"))) {
    return { accepted: false, executable: false, reason: "readiness_rejected", detail: "invalid_handler_registry" };
  }
  const safeHandlers = Object.create(null) as Record<string, AgentHandler | undefined>;
  for (const key of handlerKeys as string[]) safeHandlers[key] = handlerDescriptors[key]!.value;
  request.authorizationByTaskId = safeAuthorizationMap as typeof request.authorizationByTaskId;
  request.handlers = safeHandlers;

  const snapshot = await loadMissionChildAuditSnapshot(db, {
    parentTaskId: request.parentTaskId,
    tenantId: request.tenantId,
    principalId: request.principalId,
    role: request.role,
    now: request.now,
  });
  if (!snapshot.ok) {
    return {
      accepted: false,
      executable: false,
      reason: "snapshot_unavailable",
      detail: snapshot.reason,
    };
  }

  // Child dispatch is valid only while the root mission remains in its
  // policy-authorized orchestration state. In particular, cancellation or
  // terminal reconciliation must never leave queued children dispatchable.
  if (snapshot.parentState !== "policy_checked") {
    return {
      accepted: false,
      executable: false,
      reason: "parent_not_dispatchable",
      detail: snapshot.parentState,
    };
  }

  let claims: ClaimRow[] = [];
  if (snapshot.children.length > 0) {
    try {
      const claimResult = await db.prepare(
        "SELECT task_id,parent_task_id,tenant_id,principal_id,task_version,parent_version,lease_expires_at FROM ai_mission_child_claims WHERE parent_task_id=?",
      ).bind(snapshot.parentTaskId).all<ClaimRow>();
      claims = claimResult.results ?? [];
    } catch {
      return { accepted: false, executable: false, reason: "snapshot_unavailable", detail: "claim_snapshot_unavailable" };
    }
  }
  const claimByTaskId = new Map(claims
    .filter((claim) => claim.parent_task_id === snapshot.parentTaskId &&
      claim.tenant_id === request.tenantId && claim.principal_id === request.principalId &&
      claim.parent_version === snapshot.parentVersion)
    .map((claim) => [claim.task_id, claim]));

  const expectedTaskIds = new Set(snapshot.children.map((child) => child.taskId));
  if (authorizationKeys.length !== expectedTaskIds.size ||
      authorizationKeys.some((key) => typeof key !== "string" || !expectedTaskIds.has(key))) {
    return {
      accepted: false,
      executable: false,
      reason: "authorization_context_missing",
    };
  }
  const children = snapshot.children.map((child) => {
    // Use the immutable server-side snapshot captured before the asynchronous
    // ledger read. Never re-read the caller-owned authorization object here:
    // it may have changed while the persisted snapshot was loading.
    const authorizationContext = safeAuthorizationMap[child.taskId] as
      AiTaskAuthorizationContext | undefined;
    return authorizationContext ? {
      stepId: child.stepId,
      taskId: child.taskId,
      parentTaskId: snapshot.parentTaskId,
      state: child.state,
      version: child.version,
      task: child.task,
      authorizationContext,
      leaseExpiresAt: (() => {
        const claim = claimByTaskId.get(child.taskId);
        return claim && claim.task_version === child.version ? claim.lease_expires_at : null;
      })(),
    } : null;
  });
  if (children.some((child) => child === null)) {
    return {
      accepted: false,
      executable: false,
      reason: "authorization_context_missing",
    };
  }

  const readiness = planReadyMissionChildDispatches({
    parentTask: snapshot.parentTask,
    plan: snapshot.plan,
    children,
    handlers: request.handlers,
    role: request.role,
    now: request.now,
  });
  if (!readiness.accepted) {
    return {
      accepted: false,
      executable: false,
      reason: "readiness_rejected",
      detail: readiness.reason,
    };
  }
  return {
    accepted: true,
    executable: false,
    parentTaskId: snapshot.parentTaskId,
    parentVersion: snapshot.parentVersion,
    readiness,
  };
}
