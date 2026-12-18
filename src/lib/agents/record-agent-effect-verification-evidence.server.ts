/**
 * Authenticated, read-only verifier observation and immutable evidence writer.
 *
 * No provider adapter is registered or enabled by this module. A server route
 * may call it only with a server-owned adapter whose implementation digest
 * matches the verifier registry. The adapter contract exposes read-only lookup
 * only; this service never invokes a mutating provider operation or commits an
 * effect. Effect commit remains a separate evidence-backed operation.
 */
import type { D1Database } from "@cloudflare/workers-types";
import {
  verifyAgentVerifierBearerCredential,
  type AgentVerifierCredentialSecretResolver,
} from "./authenticate-agent-verifier.server";

export interface AgentVerifierReadOnlyAdapter {
  readonly sourceSystem: string;
  readonly implementationSha256: string;
  readOnlyLookup(input: {
    readonly attemptId: string;
    readonly effectId: string;
    readonly effectSha256: string;
    readonly payloadSha256: string;
    readonly resourceType: string;
    readonly resourceId: string;
    readonly operation: string;
    readonly effectType: string;
    readonly payload: unknown;
    readonly externalIdempotencyKey: string;
  }): Promise<{
    readonly observedAtEpochSeconds: number;
    readonly providerReference: string | null;
    readonly observation: unknown;
  }>;
  evaluatePostcondition(input: {
    readonly expected: {
      readonly attemptId: string;
      readonly effectId: string;
      readonly effectSha256: string;
      readonly payloadSha256: string;
      readonly resourceType: string;
      readonly resourceId: string;
      readonly operation: string;
      readonly effectType: string;
      readonly payload: unknown;
    };
    readonly observation: unknown;
  }): {
    readonly verdict: "confirmed_applied" | "confirmed_not_applied" | "inconclusive";
    readonly externalReference: string | null;
    readonly canonicalOutcome: unknown;
  };
}

export type RecordAgentEffectVerificationResult =
  | { readonly status: "recorded"; readonly verificationId: string; readonly verdict: "confirmed_applied" | "confirmed_not_applied" | "inconclusive"; readonly evidenceSha256: string }
  | { readonly status: "unauthorized" | "adapter_mismatch" | "effect_not_found" | "integrity_error" | "invalid_observation" | "conflict" };

interface EffectForVerification {
  effect_id: string;
  task_id: string;
  effect_type: string;
  resource_type: string;
  resource_id: string;
  operation: string;
  payload_json: string;
  payload_sha256: string;
  effect_sha256: string;
  status: string;
  attempt_id: string;
  attempt_status: string;
  started_at_epoch_seconds: number;
  attempt_effect_sha256: string;
  attempt_payload_sha256: string;
}

async function sha256Hex(value: string): Promise<string> {
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}

function isBoundedJson(value: unknown, maxBytes=32768): boolean {
  try {
      const encoded=JSON.stringify(value);
      return typeof encoded==="string" && new TextEncoder().encode(encoded).byteLength<=maxBytes;
  } catch {
    return false;
  }
}

