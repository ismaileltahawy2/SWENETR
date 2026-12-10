/**
 * Owner-invoked workload credential provisioning primitive.
 *
 * The caller must already have authenticated the owner and must provide a
 * platform-backed secret store. This module never logs or persists secret
 * material. The bearer token is returned once and must be delivered securely.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { recordAgentWorkloadSecretQuarantine } from "./record-agent-workload-secret-quarantine.server";

export interface AgentWorkloadSecretStore {
  put(input: { reference: string; secret: Uint8Array; workloadId: string; agentId: string; credentialVersion: number }): Promise<void>;
  /** Delete must be idempotent, including when put failed after a partial write. */
  delete(input: { reference: string }): Promise<void>;
}

export interface ProvisionAgentWorkloadCredentialInput {
  agentId: string;
  issuer: string;
  audience: string;
  actorUserId: string;
  idempotencyKey: string;
  nowEpochSeconds?: number;
  lifetimeSeconds?: number;
}

export interface ProvisionedAgentWorkloadCredential {
  workloadId: string;
  credentialVersion: number;
  credentialReference: string;
  bearerToken: string;
  notBeforeEpochSeconds: number;
  expiresAtEpochSeconds: number;
}

const MAX_LIFETIME_SECONDS = 300;
const MIN_LIFETIME_SECONDS = 30;
const encoder = new TextEncoder();

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function nonEmpty(value: string, max: number): boolean {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

/**
 * Creates a new immutable workload identity and a per-identity random secret.
 * The secret store write happens before the D1 batch; if the batch fails, the
 * newly created secret is deleted. Existing identities are never modified.
 */
export async function provisionAgentWorkloadCredential(
  db: D1Database,
  secretStore: AgentWorkloadSecretStore,
  input: ProvisionAgentWorkloadCredentialInput,
): Promise<ProvisionedAgentWorkloadCredential> {
  if (
    !nonEmpty(input.agentId, 160) ||
    !nonEmpty(input.issuer, 200) ||
    !nonEmpty(input.audience, 200) ||
    !nonEmpty(input.actorUserId, 160) ||
    !nonEmpty(input.idempotencyKey, 160)
  ) throw new Error("Invalid workload credential provisioning input.");

  const now = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  const lifetime = input.lifetimeSeconds ?? MAX_LIFETIME_SECONDS;
  if (!Number.isSafeInteger(now) || now < 0 ||
      !Number.isSafeInteger(lifetime) ||
      lifetime < MIN_LIFETIME_SECONDS || lifetime > MAX_LIFETIME_SECONDS) {
    throw new Error("Workload credential lifetime must be between 30 and 300 seconds.");
  }

  const agent = await db.prepare(
    "SELECT agent_id FROM agent_registry WHERE agent_id=? AND lifecycle_state='active' LIMIT 1",
  ).bind(input.agentId).first<{ agent_id: string }>();
  if (!agent) throw new Error("An active registered agent is required.");

  const priorUse = await db.prepare(
    "SELECT event_id FROM agent_audit_events WHERE idempotency_key=? LIMIT 1",
  ).bind(input.idempotencyKey).first<{event_id:string}>();
  if (priorUse) {
    throw new Error("Workload credential provisioning idempotency key has already been used; the one-time bearer token cannot be reissued.");
  }

  // Update an existing counter first. This avoids INSERT ... ON CONFLICT, whose
  // BEFORE INSERT trigger path is indistinguishable from INSERT OR REPLACE in SQLite.
  let allocation = await db.prepare(
    `UPDATE agent_workload_credential_version_counters
     SET next_version=next_version+1,
         updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,?)
     WHERE agent_id=? AND EXISTS (
       SELECT 1 FROM agent_registry
       WHERE agent_id=? AND lifecycle_state='active'
     )
     RETURNING next_version-1 AS credential_version`,
  ).bind(now,input.agentId,input.agentId).first<{credential_version:number}>();

  if (!allocation) {
    try {
      allocation = await db.prepare(
        `INSERT INTO agent_workload_credential_version_counters
           (agent_id,next_version,updated_at_epoch_seconds)
         SELECT ?,2,? WHERE EXISTS (
           SELECT 1 FROM agent_registry
           WHERE agent_id=? AND lifecycle_state='active'
         )
         RETURNING 1 AS credential_version`,
      ).bind(input.agentId,now,input.agentId).first<{credential_version:number}>();
    } catch (insertError) {
      // A concurrent first provision may have inserted the counter after UPDATE
      // returned no row. Retry as an UPDATE; otherwise preserve the original error.
      allocation = await db.prepare(
        `UPDATE agent_workload_credential_version_counters
         SET next_version=next_version+1,
             updated_at_epoch_seconds=MAX(updated_at_epoch_seconds,?)
         WHERE agent_id=? AND EXISTS (
           SELECT 1 FROM agent_registry
           WHERE agent_id=? AND lifecycle_state='active'
         )
         RETURNING next_version-1 AS credential_version`,
      ).bind(now,input.agentId,input.agentId).first<{credential_version:number}>();
      if (!allocation) throw insertError;
    }
  }
  const credentialVersion=Number(allocation?.credential_version);
  if (!Number.isSafeInteger(credentialVersion) || credentialVersion < 1) {
    throw new Error("Unable to reserve a unique workload credential version.");
  }

  const workloadId = "workload:" + crypto.randomUUID();
  const credentialReference = "swenetr/agent-workloads/" +
    base64url(crypto.getRandomValues(new Uint8Array(18))) +
    "/v" + credentialVersion;
  const secret = crypto.getRandomValues(new Uint8Array(32));
  try {
    const notBeforeEpochSeconds = now;
    const expiresAtEpochSeconds = now + lifetime;
    const claims = {
      iss: input.issuer,
      aud: input.audience,
      sub: workloadId,
      agent_id: input.agentId,
      credential_version: credentialVersion,
      iat: now,
      nbf: now,
      exp: expiresAtEpochSeconds,
      jti: base64url(crypto.getRandomValues(new Uint8Array(24))),
    };
    const headerPart = base64url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
    const claimsPart = base64url(encoder.encode(JSON.stringify(claims)));
    const signingInput = headerPart + "." + claimsPart;
    const key = await crypto.subtle.importKey(
      "raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const signature = new Uint8Array(await crypto.subtle.sign(
      "HMAC", key, encoder.encode(signingInput),
    ));
    const bearerToken = signingInput + "." + base64url(signature);
    const auditDetails = JSON.stringify({
      workloadId,
      agentId: input.agentId,
      credentialVersion,
      issuer: input.issuer,
      audience: input.audience,
      expiresAtEpochSeconds,
      credentialReference,
      secretMaterialPersisted: false,
    });
    const payloadHash = await sha256Hex(auditDetails);
    let secretWriteAttempted = false;

    try {
      secretWriteAttempted = true;
      await secretStore.put({ reference: credentialReference, secret, workloadId, agentId: input.agentId, credentialVersion });
      const results = await db.batch([
        db.prepare(
          "INSERT INTO agent_workload_identities (workload_id,agent_id,issuer,audience,credential_reference,credential_version,status,not_before_epoch_seconds,expires_at_epoch_seconds) SELECT ?,?,?,?, ?,?,'active',?,? WHERE EXISTS (SELECT 1 FROM agent_registry WHERE agent_id=? AND lifecycle_state='active')",
        ).bind(
          workloadId, input.agentId, input.issuer, input.audience,
          credentialReference, credentialVersion, notBeforeEpochSeconds,
          expiresAtEpochSeconds, input.agentId,
        ),
        db.prepare(
          "INSERT INTO agent_audit_events (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,details_json,payload_sha256,idempotency_key,created_at_epoch_seconds) SELECT ?,'user',?,'agent.workload_credential_provisioned','agent_workload_identity',?,?,?,?,? WHERE changes()=1",
        ).bind(
          crypto.randomUUID(), input.actorUserId, workloadId, auditDetails,
          payloadHash, input.idempotencyKey, now,
        ),
      ]);
      if (!Array.isArray(results) || results.length !== 2 ||
          results.some(result => result.success !== true || (result.meta?.changes ?? 0) !== 1)) {
        throw new Error("Workload credential and audit persistence were not confirmed by D1.");
      }
    } catch (error) {
      if (secretWriteAttempted) {
        try {
          await secretStore.delete({ reference: credentialReference });
        } catch {
          try {
            await recordAgentWorkloadSecretQuarantine(db, {
              credentialReference,
              workloadId,
              agentId: input.agentId,
              credentialVersion,
              actorUserId: input.actorUserId,
              reasonCode: "provision_cleanup_failed",
              nowEpochSeconds: now,
            });
          } catch {
            throw new Error("Credential provisioning failed; secret cleanup and durable quarantine are both unconfirmed; reference: " + credentialReference);
          }
          throw new Error("Credential provisioning failed; secret cleanup is unconfirmed; quarantine the secret reference has been durably recorded: " + credentialReference);
        }
      }
      throw error;
    }

    return {
      workloadId,
      credentialVersion,
      credentialReference,
      bearerToken,
      notBeforeEpochSeconds,
      expiresAtEpochSeconds,
    };
  } finally {
    // The HMAC CryptoKey and persisted envelope are the only retained forms.
    secret.fill(0);
  }
}
