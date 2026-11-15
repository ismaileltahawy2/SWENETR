import type { D1Database } from "@cloudflare/workers-types";
import type { AiTaskAuthorizationContext } from "./task-authorization";
import type { SwenetrRole } from "./capability-registry";
import type { AgentHandler } from "./agent-orchestrator";
import { authorizeClaimedMissionChildForDispatch } from "./mission-child-final-authorization";
import { commitAuthorizedMissionChildDispatch } from "./mission-child-dispatch-ledger";
import { snapshotPlainData } from "./plain-data-snapshot";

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
    /** Transitional caller-supplied map; not trusted registry authority. */
    handlers: Readonly<Record<string, AgentHandler | undefined>>;
  },
): Promise<MissionChildDispatchServiceResult> {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)) {
    return { accepted: false, executable: false, stage: "authorization", reason: "invalid_input" };
  }
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const allowed = new Set([
    "taskId","parentTaskId","tenantId","principalId","workerId","leaseToken",
    "expectedTaskVersion","expectedParentVersion","role","authorizationCheckedAt",
    "dispatchedAt","authorization","handlers",
  ]);
  if (Reflect.ownKeys(input).some((key) =>
    typeof key !== "string" || !allowed.has(key) || !("value" in (descriptors[key] ?? {}))
  )) {
    return { accepted: false, executable: false, stage: "authorization", reason: "invalid_input" };
  }
  const read = (key: string) => descriptors[key]?.value;
  const safe = snapshotPlainData({
    taskId: read("taskId"), parentTaskId: read("parentTaskId"),
    tenantId: read("tenantId"), principalId: read("principalId"),
    workerId: read("workerId"), leaseToken: read("leaseToken"),
    expectedTaskVersion: read("expectedTaskVersion"),
    expectedParentVersion: read("expectedParentVersion"), role: read("role"),
    authorizationCheckedAt: read("authorizationCheckedAt"),
    dispatchedAt: read("dispatchedAt"), authorization: read("authorization"),
  });
  const handlers = read("handlers");
  if (!safe || typeof safe !== "object" || Array.isArray(safe) ||
      !handlers || typeof handlers !== "object" || Array.isArray(handlers)) {
    return { accepted: false, executable: false, stage: "authorization", reason: "invalid_input" };
  }
  const value = safe as Omit<typeof input, "handlers">;
  const authorization = await authorizeClaimedMissionChildForDispatch(db, {
    taskId: value.taskId,
    parentTaskId: value.parentTaskId,
    tenantId: value.tenantId,
    principalId: value.principalId,
    workerId: value.workerId,
    leaseToken: value.leaseToken,
    expectedTaskVersion: value.expectedTaskVersion,
    expectedParentVersion: value.expectedParentVersion,
    role: value.role,
    now: value.authorizationCheckedAt,
    authorization: value.authorization,
    handlers: handlers as Readonly<Record<string, AgentHandler | undefined>>,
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
    tenantId: value.tenantId,
    principalId: value.principalId,
    workerId: value.workerId,
    leaseToken: value.leaseToken,
    expectedTaskVersion: authorization.taskVersion,
    expectedParentVersion: authorization.parentVersion,
    attempt: authorization.attempt,
    agentId: authorization.agentId,
    authorizationCheckedAt: value.authorizationCheckedAt,
    dispatchedAt: value.dispatchedAt,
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
