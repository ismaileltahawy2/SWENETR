import type { D1Database } from "@cloudflare/workers-types";

export type AgentVerifierSecretQuarantineReason =
  | "provision_cleanup_failed"
  | "revocation_cleanup_failed";

/** Persist only a non-secret reference and retry metadata for failed secret deletion. */
export async function recordAgentVerifierSecretQuarantine(
  db: D1Database,
  input: {
    credentialReference: string;
    verifierId: string;
    verifierVersion: string;
    credentialVersion: number;
    reasonCode: AgentVerifierSecretQuarantineReason;
    nowEpochSeconds?: number;
  },
): Promise<void> {
  if (
    !input.credentialReference || input.credentialReference.length > 300 ||
    !input.verifierId || input.verifierId.length > 160 ||
    !input.verifierVersion || input.verifierVersion.length > 80 ||
    !Number.isSafeInteger(input.credentialVersion) || input.credentialVersion < 1
  ) throw new Error("Invalid verifier secret quarantine identity.");
  const now = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(now) || now < 0) throw new Error("Invalid verifier quarantine timestamp.");
  const result = await db.prepare(
    `INSERT INTO agent_verifier_secret_quarantine
     (credential_reference,verifier_id,verifier_version,credential_version,reason_code,
      status,cleanup_attempts,first_failure_epoch_seconds,last_failure_epoch_seconds,last_error_code)
     VALUES (?,?,?,?,?,'pending',1,?,?, 'secret_store_delete_failed')
     ON CONFLICT(credential_reference) DO UPDATE SET
       cleanup_attempts=agent_verifier_secret_quarantine.cleanup_attempts+1,
       last_failure_epoch_seconds=MAX(agent_verifier_secret_quarantine.last_failure_epoch_seconds,excluded.last_failure_epoch_seconds),
       last_error_code='secret_store_delete_failed'
     WHERE agent_verifier_secret_quarantine.status='pending'
       AND agent_verifier_secret_quarantine.verifier_id=excluded.verifier_id
       AND agent_verifier_secret_quarantine.verifier_version=excluded.verifier_version
       AND agent_verifier_secret_quarantine.credential_version=excluded.credential_version`,
  ).bind(
    input.credentialReference,input.verifierId,input.verifierVersion,input.credentialVersion,
    input.reasonCode,now,now,
  ).run();
  if ((result.meta?.changes ?? 0) !== 1) {
    throw new Error("Verifier secret quarantine could not be durably recorded.");
  }
}
