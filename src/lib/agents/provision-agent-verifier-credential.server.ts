/**
 * Owner-invoked verifier credential provisioning primitive.
 *
 * This module deliberately accepts a secret-store interface rather than
 * persisting secret material in D1 or assuming a platform binding exists.
 * The caller must derive actorUserId from a verified owner session and supply
 * a server-owned secret-store implementation.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { recordAgentVerifierSecretQuarantine } from "./record-agent-verifier-secret-quarantine.server";

export interface AgentVerifierSecretStore {
  /** Must consume/copy or encrypt the caller-owned bytes before resolving. */
  put(input: {
    reference: string; secret: Uint8Array; verifierId: string; verifierVersion: string;
    verifierGrantId: string; attemptId: string; effectId: string; credentialVersion: number;
  }): Promise<void>;
  /** Must be idempotent and remove partial writes even when put rejected. */
  delete(input: { reference: string }): Promise<void>;
}

export interface ProvisionAgentVerifierCredentialInput {
  verifierId: string;
  verifierVersion: string;
  verifierGrantId: string;
  attemptId: string;
  effectId: string;
  issuer: string;
  audience: string;
  actorUserId: string;
  idempotencyKey: string;
  nowEpochSeconds?: number;
  lifetimeSeconds?: number;
}

export interface ProvisionedAgentVerifierCredential {
  verifierId: string;
  verifierVersion: string;
  credentialVersion: number;
  credentialReference: string;
  bearerToken: string;
  notBeforeEpochSeconds: number;
  expiresAtEpochSeconds: number;
  bearerExpiresAtEpochSeconds: number;
  attemptId: string;
  effectId: string;
}

interface ProvisionScopeRow {
  verifier_id: string;
  verifier_version: string;
  source_system: string;
  independence_domain: string;
  verifier_status: string;
  verification_mode: string;
  grant_id: string;
  grant_status: string;
  grant_not_before: number;
  grant_expires_at: number;
  tenant_id: string;
  resource_type: string;
  resource_id: string;
  operation: string;
  effect_type: string;
  attempt_id: string;
  effect_id: string;
  effect_sha256: string;
  payload_sha256: string;
  attempt_status: string;
  effect_status: string;
  workload_id: string;
  agent_id: string;
  agent_domain: string;
  workload_status: string;
  agent_status: string;
  lease_id: string;
  attempt_lease_generation: number;
  lease_generation: number;
  lease_expires_at: number;
  lease_released_at: number | null;
  task_status: string;
  task_current_lease_id: string | null;
}

