import type { D1Database } from "@cloudflare/workers-types";
import type { AiTaskAuthorizationContext } from "./task-authorization";
import type { SwenetrRole } from "./capability-registry";
import type { AgentHandler } from "./agent-orchestrator";
import { loadMissionChildAuditSnapshot } from "./mission-child-audit-snapshot";
import {
  planReadyMissionChildDispatches,
  type MissionChildDispatchReadiness,
} from "./mission-child-dispatch-readiness";

type Database = Pick<D1Database, "prepare" | "batch">;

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
      reason: "snapshot_unavailable" | "authorization_context_missing" | "readiness_rejected";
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
  if (!input.authorizationByTaskId ||
      typeof input.authorizationByTaskId !== "object" ||
      Array.isArray(input.authorizationByTaskId)) {
    return {
      accepted: false,
      executable: false,
      reason: "authorization_context_missing",
    };
  }
  const authorizationMap = input.authorizationByTaskId as Readonly<Record<string, unknown>>;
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

  const snapshot = await loadMissionChildAuditSnapshot(db, {
    parentTaskId: input.parentTaskId,
    tenantId: input.tenantId,
    principalId: input.principalId,
    role: input.role,
    now: input.now,
  });
  if (!snapshot.ok) {
    return {
      accepted: false,
      executable: false,
      reason: "snapshot_unavailable",
      detail: snapshot.reason,
    };
  }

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
    const descriptor = authorizationDescriptors[child.taskId];
    const authorizationContext = descriptor && "value" in descriptor
      ? descriptor.value as AiTaskAuthorizationContext
      : undefined;
    return authorizationContext ? {
      stepId: child.stepId,
      taskId: child.taskId,
      parentTaskId: snapshot.parentTaskId,
      state: child.state,
      version: child.version,
      task: child.task,
      authorizationContext,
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
    handlers: input.handlers,
    role: input.role,
    now: input.now,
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
