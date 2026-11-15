import type { D1Database } from "@cloudflare/workers-types";
import { snapshotPlainData } from "./plain-data-snapshot";
import { isValidAiTaskTimestamp } from "./task-timestamp";

type Database = Pick<D1Database, "prepare" | "batch">;

export type MissionChildClaimResult =
  | {
      ok: true;
      executable: false;
      taskId: string;
      parentTaskId: string;
      workerId: string;
      attempt: number;
      taskVersion: number;
      parentVersion: number;
      leaseExpiresAt: string;
      reclaimed: boolean;
    }
  | {
      ok: false;
      executable: false;
      reason: "invalid_input" | "claim_conflict" | "persistence_failed";
    };

const MAX_LEASE_MS = 5 * 60 * 1000;

/**
 * Acquires an exclusive, durable lease for a queued mission child.
 *
 * The database statement itself rechecks the immutable parent-child link,
 * tenant/principal scope, child version/state, and the exact parent version
 * while requiring the parent to remain policy_checked. An unexpired claim
 * cannot be overwritten. Expired claims can be reclaimed with a new token.
 *
 * A claim is coordination metadata only: it does not transition the task,
 * authorize a handler invocation, or enable execution/side effects.
 */
export async function claimAiMissionChildExecution(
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
    now: string;
    leaseExpiresAt: string;
  },
): Promise<MissionChildClaimResult> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { ok: false, executable: false, reason: "invalid_input" };
  }
  const value = safe as typeof input;
  const nonblank = (item: unknown, max: number) =>
    typeof item === "string" && item.trim().length > 0 && item.length <= max;
  if (!nonblank(value.taskId, 128) || !nonblank(value.parentTaskId, 128) ||
      !nonblank(value.tenantId, 128) || !nonblank(value.principalId, 128) ||
      !nonblank(value.workerId, 128) || !nonblank(value.leaseToken, 256) ||
      value.leaseToken.length < 16 ||
      !Number.isSafeInteger(value.expectedTaskVersion) || value.expectedTaskVersion < 0 ||
      !Number.isSafeInteger(value.expectedParentVersion) || value.expectedParentVersion < 0 ||
      !isValidAiTaskTimestamp(value.now) ||
      !isValidAiTaskTimestamp(value.leaseExpiresAt)) {
    return { ok: false, executable: false, reason: "invalid_input" };
  }
  const nowMs = Date.parse(value.now);
  const expiresMs = Date.parse(value.leaseExpiresAt);
  if (expiresMs <= nowMs || expiresMs - nowMs > MAX_LEASE_MS) {
    return { ok: false, executable: false, reason: "invalid_input" };
  }

  try {
    const results = await db.batch([
      db.prepare(
        `INSERT INTO ai_mission_child_claims
          (task_id,parent_task_id,tenant_id,principal_id,worker_id,lease_token,
           task_version,parent_version,attempt,claimed_at,lease_expires_at)
         SELECT child.task_id,link.parent_task_id,child.tenant_id,child.principal_id,
                ?,?,?,?,1,?,?
         FROM ai_task_runs child
         JOIN ai_mission_child_links link
           ON link.child_task_id=child.task_id
          AND link.parent_task_id=?
          AND link.tenant_id=?
          AND link.principal_id=?
         JOIN ai_task_runs parent
           ON parent.task_id=link.parent_task_id
          AND parent.tenant_id=link.tenant_id
          AND parent.principal_kind='human'
          AND parent.principal_id=link.principal_id
         WHERE child.task_id=?
           AND child.tenant_id=?
           AND child.principal_kind='human'
           AND child.principal_id=?
           AND child.mode='read'
           AND child.state='queued'
           AND child.version=?
           AND json_extract(child.envelope_json,'$.taskId')=child.task_id
           AND json_extract(child.envelope_json,'$.mode')='read'
           AND json_extract(child.envelope_json,'$.principal.kind')='human'
           AND json_extract(child.envelope_json,'$.parentTaskId')=link.parent_task_id
           AND json_extract(child.envelope_json,'$.tenantId')=link.tenant_id
           AND json_extract(child.envelope_json,'$.principal.id')=link.principal_id
           AND julianday(json_extract(child.envelope_json,'$.expiresAt'))>julianday(?)
           AND julianday(child.updated_at)<=julianday(?)
           AND julianday(?)<=julianday(json_extract(child.envelope_json,'$.expiresAt'))
           AND parent.mode='read'
           AND parent.state='policy_checked'
           AND parent.version=?
           AND json_extract(parent.envelope_json,'$.taskId')=parent.task_id
           AND json_extract(parent.envelope_json,'$.parentTaskId') IS NULL
           AND json_extract(parent.envelope_json,'$.tenantId')=link.tenant_id
           AND json_extract(parent.envelope_json,'$.principal.id')=link.principal_id
           AND json_extract(parent.envelope_json,'$.mode')='read'
           AND json_extract(parent.envelope_json,'$.principal.kind')='human'
           AND julianday(parent.updated_at)<=julianday(?)
           AND julianday(json_extract(parent.envelope_json,'$.expiresAt'))>julianday(?)
           AND julianday(?)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
         ON CONFLICT(task_id) DO UPDATE SET
           worker_id=excluded.worker_id,
           lease_token=excluded.lease_token,
           task_version=excluded.task_version,
           parent_version=excluded.parent_version,
           attempt=ai_mission_child_claims.attempt+1,
           claimed_at=excluded.claimed_at,
           lease_expires_at=excluded.lease_expires_at
         WHERE julianday(ai_mission_child_claims.lease_expires_at)<=julianday(excluded.claimed_at)`,
      ).bind(
        value.workerId, value.leaseToken, value.expectedTaskVersion,
        value.expectedParentVersion, value.now, value.leaseExpiresAt,
        value.parentTaskId, value.tenantId, value.principalId,
        value.taskId, value.tenantId, value.principalId,
        value.expectedTaskVersion, value.now, value.now, value.leaseExpiresAt,
        value.expectedParentVersion, value.now, value.now, value.leaseExpiresAt,
      ),
      db.prepare(
        `INSERT INTO ai_mission_child_claim_events
          (id,task_id,attempt,event_type,worker_id,task_version,parent_version,occurred_at)
         SELECT 'ai-mission-child-claim:'||task_id||':'||attempt,
                task_id,attempt,
                CASE WHEN attempt=1 THEN 'claimed' ELSE 'reclaimed' END,
                worker_id,task_version,parent_version,claimed_at
         FROM ai_mission_child_claims
         WHERE task_id=? AND lease_token=? AND worker_id=? AND claimed_at=?
           AND NOT EXISTS (
             SELECT 1 FROM ai_mission_child_claim_events event
             WHERE event.task_id=ai_mission_child_claims.task_id
               AND event.attempt=ai_mission_child_claims.attempt
           )`,
      ).bind(value.taskId, value.leaseToken, value.workerId, value.now),
    ]);

    if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) {
      return { ok: false, executable: false, reason: "claim_conflict" };
    }
    const row = await db.prepare(
      `SELECT attempt,task_version,parent_version,lease_expires_at
       FROM ai_mission_child_claims
       WHERE task_id=? AND lease_token=? AND worker_id=? AND claimed_at=?`,
    ).bind(value.taskId, value.leaseToken, value.workerId, value.now)
      .first<{ attempt: number; task_version: number; parent_version: number; lease_expires_at: string }>();
    if (!row) return { ok: false, executable: false, reason: "persistence_failed" };
    return {
      ok: true,
      executable: false,
      taskId: value.taskId,
      parentTaskId: value.parentTaskId,
      workerId: value.workerId,
      attempt: row.attempt,
      taskVersion: row.task_version,
      parentVersion: row.parent_version,
      leaseExpiresAt: row.lease_expires_at,
      reclaimed: row.attempt > 1,
    };
  } catch {
    return { ok: false, executable: false, reason: "persistence_failed" };
  }
}