const MAX_CREDENTIAL_LIFETIME_SECONDS = 7_776_000;
const MAX_BEARER_LIFETIME_SECONDS = 180;
const MIN_BEARER_LIFETIME_SECONDS = 30;
const encoder = new TextEncoder();

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function validText(value: string, max: number): boolean {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

/**
 * Creates a fresh verifier credential for one exact attempt/grant.
 * Existing allocator rows advance through a single guarded UPDATE; first-use
 * inserts are protected against REPLACE and concurrent initialization races.
 * The reservation trigger records each successful allocation before issuance.
 * Any D1 failure after a secret write causes best-effort deletion of that secret.
 */
export async function provisionAgentVerifierCredential(
  db: D1Database,
  secretStore: AgentVerifierSecretStore,
  input: ProvisionAgentVerifierCredentialInput,
): Promise<ProvisionedAgentVerifierCredential> {
  if (
    !validText(input.verifierId, 160) ||
    !validText(input.verifierVersion, 80) ||
    !validText(input.verifierGrantId, 160) ||
    !validText(input.attemptId, 160) ||
    !validText(input.effectId, 160) ||
    !validText(input.issuer, 200) ||
    !validText(input.audience, 200) ||
    !validText(input.actorUserId, 160) ||
    !validText(input.idempotencyKey, 160) ||
    input.idempotencyKey.trim().length < 12
  ) throw new Error("Invalid verifier credential provisioning input.");

  const now = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  const bearerLifetime = input.lifetimeSeconds ?? MAX_BEARER_LIFETIME_SECONDS;
  if (
    !Number.isSafeInteger(now) || now < 0 ||
    !Number.isSafeInteger(bearerLifetime) ||
    bearerLifetime < MIN_BEARER_LIFETIME_SECONDS ||
    bearerLifetime > MAX_BEARER_LIFETIME_SECONDS
  ) throw new Error("Verifier bearer lifetime must be between 30 and 180 seconds.");

  const scope = await db.prepare(
    `SELECT verifier.verifier_id,verifier.verifier_version,verifier.source_system,
        verifier.independence_domain,verifier.status AS verifier_status,
        verifier.verification_mode,grant_record.verifier_grant_id AS grant_id,
        grant_record.status AS grant_status,
        grant_record.not_before_epoch_seconds AS grant_not_before,
        grant_record.expires_at_epoch_seconds AS grant_expires_at,
        grant_record.tenant_id,grant_record.resource_type,grant_record.resource_id,
        grant_record.operation,grant_record.effect_type,
        attempt.attempt_id,effect.effect_id,attempt.effect_sha256,attempt.payload_sha256,
        attempt.status AS attempt_status,effect.status AS effect_status,
        attempt.workload_id,workload.agent_id,agent.domain_key AS agent_domain,
        workload.status AS workload_status,agent.lifecycle_state AS agent_status,
        attempt.lease_id,attempt.lease_generation AS attempt_lease_generation,
        lease.lease_generation,lease.expires_at_epoch_seconds AS lease_expires_at,
        lease.released_at_epoch_seconds AS lease_released_at,
        task.status AS task_status,task.current_lease_id AS task_current_lease_id
     FROM agent_verifier_registry verifier
     JOIN agent_verifier_capability_grants grant_record
       ON grant_record.verifier_id=verifier.verifier_id
       AND grant_record.verifier_version=verifier.verifier_version
       AND grant_record.source_system=verifier.source_system
     JOIN agent_effect_execution_attempts attempt ON attempt.attempt_id=?
     JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
     JOIN agent_tasks task ON task.task_id=effect.task_id
     JOIN agent_workload_identities workload ON workload.workload_id=attempt.workload_id
     JOIN agent_registry agent ON agent.agent_id=workload.agent_id
     JOIN agent_task_leases lease ON lease.lease_id=attempt.lease_id
     WHERE verifier.verifier_id=? AND verifier.verifier_version=?
       AND grant_record.verifier_grant_id=? AND attempt.effect_id=? AND effect.effect_id=?
       AND grant_record.tenant_id=task.tenant_id
       AND grant_record.resource_type=effect.resource_type
       AND grant_record.resource_id=effect.resource_id
       AND grant_record.operation=effect.operation
       AND grant_record.effect_type=effect.effect_type
     LIMIT 1`,
  ).bind(
    input.attemptId,input.verifierId,input.verifierVersion,
    input.verifierGrantId,input.effectId,input.effectId,
  ).first<ProvisionScopeRow>();

  if (
    !scope ||
    scope.verifier_status !== "active" ||
    scope.verification_mode !== "authoritative_read_only" ||
    scope.grant_status !== "active" ||
    !["started","outcome_unknown"].includes(scope.attempt_status) ||
    !["executing","outcome_unknown"].includes(scope.effect_status) ||
    scope.grant_not_before > now ||
    scope.grant_expires_at <= now ||
    scope.independence_domain === scope.agent_domain ||
    (scope.attempt_status === "started" && (
      scope.workload_status !== "active" || scope.agent_status !== "active" ||
      scope.task_status !== "running" || scope.task_current_lease_id !== scope.lease_id ||
      scope.lease_released_at !== null || scope.lease_expires_at <= now ||
      scope.attempt_lease_generation !== scope.lease_generation
    ))
  ) throw new Error("An active independent verifier grant for the exact live attempt is required.");

  const priorIdempotencyKey = await db.prepare(
    "SELECT 1 AS found FROM agent_verifier_credentials WHERE idempotency_key=? LIMIT 1",
  ).bind(input.idempotencyKey).first<{found:number}>();
  if (priorIdempotencyKey) {
    throw new Error("Verifier credential provisioning idempotency key has already been used.");
  }

  // Advance an existing allocator first. A plain insert is used only for
  // first creation so the database can reject REPLACE-based counter resets.
  let allocation = await db.prepare(
    `UPDATE agent_verifier_credential_version_allocators
     SET last_version=last_version+1
     WHERE verifier_id=? AND verifier_version=?
     RETURNING last_version`,
  ).bind(input.verifierId,input.verifierVersion).first<{last_version:number}>();

  if (!allocation) {
    try {
      allocation = await db.prepare(
        `INSERT INTO agent_verifier_credential_version_allocators
           (verifier_id,verifier_version,last_version)
         VALUES (?, ?, COALESCE((
           SELECT MAX(credential_version) FROM agent_verifier_credentials
           WHERE verifier_id=? AND verifier_version=?
         ),0)+1)
         RETURNING last_version`,
      ).bind(
        input.verifierId,input.verifierVersion,
        input.verifierId,input.verifierVersion,
      ).first<{last_version:number}>();
    } catch (insertError) {
      // Another concurrent first issuance may have inserted the allocator.
      allocation = await db.prepare(
        `UPDATE agent_verifier_credential_version_allocators
         SET last_version=last_version+1
         WHERE verifier_id=? AND verifier_version=?
         RETURNING last_version`,
      ).bind(input.verifierId,input.verifierVersion).first<{last_version:number}>();
      if (!allocation) throw insertError;
    }
  }
  const credentialVersion=allocation?.last_version;
  if(!Number.isSafeInteger(credentialVersion)||!credentialVersion||credentialVersion<1) {
    throw new Error("Unable to atomically allocate a verifier credential version.");
  }

  const credentialReference = "swenetr/agent-verifiers/" +
    base64url(crypto.getRandomValues(new Uint8Array(18))) + "/v" + credentialVersion;
  const secret=crypto.getRandomValues(new Uint8Array(32));
  try {
  const credentialExpiresAt=Math.min(now+MAX_CREDENTIAL_LIFETIME_SECONDS,scope.grant_expires_at);
  const bearerExpiresAt=Math.min(now+bearerLifetime,credentialExpiresAt);
  if(credentialExpiresAt<=now||bearerExpiresAt<=now) {
    throw new Error("Verifier grant expires too soon to issue a credential.");
  }

  const claims={
    iss:input.issuer,
    aud:input.audience,
    sub:input.verifierId,
    verifier_version:input.verifierVersion,
    credential_version:credentialVersion,
    grant_id:input.verifierGrantId,
    attempt_id:input.attemptId,
    effect_id:input.effectId,
    effect_sha256:scope.effect_sha256,
    payload_sha256:scope.payload_sha256,
    iat:now,
    nbf:now,
    exp:bearerExpiresAt,
    jti:base64url(crypto.getRandomValues(new Uint8Array(24))),
  };
  const headerPart=base64url(encoder.encode(JSON.stringify({alg:"HS256",typ:"JWT"})));
  const claimsPart=base64url(encoder.encode(JSON.stringify(claims)));
  const signingInput=headerPart+"."+claimsPart;
  const key=await crypto.subtle.importKey(
    "raw",secret,{name:"HMAC",hash:"SHA-256"},false,["sign"],
  );
  const signature=new Uint8Array(await crypto.subtle.sign(
    "HMAC",key,encoder.encode(signingInput),
  ));
  const bearerToken=signingInput+"."+base64url(signature);

  const auditDetails=JSON.stringify({
    verifierId:input.verifierId,
    verifierVersion:input.verifierVersion,
    credentialVersion,
    credentialReference,
    verifierGrantId:input.verifierGrantId,
    attemptId:input.attemptId,
    effectId:input.effectId,
    issuer:input.issuer,
    audience:input.audience,
    expiresAtEpochSeconds:credentialExpiresAt,
    plaintextSecretMaterialPersisted:false,
  });
  const payloadHash=await sha256Hex(auditDetails);
  let secretWriteAttempted=false;
  try {
    secretWriteAttempted=true;
    await secretStore.put({
      reference: credentialReference, secret,
      verifierId: input.verifierId, verifierVersion: input.verifierVersion,
      verifierGrantId: input.verifierGrantId, attemptId: input.attemptId,
      effectId: input.effectId, credentialVersion,
    });
    const results=await db.batch([
      db.prepare(
        `INSERT INTO agent_verifier_credentials
         (verifier_id,verifier_version,credential_version,issuer,audience,
          credential_reference,status,not_before_epoch_seconds,expires_at_epoch_seconds,
          created_at_epoch_seconds,issued_by_user_id,idempotency_key)
         VALUES (?,?,?,?,?,?,'active',?,?,?,?,?)`,
      ).bind(
        input.verifierId,input.verifierVersion,credentialVersion,input.issuer,
        input.audience,credentialReference,now,credentialExpiresAt,now,
        input.actorUserId,input.idempotencyKey,
      ),
      db.prepare(
        `INSERT INTO agent_audit_events
         (event_id,actor_principal_type,actor_principal_id,event_type,entity_type,entity_id,
          details_json,payload_sha256,idempotency_key,created_at_epoch_seconds)
         SELECT ?,'user',?,'agent.verifier_credential_provisioned',
          'agent_verifier_credential',?,?,?,?,? WHERE changes()=1`,
      ).bind(
        crypto.randomUUID(),input.actorUserId,
        input.verifierId+"@"+input.verifierVersion+"/credential/"+credentialVersion,
        auditDetails,payloadHash,input.idempotencyKey+":audit",now,
      ),
    ]);
    if (!Array.isArray(results) || results.length !== 2 ||
        results.some(result => result.success !== true || (result.meta?.changes ?? 0) !== 1)) {
      throw new Error("Verifier credential and audit persistence were not confirmed by D1.");
    }
  } catch(error) {
    if(secretWriteAttempted) {
      try { await secretStore.delete({reference:credentialReference}); }
      catch {
        try {
          await recordAgentVerifierSecretQuarantine(db, {
            credentialReference, verifierId: input.verifierId,
            verifierVersion: input.verifierVersion, credentialVersion,
            actorUserId: input.actorUserId,
            reasonCode: "provision_cleanup_failed", nowEpochSeconds: now,
          });
        } catch {
          throw new Error(
            "Verifier credential provisioning failed; secret cleanup and durable quarantine are both unconfirmed.",
          );
        }
        throw new Error("Verifier credential provisioning failed; the secret locator was withheld and durable quarantine was recorded.");
      }
    }
    throw error;
  }

  return {
    verifierId:input.verifierId,
    verifierVersion:input.verifierVersion,
    credentialVersion,
    credentialReference,
    bearerToken,
    notBeforeEpochSeconds:now,
    expiresAtEpochSeconds:credentialExpiresAt,
    bearerExpiresAtEpochSeconds:bearerExpiresAt,
    attemptId:input.attemptId,
    effectId:input.effectId,
  };
  } finally {
    secret.fill(0);
  }
}
