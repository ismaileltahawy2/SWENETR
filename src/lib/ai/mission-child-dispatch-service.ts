import type { D1Database } from "@cloudflare/workers-types";
import type { AiTaskAuthorizationContext } from "./task-authorization";
import type { SwenetrRole } from "./capability-registry";
import type { AgentHandler } from "./agent-orchestrator";
import { authorizeClaimedMissionChildForDispatch } from "./mission-child-final-authorization";
import { commitAuthorizedMissionChildDispatch } from "./mission-child-dispatch-ledger";

type Database = Pick<D1Database, "prepare" | "batch">;

export type MissionChildDispatchServiceResult =
  | {
      accepted: true;
      executable: false;
      taskId: string;
      parentTaskId: string;
      dispatchId: string;
      agentId: string;
      attempt: number;
      taskVersion: number;
      parentVersion: number;
      state: "dispatched";
    }
  | {
      accepted: false;
      executable: false;
      stage: "authorization" | "persistence";
      reason: string;
      detail?: string;
    };

/**
 * Server-side orchestration boundary: final authorization must succeed before
 * the durable dispatch receipt is committed. The two phases are intentionally
 * separate: authorization is read-only, then the receipt transaction performs
 * a fresh CAS against the same live claim. No handler is invoked here.
 */
export async function authorizeAndCommitMissionChildDispatch(
  db: Database,
  input: {
    taskId: string;
    parentTaskId: string;
    tenantId: string;
    principalId: string;
    workerId: string;
    leaseToken: string;
    expectedTaskVersion: number;
    expectedParentVersion: number;
    role: SwenetrRole;
    authorizationCheckedAt: string;
    dispatchedAt: string;
    authorization: AiTaskAuthorizationContext;
    handlers: Readonly<Record<string, AgentHandler | undefined>>;
  },
): Promise<MissionChildDispatchServiceResult> {
  if (!input || typeof input !== "object") {
    return { accepted: false, executable: false, stage: "authorization", reason: "invalid_input" };
  }
  const authorization = await authorizeClaimedMissionChildForDispatch(db, {
    taskId: input.taskId,
    parentTaskId: input.parentTaskId,
    tenantId: input.tenantId,
    principalId: input.principalId,
    workerId: input.workerId,
    leaseToken: input.leaseToken,
    expectedTaskVersion: input.expectedTaskVersion,
    expectedParentVersion: input.expectedParentVersion,
    role: input.role,
    now: input.authorizationCheckedAt,
    authorization: input.authorization,
    handlers: input.handlers,
  });
  if (!authorization.accepted) {
    return {
      accepted: false, executable: false, stage: "authorization",
      reason: authorization.reason, detail: authorization.detail,
    };
  }
  const committed = await commitAuthorizedMissionChildDispatch(db, {
    taskId: authorization.taskId,
    parentTaskId: authorization.parentTaskId,
    tenantId: input.tenantId,
    principalId: input.principalId,
    workerId: input.workerId,
    leaseToken: input.leaseToken,
    expectedTaskVersion: authorization.taskVersion,
    expectedParentVersion: authorization.parentVersion,
    attempt: authorization.attempt,
    agentId: authorization.agentId,
    authorizationCheckedAt: input.authorizationCheckedAt,
    dispatchedAt: input.dispatchedAt,
  });
  if (!committed.accepted) {
    return {
      accepted: false, executable: false, stage: "persistence",
      reason: committed.reason,
    };
  }
  return {
    accepted: true, executable: false, taskId: committed.taskId,
    parentTaskId: committed.parentTaskId, dispatchId: committed.dispatchId,
    agentId: committed.agentId, attempt: committed.attempt,
    taskVersion: committed.taskVersion, parentVersion: committed.parentVersion,
    state: "dispatched",
  };
}
