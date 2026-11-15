import type { D1Database } from "@cloudflare/workers-types";
import type { AiTaskAuthorizationContext } from "./task-authorization";
import type { SwenetrRole } from "./capability-registry";
import { aiTaskEnvelopeSchema } from "./task-contract";
import { planAgentDispatch, type AgentHandler } from "./agent-orchestrator";
import { snapshotPlainData } from "./plain-data-snapshot";
import { inspectClaimedMissionChildForDispatch } from "./mission-child-claim-ledger";
import { resolveTrustedAgentHandler } from "./trusted-agent-handler-registry";

type Database = Pick<D1Database, "prepare">;

type PersistedTaskRow = {
  task_id: string;
  parent_task_id: string | null;
  tenant_id: string;
  principal_kind: string;
  principal_id: string;
  mode: string;
  state: string;
  version: number;
  envelope_json: string;
};

export type MissionChildFinalAuthorizationResult =
  | {
      accepted: true;
      executable: false;
      taskId: string;
      parentTaskId: string;
      taskVersion: number;
      parentVersion: number;
      agentId: string;
      attempt: number;
      leaseExpiresAt: string;
      authorization: "read_only";
    }
  | {
      accepted: false;
      executable: false;
      reason:
        | "invalid_input"
        | "claim_not_owned"
        | "persisted_task_unavailable"
        | "persisted_task_invalid"
        | "authorization_context_invalid"
        | "authorization_denied"
        | "handler_unavailable"
        | "persistence_failed";
      detail?: string;
    };

/**
 * Final, fail-closed authorization preflight for a claimed policy_checked child.
 * Reloads the authoritative task envelope, revalidates the live claim, performs
 * capability/identity/resource-owner authorization and deterministic agent
 * routing, checks the supplied handler map (not yet a server-owned trusted registry), then rechecks the
 * claim after those checks. It never invokes the handler or mutates task state.
 */
