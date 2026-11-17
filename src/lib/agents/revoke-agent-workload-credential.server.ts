import type { D1Database } from "@cloudflare/workers-types";
import { recordAgentWorkloadSecretQuarantine } from "./record-agent-workload-secret-quarantine.server";
import { retryAgentWorkloadSecretQuarantineCleanup } from "./retry-agent-workload-secret-quarantine-cleanup.server";

export interface AgentWorkloadSecretRevoker {
  /** Delete must be idempotent so a previously quarantined cleanup can be retried safely. */
  delete(input: { reference: string }): Promise<void>;
}

export interface RevokeAgentWorkloadCredentialInput {
  workloadId: string;
  actorUserId: string;
  reasonCode: string;
  idempotencyKey: string;
  nowEpochSeconds?: number;
}

export type RevokeAgentWorkloadCredentialResult =
  | { status: "revoked"; workloadId: string }
  | { status: "already_inactive"; workloadId: string };

/**
 * Append-only audited revocation. The workload row is retained; its immutable
 * identity facts and secret reference are not rewritten or deleted.
 */
export async function revokeAgentWorkloadCredential(
  db: D1Database,
  secretStore: AgentWorkloadSecretRevoker,
  input: RevokeAgentWorkloadCredentialInput,
): Promise<RevokeAgentWorkloadCredentialResult> {
  if (
    !input.workloadId.trim() || input.workloadId.length > 160 ||
    !input.actorUserId.trim() || input.actorUserId.length > 160 ||
    !/^[a-z][a-z0-9._-]{2,79}$/.test(input.reasonCode) ||
    input.idempotencyKey.trim().length < 12 ||
    input.idempotencyKey.length > 160
  ) throw new Error("Invalid workload credential revocation input.");

  const now = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new Error("Invalid revocation timestamp.");
  }

  const identity = await db.prepare(
    "SELECT credential_reference,agent_id,credential_version,status FROM agent_workload_identities WHERE workload_id=?",
  ).bind(input.workloadId).first<{
    credential_reference: string;
    agent_id: string;
    credential_version: number;
    status: "active" | "suspended" | "revoked";
  }>();
  if (!identity) return { status: "already_inactive", workloadId: input.workloadId };

  const deleteSecretOrQuarantine = async () => {
    const quarantine = await db.prepare(
      "SELECT status FROM agent_workload_secret_quarantine WHERE credential_reference=? LIMIT 1",
    ).bind(identity.credential_reference).first<{ status: string }>();
    if (quarantine) {
      const recovered = await retryAgentWorkloadSecretQuarantineCleanup(db, secretStore, {
        credentialReference: identity.credential_reference,
        actorUserId: input.actorUserId,
        idempotencyKey: input.idempotencyKey,
        nowEpochSeconds: now,
      });
      if (recovered.status === "recovered" || recovered.status === "already_recovered") return;
      if (recovered.status === "in_progress") {
        throw new Error("Workload secret cleanup is already in progress under another worker lease.");
      }
      throw new Error("Workload quarantine record disappeared before cleanup could be confirmed.");
    }
    try {
      await secretStore.delete({ reference: identity.credential_reference });
    } catch {
      try {
        await recordAgentWorkloadSecretQuarantine(db, {
          credentialReference: identity.credential_reference,
          workloadId: input.workloadId,
          agentId: identity.agent_id,
          credentialVersion: identity.credential_version,
          actorUserId: input.actorUserId,
          reasonCode: "revocation_cleanup_failed",
          nowEpochSeconds: now,
        });
      } catch {
        throw new Error(
          "Credential is revoked or inactive in D1, but secret deletion and durable quarantine are unconfirmed; retry cleanup for secret reference: " +
          identity.credential_reference,
        );
      }
      throw new Error(
        "Credential is revoked or inactive in D1, but secret deletion is unconfirmed; durable quarantine was recorded for secret reference: " +
        identity.credential_reference,
      );
    }
  };

  // A prior D1 revocation may have succeeded while the external secret-store
  // delete failed. Retry cleanup even though the identity is already revoked.
  if (identity.status === "revoked") {
    await deleteSecretOrQuarantine();
    return { status: "already_inactive", workloadId: input.workloadId };
  }

  const details = JSON.stringify({
    workloadId: input.workloadId,
    reasonCode: input.reasonCode,
    revokedAtEpochSeconds: now,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(details));
  const payloadHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const results = await db.batch([
    db.prepare(
      "UPDATE agent_workload_identities SET status='revoked',revoked_at_epoch_seconds=? WHERE workload_id=? AND status IN ('active','suspended') AND revoked_at_epoch_seconds IS NULL",
    ).bind(now, input.workloadId),
    db.prepare(
      "INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) SELECT ?,'user',?,'agent.workload_credential_revoked','agent_workload_identity',?,?,?,?,? WHERE changes()=1",
    ).bind(
      crypto.randomUUID(),
      input.actorUserId,
      input.workloadId,
      details,
      payloadHash,
      input.idempotencyKey,
      now,
    ),
  ]);
  if (
    !Array.isArray(results) || results.length !== 2 ||
    results.some(result =>
      result.success !== true ||
      !Number.isSafeInteger(result.meta?.changes) ||
      (result.meta.changes !== 0 && result.meta.changes !== 1)
    )
  ) {
    throw new Error("Workload credential revocation and audit batch was not confirmed by D1.");
  }
  const changed = results[0].meta.changes;
  if ((changed === 1 && results[1].meta.changes !== 1) ||
      (changed === 0 && results[1].meta.changes !== 0)) {
    throw new Error("Workload credential revocation audit event was not confirmed by D1.");
  }
  if (changed !== 1) {
    await deleteSecretOrQuarantine();
    return { status: "already_inactive", workloadId: input.workloadId };
  }
  await deleteSecretOrQuarantine();
  return { status: "revoked", workloadId: input.workloadId };
}