export type MissionChildClaimInspection =
  | {
      accepted: true;
      executable: false;
      taskId: string;
      parentTaskId: string;
      workerId: string;
      attempt: number;
      taskVersion: number;
      parentVersion: number;
      leaseExpiresAt: string;
    }
  | {
      accepted: false;
      executable: false;
      reason: "invalid_input" | "claim_not_owned" | "persistence_failed";
    };

/**
 * Revalidates current lease ownership and both task versions from storage.
 * This is a preflight observation only; it does not authorize a handler,
 * transition task state, or return execution permission.
 */
export async function inspectAiMissionChildExecutionClaim(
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
    now: string;
  },
): Promise<MissionChildClaimInspection> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const value = safe as typeof input;
  const nonblank = (item: unknown, max: number) =>
    typeof item === "string" && item.trim().length > 0 && item.length <= max;
  if (!nonblank(value.taskId, 128) || !nonblank(value.parentTaskId, 128) ||
      !nonblank(value.tenantId, 128) || !nonblank(value.principalId, 128) ||
      !nonblank(value.workerId, 128) || !nonblank(value.leaseToken, 256) ||
      value.leaseToken.length < 16 ||
      !Number.isSafeInteger(value.expectedTaskVersion) || value.expectedTaskVersion < 0 ||
      !Number.isSafeInteger(value.expectedParentVersion) || value.expectedParentVersion < 0 ||
      !isValidAiTaskTimestamp(value.now)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }

  try {
    const row = await db.prepare(
      `SELECT claim.task_id,claim.parent_task_id,claim.worker_id,claim.attempt,
              claim.task_version,claim.parent_version,claim.lease_expires_at
       FROM ai_mission_child_claims claim
       JOIN ai_mission_child_links link
         ON link.child_task_id=claim.task_id
        AND link.parent_task_id=claim.parent_task_id
        AND link.tenant_id=claim.tenant_id
        AND link.principal_id=claim.principal_id
       JOIN ai_task_runs child
         ON child.task_id=claim.task_id
        AND child.tenant_id=claim.tenant_id
        AND child.principal_kind='human'
        AND child.principal_id=claim.principal_id
        AND child.mode='read'
        AND child.state='queued'
        AND child.version=claim.task_version
        AND json_extract(child.envelope_json,'$.taskId')=child.task_id
        AND json_extract(child.envelope_json,'$.mode')='read'
           AND json_extract(child.envelope_json,'$.principal.kind')='human'
        AND json_extract(child.envelope_json,'$.parentTaskId')=link.parent_task_id
        AND json_extract(child.envelope_json,'$.tenantId')=link.tenant_id
        AND json_extract(child.envelope_json,'$.principal.id')=link.principal_id
        AND julianday(child.updated_at)<=julianday(?)
        AND julianday(json_extract(child.envelope_json,'$.expiresAt'))>julianday(?)
        AND julianday(claim.lease_expires_at)<=julianday(json_extract(child.envelope_json,'$.expiresAt'))
       JOIN ai_task_runs parent
         ON parent.task_id=claim.parent_task_id
        AND parent.tenant_id=claim.tenant_id
        AND parent.principal_kind='human'
        AND parent.principal_id=claim.principal_id
        AND parent.mode='read'
        AND parent.state='policy_checked'
        AND parent.version=claim.parent_version
        AND json_extract(parent.envelope_json,'$.taskId')=parent.task_id
        AND json_extract(parent.envelope_json,'$.parentTaskId') IS NULL
        AND json_extract(parent.envelope_json,'$.tenantId')=claim.tenant_id
        AND json_extract(parent.envelope_json,'$.principal.id')=claim.principal_id
        AND json_extract(parent.envelope_json,'$.mode')='read'
           AND json_extract(parent.envelope_json,'$.principal.kind')='human'
        AND julianday(parent.updated_at)<=julianday(?)
        AND julianday(json_extract(parent.envelope_json,'$.expiresAt'))>julianday(?)
        AND julianday(claim.lease_expires_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
       WHERE claim.task_id=? AND claim.parent_task_id=?
         AND claim.tenant_id=? AND claim.principal_id=?
         AND claim.worker_id=? AND claim.lease_token=?
         AND claim.task_version=? AND claim.parent_version=?
         AND julianday(claim.lease_expires_at)>julianday(?)
       LIMIT 1`,
    ).bind(
      value.now, value.now, value.now, value.now, value.taskId, value.parentTaskId,
      value.tenantId, value.principalId, value.workerId, value.leaseToken,
      value.expectedTaskVersion, value.expectedParentVersion, value.now,
    ).first<{
      task_id: string; parent_task_id: string; worker_id: string; attempt: number;
      task_version: number; parent_version: number; lease_expires_at: string;
    }>();
    if (!row) return { accepted: false, executable: false, reason: "claim_not_owned" };
    return {
      accepted: true,
      executable: false,
      taskId: row.task_id,
      parentTaskId: row.parent_task_id,
      workerId: row.worker_id,
      attempt: row.attempt,
      taskVersion: row.task_version,
      parentVersion: row.parent_version,
      leaseExpiresAt: row.lease_expires_at,
    };
  } catch {
    return { accepted: false, executable: false, reason: "persistence_failed" };
  }
}