export async function authorizeClaimedMissionChildForDispatch(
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
    now: string;
    authorization: AiTaskAuthorizationContext;
    handlers: Readonly<Record<string, AgentHandler | undefined>>;
  },
): Promise<MissionChildFinalAuthorizationResult> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const allowedKeys = new Set([
    "taskId","parentTaskId","tenantId","principalId","workerId","leaseToken",
    "expectedTaskVersion","expectedParentVersion","role","now","authorization","handlers",
  ]);
  if (Reflect.ownKeys(input).some((key) =>
    typeof key !== "string" || !allowedKeys.has(key) ||
    !("value" in (descriptors[key] ?? {}))
  ) || (Object.getPrototypeOf(input) !== Object.prototype &&
        Object.getPrototypeOf(input) !== null)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const read = (key: string) => descriptors[key]?.value;
  const safe = snapshotPlainData({
    taskId: read("taskId"), parentTaskId: read("parentTaskId"),
    tenantId: read("tenantId"), principalId: read("principalId"),
    workerId: read("workerId"), leaseToken: read("leaseToken"),
    expectedTaskVersion: read("expectedTaskVersion"),
    expectedParentVersion: read("expectedParentVersion"),
    role: read("role"), now: read("now"), authorization: read("authorization"),
  });
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const value = {
    ...(safe as object),
    handlers: read("handlers"),
  } as typeof input;
  const nonblank = (item: unknown, max: number) =>
    typeof item === "string" && item.trim().length > 0 && item.length <= max;
  if (!nonblank(value.taskId,128) || !nonblank(value.parentTaskId,128) ||
      !nonblank(value.tenantId,128) || !nonblank(value.principalId,128) ||
      !nonblank(value.workerId,128) || !nonblank(value.leaseToken,256) ||
      value.leaseToken.length < 16 ||
      !Number.isSafeInteger(value.expectedTaskVersion) || value.expectedTaskVersion < 1 ||
      !Number.isSafeInteger(value.expectedParentVersion) || value.expectedParentVersion < 0 ||
      !nonblank(value.now,64) ||
      !["customer","merchant","supplier"].includes(value.role)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }

  const authorization = snapshotPlainData(value.authorization);
  if (!authorization || typeof authorization !== "object" || Array.isArray(authorization)) {
    return { accepted: false, executable: false, reason: "authorization_context_invalid" };
  }
  const context = authorization as AiTaskAuthorizationContext;
  if (context.authenticated !== true || context.actorId !== value.principalId ||
      context.tenantId !== value.tenantId || context.role !== value.role ||
      context.now !== value.now || !context.resourceOwners ||
      typeof context.resourceOwners !== "object" || Array.isArray(context.resourceOwners)) {
    return { accepted: false, executable: false, reason: "authorization_context_invalid" };
  }

  const handlers = value.handlers;
  if (!handlers || typeof handlers !== "object" || Array.isArray(handlers) ||
      (Object.getPrototypeOf(handlers) !== Object.prototype &&
       Object.getPrototypeOf(handlers) !== null)) {
    return { accepted: false, executable: false, reason: "handler_unavailable" };
  }
  // Snapshot the supplied handler map before the first await to prevent mutation races.
  // IMPORTANT: this map is still supplied by the caller; it is not yet a trusted
  // server-owned registry and must not be treated as production invocation authority.
  const handlerSnapshot: Record<string, AgentHandler | undefined> = Object.create(null);
  for (const key of Reflect.ownKeys(handlers)) {
    if (typeof key !== "string") {
      return { accepted: false, executable: false, reason: "handler_unavailable" };
    }
    const descriptor = Object.getOwnPropertyDescriptor(handlers, key);
    if (!descriptor || !("value" in descriptor) ||
        !(descriptor.value === undefined || typeof descriptor.value === "function")) {
      return { accepted: false, executable: false, reason: "handler_unavailable" };
    }
    Object.defineProperty(handlerSnapshot, key, {
      value: descriptor.value, enumerable: true, writable: false, configurable: false,
    });
  }
  Object.freeze(handlerSnapshot);

  try {
    const row = await db.prepare(
      `SELECT task_id,parent_task_id,tenant_id,principal_kind,principal_id,
              mode,state,version,envelope_json
       FROM ai_task_runs
       WHERE task_id=? AND parent_task_id=? AND tenant_id=?
         AND principal_kind='human' AND principal_id=?
         AND mode='read' AND state='policy_checked' AND version=?`,
    ).bind(
      value.taskId,value.parentTaskId,value.tenantId,value.principalId,
      value.expectedTaskVersion,
    ).first<PersistedTaskRow>();
    if (!row) return { accepted: false, executable: false, reason: "persisted_task_unavailable" };
    let rawEnvelope: unknown;
    try { rawEnvelope = JSON.parse(row.envelope_json); }
    catch { return { accepted: false, executable: false, reason: "persisted_task_invalid" }; }
    const parsed = aiTaskEnvelopeSchema.safeParse(rawEnvelope);
    if (!parsed.success || parsed.data.taskId !== row.task_id ||
        parsed.data.parentTaskId !== row.parent_task_id ||
        parsed.data.tenantId !== row.tenant_id ||
        parsed.data.principal.kind !== row.principal_kind ||
        parsed.data.principal.id !== row.principal_id ||
        parsed.data.mode !== row.mode || parsed.data.mode !== "read") {
      return { accepted: false, executable: false, reason: "persisted_task_invalid" };
    }

    const claimInput = {
      taskId: value.taskId, parentTaskId: value.parentTaskId,
      tenantId: value.tenantId, principalId: value.principalId,
      workerId: value.workerId, leaseToken: value.leaseToken,
      expectedTaskVersion: value.expectedTaskVersion,
      expectedParentVersion: value.expectedParentVersion, now: value.now,
    };
    const before = await inspectClaimedMissionChildForDispatch(db, claimInput);
    if (!before.accepted) {
      return { accepted: false, executable: false, reason: "claim_not_owned" };
    }
    const dispatch = planAgentDispatch(parsed.data, context);
    if (!dispatch.accepted) {
      return {
        accepted: false, executable: false, reason: "authorization_denied",
        detail: dispatch.reason,
      };
    }
    // Durable execution resolves code only from the deployment-owned registry.
    // The compatibility input.handlers map is intentionally never consulted.
    const trustedHandler = resolveTrustedAgentHandler(dispatch.agent.id);
    if (typeof trustedHandler !== "function") {
      return {
        accepted: false, executable: false, reason: "handler_unavailable",
        detail: dispatch.agent.id,
      };
    }

    const after = await inspectClaimedMissionChildForDispatch(db, claimInput);
    if (!after.accepted || after.taskVersion !== before.taskVersion ||
        after.parentVersion !== before.parentVersion ||
        after.attempt !== before.attempt ||
        after.leaseExpiresAt !== before.leaseExpiresAt) {
      return { accepted: false, executable: false, reason: "claim_not_owned" };
    }
    return {
      accepted: true,
      executable: false,
      taskId: row.task_id,
      parentTaskId: value.parentTaskId,
      taskVersion: row.version,
      parentVersion: after.parentVersion,
      agentId: dispatch.agent.id,
      attempt: after.attempt,
      leaseExpiresAt: after.leaseExpiresAt,
      authorization: "read_only",
    };
  } catch {
    return { accepted: false, executable: false, reason: "persistence_failed" };
  }
}