export async function recordAgentEffectVerificationEvidence(
  db: D1Database,
  authorizationHeader: string | null,
  secrets: AgentVerifierCredentialSecretResolver,
  adapter: AgentVerifierReadOnlyAdapter,
  expectedIssuer: string,
  expectedAudience: string,
): Promise<RecordAgentEffectVerificationResult> {
  try {
    const principal=await verifyAgentVerifierBearerCredential(
      db,authorizationHeader,secrets,expectedIssuer,expectedAudience,
    );
    if(!principal) return {status:"unauthorized"};
    if(
      adapter.sourceSystem!==principal.sourceSystem ||
      adapter.implementationSha256!==principal.implementationSha256 ||
      !/^[0-9a-f]{64}$/.test(adapter.implementationSha256)
    ) return {status:"adapter_mismatch"};

    const row=await db.prepare(
      `SELECT effect.effect_id,effect.task_id,effect.effect_type,effect.resource_type,
          effect.resource_id,effect.operation,effect.payload_json,effect.payload_sha256,
          effect.effect_sha256,effect.status,attempt.attempt_id,attempt.status AS attempt_status,
          attempt.started_at_epoch_seconds,attempt.effect_sha256 AS attempt_effect_sha256,
          attempt.payload_sha256 AS attempt_payload_sha256
       FROM agent_effect_execution_attempts attempt
       JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
       WHERE attempt.attempt_id=? AND effect.effect_id=? LIMIT 1`,
    ).bind(principal.attemptId,principal.effectId).first<EffectForVerification>();
    if(!row) return {status:"effect_not_found"};
    if(
      row.attempt_status!=="started" && row.attempt_status!=="outcome_unknown" ||
      row.status!=="executing" && row.status!=="outcome_unknown" ||
      row.attempt_effect_sha256!==principal.effectSha256 ||
      row.attempt_payload_sha256!==principal.payloadSha256 ||
      row.effect_sha256!==principal.effectSha256 ||
      row.payload_sha256!==principal.payloadSha256
    ) return {status:"conflict"};

    let payload: unknown;
    try { payload=JSON.parse(row.payload_json); }
    catch { return {status:"integrity_error"}; }
    if(await sha256Hex(row.payload_json)!==row.payload_sha256) {
      return {status:"integrity_error"};
    }

    let observation: Awaited<ReturnType<AgentVerifierReadOnlyAdapter["readOnlyLookup"]>>;
    try {
      observation=await adapter.readOnlyLookup({
        attemptId:row.attempt_id,
        effectId:row.effect_id,
        effectSha256:row.effect_sha256,
        payloadSha256:row.payload_sha256,
        resourceType:row.resource_type,
        resourceId:row.resource_id,
        operation:row.operation,
        effectType:row.effect_type,
        payload,
        externalIdempotencyKey:row.attempt_id,
      });
    } catch {
      return {status:"invalid_observation"};
    }

    const now=Math.floor(Date.now()/1000);
    if(
      !observation ||
      !Number.isSafeInteger(observation.observedAtEpochSeconds) ||
      observation.observedAtEpochSeconds<row.started_at_epoch_seconds ||
      observation.observedAtEpochSeconds>now ||
      !isBoundedJson(observation.observation) ||
      (observation.providerReference!==null &&
        (typeof observation.providerReference!=="string" ||
         !observation.providerReference.trim() ||
         observation.providerReference.length>512))
    ) return {status:"invalid_observation"};

    let evaluated: ReturnType<AgentVerifierReadOnlyAdapter["evaluatePostcondition"]>;
    try {
      evaluated=adapter.evaluatePostcondition({
        expected:{
          attemptId:row.attempt_id,effectId:row.effect_id,
          effectSha256:row.effect_sha256,payloadSha256:row.payload_sha256,
          resourceType:row.resource_type,resourceId:row.resource_id,
          operation:row.operation,effectType:row.effect_type,payload,
        },
        observation:observation.observation,
      });
    } catch {
      return {status:"invalid_observation"};
    }

    if(
      !evaluated ||
      !["confirmed_applied","confirmed_not_applied","inconclusive"].includes(evaluated.verdict) ||
      !isBoundedJson(evaluated.canonicalOutcome) ||
      (evaluated.verdict==="confirmed_applied" &&
        (!evaluated.externalReference || !evaluated.externalReference.trim() ||
         evaluated.externalReference.length>512 ||
         evaluated.externalReference!==observation.providerReference)) ||
      (evaluated.verdict!=="confirmed_applied" && evaluated.externalReference!==null)
    ) return {status:"invalid_observation"};

    const canonicalEvidence=JSON.stringify({
      verifierId:principal.verifierId,
      verifierVersion:principal.verifierVersion,
      verifierGrantId:principal.verifierGrantId,
      sourceSystem:principal.sourceSystem,
      implementationSha256:principal.implementationSha256,
      attemptId:row.attempt_id,
      effectId:row.effect_id,
      effectSha256:row.effect_sha256,
      payloadSha256:row.payload_sha256,
      observedAtEpochSeconds:observation.observedAtEpochSeconds,
      providerReference:observation.providerReference,
      verdict:evaluated.verdict,
      externalReference:evaluated.externalReference,
      canonicalOutcome:evaluated.canonicalOutcome,
    });
    const evidenceSha256=await sha256Hex(canonicalEvidence);
    const verificationId="verification:"+crypto.randomUUID();
    const idempotencyKey="verification:"+row.attempt_id+":"+evidenceSha256;
    const existing=await db.prepare(
      "SELECT verification_id,evidence_sha256,verdict FROM agent_effect_verification_evidence WHERE idempotency_key=? LIMIT 1",
    ).bind(idempotencyKey).first<{verification_id:string;evidence_sha256:string;verdict:"confirmed_applied"|"confirmed_not_applied"|"inconclusive"}>();
    if(existing) {
      if(existing.evidence_sha256!==evidenceSha256||existing.verdict!==evaluated.verdict) {
        return {status:"conflict"};
      }
      return {
        status:"recorded",
        verificationId:existing.verification_id,
        verdict:existing.verdict,
        evidenceSha256:existing.evidence_sha256,
      };
    }
    try {
      const result=await db.prepare(
        `INSERT INTO agent_effect_verification_evidence
         (verification_id,attempt_id,effect_id,effect_sha256,payload_sha256,verdict,
          verifier_id,verifier_version,source_system,external_reference,
          observed_at_epoch_seconds,evidence_sha256,created_at_epoch_seconds,
          idempotency_key,verifier_grant_id)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(
        verificationId,row.attempt_id,row.effect_id,row.effect_sha256,row.payload_sha256,
        evaluated.verdict,principal.verifierId,principal.verifierVersion,
        principal.sourceSystem,evaluated.externalReference,
        observation.observedAtEpochSeconds,evidenceSha256,now,idempotencyKey,
        principal.verifierGrantId,
      ).run();
      if(result.success!==true || (result.meta?.changes??0)!==1) return {status:"conflict"};
    } catch {
      return {status:"conflict"};
    }

    return {
      status:"recorded",
      verificationId,
      verdict:evaluated.verdict,
      evidenceSha256,
    };
  } catch {
    return {status:"conflict"};
  }
}
