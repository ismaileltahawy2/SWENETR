import type { D1Database } from "@cloudflare/workers-types";

export interface AgentWorkloadSecretRevoker {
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
    "SELECT credential_reference FROM agent_workload_identities WHERE workload_id=? AND status IN ('active','suspended')",
  ).bind(input.workloadId).first<{ credential_reference: string }>();
  if (!identity) return { status: "already_inactive", workloadId: input.workloadId };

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
  const changed = results[0]?.meta?.changes ?? 0;
  if (changed !== 1) return { status: "already_inactive", workloadId: input.workloadId };
  try {
    await secretStore.delete({ reference: identity.credential_reference });
  } catch {
    throw new Error("Credential is revoked in D1, but secret deletion is unconfirmed; quarantine secret reference: " + identity.credential_reference);
  }
  return { status: "revoked", workloadId: input.workloadId };
}
