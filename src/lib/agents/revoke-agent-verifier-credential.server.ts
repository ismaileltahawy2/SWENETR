import type { D1Database } from "@cloudflare/workers-types";
import { recordAgentVerifierSecretQuarantine } from "./record-agent-verifier-secret-quarantine.server";
import { retryAgentVerifierSecretQuarantineCleanup } from "./retry-agent-verifier-secret-quarantine-cleanup.server";

export interface AgentVerifierSecretRevoker {
  delete(input: { reference: string }): Promise<void>;
}

export interface RevokeAgentVerifierCredentialInput {
  verifierId: string;
  verifierVersion: string;
  credentialVersion: number;
  actorUserId: string;
  reasonCode: string;
  idempotencyKey: string;
  nowEpochSeconds?: number;
}

export type RevokeAgentVerifierCredentialResult =
  | { status: "revoked"; verifierId: string; verifierVersion: string; credentialVersion: number }
  | { status: "already_inactive"; verifierId: string; verifierVersion: string; credentialVersion: number };

/**
 * Revokes the D1 credential authority first, then removes its server-side secret.
 * If secret deletion fails, the credential remains revoked and the reference
 * must be quarantined; authentication will fail because D1 is authoritative.
 */
export async function revokeAgentVerifierCredential(
  db: D1Database,
  secretStore: AgentVerifierSecretRevoker,
  input: RevokeAgentVerifierCredentialInput,
): Promise<RevokeAgentVerifierCredentialResult> {
  if (
    !input.verifierId.trim() || input.verifierId.length > 160 ||
    !input.verifierVersion.trim() || input.verifierVersion.length > 80 ||
    !Number.isSafeInteger(input.credentialVersion) || input.credentialVersion < 1 ||
    !input.actorUserId.trim() || input.actorUserId.length > 160 ||
    !/^[a-z][a-z0-9._-]{2,79}$/.test(input.reasonCode) ||
    input.idempotencyKey.trim().length < 12 || input.idempotencyKey.length > 160
  ) throw new Error("Invalid verifier credential revocation input.");

  const now=input.nowEpochSeconds??Math.floor(Date.now()/1000);
  if(!Number.isSafeInteger(now)||now<0) throw new Error("Invalid revocation timestamp.");

  const row=await db.prepare(
    `SELECT credential_reference,status FROM agent_verifier_credentials
     WHERE verifier_id=? AND verifier_version=? AND credential_version=?`,
  ).bind(input.verifierId,input.verifierVersion,input.credentialVersion)
    .first<{credential_reference:string;status:string}>();
  if(!row) {
    return {
      status:"already_inactive",
      verifierId:input.verifierId,
      verifierVersion:input.verifierVersion,
      credentialVersion:input.credentialVersion,
    };
  }
  const deleteSecretOrQuarantine = async () => {
    let retryingPendingQuarantine = false;
    try {
      const quarantine = await db.prepare(
        "SELECT status FROM agent_verifier_secret_quarantine WHERE credential_reference=? LIMIT 1",
      ).bind(row.credential_reference).first<{status:string}>();
      if (quarantine?.status === "pending") {
        retryingPendingQuarantine = true;
        const cleanupKeyDigest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(input.idempotencyKey),
        );
        const cleanupIdempotencyKey = "verifier-cleanup:" +
          Array.from(new Uint8Array(cleanupKeyDigest), byte => byte.toString(16).padStart(2, "0")).join("");
        const cleanup = await retryAgentVerifierSecretQuarantineCleanup(db, secretStore, {
          credentialReference: row.credential_reference,
          actorUserId: input.actorUserId,
          idempotencyKey: cleanupIdempotencyKey,
          nowEpochSeconds: now,
        });
        if (cleanup.status === "in_progress") {
          throw new Error("Verifier secret cleanup is already in progress under another worker lease.");
        }
        if (cleanup.status === "not_found") {
          throw new Error("Verifier quarantine record disappeared before cleanup could be confirmed.");
        }
      } else if (quarantine?.status === "recovered") {
        return;
      } else if (!quarantine) {
        await secretStore.delete({reference:row.credential_reference});
      } else {
        throw new Error("Verifier quarantine has an unsupported status; cleanup was not attempted.");
      }
    } catch (error) {
      // The retry service owns failure metadata for an existing pending row.
      // Re-recording here would count one failed delete twice and append a
      // duplicate quarantine audit event.
      if (retryingPendingQuarantine) throw error;
      if (error instanceof Error && /unsupported status/.test(error.message)) throw error;
      try {
        await recordAgentVerifierSecretQuarantine(db, {
          credentialReference: row.credential_reference,
          verifierId: input.verifierId,
          verifierVersion: input.verifierVersion,
          credentialVersion: input.credentialVersion,
          actorUserId: input.actorUserId,
          reasonCode: "revocation_cleanup_failed",
          nowEpochSeconds: now,
        });
      } catch (error) {
        // ErrorOptions.cause preserves the original cleanup failure for server-side diagnostics.
        throw new Error(
          "Verifier credential is revoked, but secret deletion and durable quarantine are unconfirmed; reference: " +
          row.credential_reference,
          { cause: error },
        );
      }
      throw new Error(
        "Verifier credential is revoked; secret reference was durably quarantined for cleanup: " +
        row.credential_reference,
        { cause: error },
      );
    }
  };

  if(row.status==="revoked") {
    await deleteSecretOrQuarantine();
    return {
      status:"already_inactive",
      verifierId:input.verifierId,
      verifierVersion:input.verifierVersion,
      credentialVersion:input.credentialVersion,
    };
  }

  const details=JSON.stringify({
    verifierId:input.verifierId,
    verifierVersion:input.verifierVersion,
    credentialVersion:input.credentialVersion,
    reasonCode:input.reasonCode,
    revokedAtEpochSeconds:now,
  });
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(details));
  const payloadHash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
  const results=await db.batch([
    db.prepare(
      `UPDATE agent_verifier_credentials SET status='revoked',revoked_at_epoch_seconds=?
       WHERE verifier_id=? AND verifier_version=? AND credential_version=?
         AND status IN ('active','suspended') AND revoked_at_epoch_seconds IS NULL`,
    ).bind(now,input.verifierId,input.verifierVersion,input.credentialVersion),
    db.prepare(
      `INSERT INTO agent_audit_events
       (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
        details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
       SELECT ?,'user',?,'agent.verifier_credential_revoked','agent_verifier_credential',
        ?,?,?,?,? WHERE changes()=1`,
    ).bind(
      crypto.randomUUID(),input.actorUserId,
      input.verifierId+"@"+input.verifierVersion+"/credential/"+input.credentialVersion,
      details,payloadHash,input.idempotencyKey,now,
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
    throw new Error("Verifier credential revocation and audit batch was not confirmed by D1.");
  }
  const changed = results[0].meta.changes;
  if ((changed === 1 && results[1].meta.changes !== 1) ||
      (changed === 0 && results[1].meta.changes !== 0)) {
    throw new Error("Verifier credential revocation audit event was not confirmed by D1.");
  }
  if(changed!==1) {
    await deleteSecretOrQuarantine();
    return {
      status:"already_inactive",
      verifierId:input.verifierId,
      verifierVersion:input.verifierVersion,
      credentialVersion:input.credentialVersion,
    };
  }

  try {
    await secretStore.delete({reference:row.credential_reference});
  } catch {
    try {
      await recordAgentVerifierSecretQuarantine(db, {
        credentialReference: row.credential_reference,
        verifierId: input.verifierId,
        verifierVersion: input.verifierVersion,
        credentialVersion: input.credentialVersion,
        actorUserId: input.actorUserId,
        reasonCode: "revocation_cleanup_failed",
        nowEpochSeconds: now,
      });
    } catch {
      throw new Error(
        "Verifier credential is revoked, but secret deletion and durable quarantine are unconfirmed; reference: " +
        row.credential_reference,
      );
    }
    throw new Error(
      "Verifier credential is revoked; secret reference was durably quarantined for cleanup: " +
      row.credential_reference,
    );
  }
  return {
    status:"revoked",
    verifierId:input.verifierId,
    verifierVersion:input.verifierVersion,
    credentialVersion:input.credentialVersion,
  };
}
