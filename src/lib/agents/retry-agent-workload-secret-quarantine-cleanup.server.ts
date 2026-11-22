import type { D1Database } from "@cloudflare/workers-types";
import { claimAgentSecretQuarantineCleanupLease, releaseAgentSecretQuarantineCleanupLease } from "./agent-secret-quarantine-cleanup-lease.server";
import { recordAgentWorkloadSecretQuarantine } from "./record-agent-workload-secret-quarantine.server";

export interface AgentWorkloadQuarantineSecretDeleter {
  /** Must be idempotent: retries may follow an ambiguous timeout or a D1 commit failure. */
  delete(input: { reference: string }): Promise<void>;
}

export async function retryAgentWorkloadSecretQuarantineCleanup(
  db: D1Database,
  secretStore: AgentWorkloadQuarantineSecretDeleter,
  input: {
    credentialReference: string;
    actorUserId: string;
    actorPrincipalType?: "user" | "service" | "system";
    idempotencyKey: string;
    nowEpochSeconds?: number;
  },
): Promise<{ status: "recovered" | "already_recovered" | "not_found" | "in_progress" }> {
  if (
    !input.credentialReference || input.credentialReference.length > 300 ||
    !input.actorUserId || !input.actorUserId.trim() || input.actorUserId.length > 160 ||
    (input.actorPrincipalType !== undefined && !["user", "service", "system"].includes(input.actorPrincipalType)) ||
    !input.idempotencyKey || input.idempotencyKey.length < 12 || input.idempotencyKey.length > 160
  ) throw new Error("Invalid workload quarantine recovery input.");
  if (input.nowEpochSeconds !== undefined && (!Number.isSafeInteger(input.nowEpochSeconds) || input.nowEpochSeconds < 0)) throw new Error("Invalid workload quarantine recovery timestamp.");

  const row = await db.prepare(
    `SELECT workload_id,agent_id,credential_version,reason_code,status
     FROM agent_workload_secret_quarantine WHERE credential_reference=? LIMIT 1`,
  ).bind(input.credentialReference).first<{
    workload_id: string;
    agent_id: string;
    credential_version: number;
    reason_code: "provision_cleanup_failed" | "revocation_cleanup_failed";
    status: string;
  }>();
  if (!row) return { status: "not_found" };
  if (row.status === "recovered") return { status: "already_recovered" };
  const leaseToken = await claimAgentSecretQuarantineCleanupLease(db, {
    secretKind: "workload",
    credentialReference: input.credentialReference,
    nowEpochSeconds: input.nowEpochSeconds,
  });
  if (!leaseToken) return { status: "in_progress" };

  let recoveryCommitted = false;
  try {
    // The row may have been recovered after the initial read but before this
    // invocation acquired the lease. Re-check under the lease to avoid a
    // second delete after a previous worker completed and released its lease.
    const current = await db.prepare(
      "SELECT status FROM agent_workload_secret_quarantine WHERE credential_reference=? LIMIT 1",
    ).bind(input.credentialReference).first<{ status: string }>();
    if (!current) return { status: "not_found" };
    if (current.status === "recovered") {
      recoveryCommitted = true;
      return { status: "already_recovered" };
    }

    try {
      await secretStore.delete({ reference: input.credentialReference });
    } catch {
      const failureNow = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
      try {
        await recordAgentWorkloadSecretQuarantine(db, {
          credentialReference: input.credentialReference,
          workloadId: row.workload_id,
          agentId: row.agent_id,
          credentialVersion: row.credential_version,
          actorUserId: input.actorUserId,
          actorPrincipalType: input.actorPrincipalType,
          reasonCode: row.reason_code,
          nowEpochSeconds: failureNow,
          cleanupLease: { token: leaseToken, nowEpochSeconds: input.nowEpochSeconds },
        });
      } catch {
        throw new Error(
          "Workload secret cleanup and retry metadata persistence are unconfirmed; reference: " +
          input.credentialReference,
        );
      }
      throw new Error(
        "Workload secret cleanup remains unconfirmed; durable retry metadata was updated; reference: " +
        input.credentialReference,
      );
    }

    const leaseTokenDigest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(leaseToken),
    );
    const leaseTokenHash = Array.from(
      new Uint8Array(leaseTokenDigest),
      byte => byte.toString(16).padStart(2, "0"),
    ).join("");
    const recoveryNow = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
    const details = JSON.stringify({
      workloadId: row.workload_id,
      agentId: row.agent_id,
      credentialVersion: row.credential_version,
      cleanupRecoveredAtEpochSeconds: recoveryNow,
    });
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(details));
    const payloadHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    const leaseCommitNow = input.nowEpochSeconds ?? null;
    const results = await db.batch([
      db.prepare(
        `UPDATE agent_workload_secret_quarantine SET status='recovered',recovered_at_epoch_seconds=?
         WHERE credential_reference=? AND status='pending'
           AND EXISTS (
             SELECT 1 FROM agent_secret_quarantine_cleanup_leases lease
             WHERE lease.secret_kind='workload'
               AND lease.credential_reference=?
               AND lease.lease_token=?
               AND lease.lease_expires_at_epoch_seconds>COALESCE(?,unixepoch())
           )`,
      ).bind(recoveryNow,input.credentialReference,input.credentialReference,leaseTokenHash,leaseCommitNow),
      db.prepare(
        `INSERT INTO agent_audit_events
         (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
          details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
         SELECT ?,?,?,
          'agent.workload_secret_quarantine_recovered',
          'agent_workload_secret_quarantine',?,?,?,?,? WHERE changes()=1`,
      ).bind(
        crypto.randomUUID(), input.actorPrincipalType ?? "user", input.actorUserId, input.credentialReference, details, payloadHash,
        input.idempotencyKey, recoveryNow,
      ),
    ]);
    if (!Array.isArray(results) || results.length !== 2 ||
        results.some(result => result.success !== true ||
          !Number.isSafeInteger(result.meta?.changes) ||
          (result.meta.changes !== 0 && result.meta.changes !== 1))) {
      throw new Error("Quarantine recovery and audit batch was not confirmed by D1.");
    }
    if (results[0].meta.changes === 1) {
      if (results[1].meta.changes !== 1) {
        throw new Error("Quarantine recovery audit event was not confirmed by D1.");
      }
      recoveryCommitted = true;
      return { status: "recovered" };
    }
    const latest = await db.prepare(
      "SELECT status FROM agent_workload_secret_quarantine WHERE credential_reference=? LIMIT 1",
    ).bind(input.credentialReference).first<{status:string}>();
    if (latest?.status === "recovered") {
      recoveryCommitted = true;
      return { status: "already_recovered" };
    }
    if (latest?.status === "pending") {
      throw new Error("Quarantine cleanup lease expired or ownership was lost before recovery could be committed.");
    }
    return { status: "not_found" };

  } finally {
    try {
      await releaseAgentSecretQuarantineCleanupLease(db, {
        secretKind: "workload",
        credentialReference: input.credentialReference,
        leaseToken,
      });
    } catch (error) {
      // Recovery is already durable and audited; an unreleased lease is safe
      // to reclaim after expiry and must not turn a confirmed recovery into failure.
      // The cleanup error is intentionally surfaced when recovery is not durable.
      // eslint-disable-next-line no-unsafe-finally
      if (!recoveryCommitted) throw error;
    }
  }
}
