/**
 * Server-side orchestration for read-only verification followed by evidence-backed commit.
 *
 * The adapter and secret resolver are injected by trusted server configuration,
 * never by request data. Authentication is repeated immediately before commit
 * so credential/grant revocation between readback and finalization is honored.
 * This function never invokes a mutating provider operation or retries an effect.
 */
import type { D1Database } from "@cloudflare/workers-types";
import {
  verifyAgentVerifierBearerCredential,
  type AgentVerifierCredentialSecretResolver,
} from "./authenticate-agent-verifier.server";
import {
  recordAgentEffectVerificationEvidence,
  type AgentVerifierReadOnlyAdapter,
} from "./record-agent-effect-verification-evidence.server";
import {
  commitVerifiedAgentEffect,
  type CommitVerifiedAgentEffectResult,
} from "./commit-verified-agent-effect.server";

export type ReconcileAgentEffectResult =
  | { readonly status: "committed" | "already_committed"; readonly verificationId: string; readonly evidenceSha256: string; readonly finalization: CommitVerifiedAgentEffectResult }
  | { readonly status: "evidence_recorded"; readonly verificationId: string; readonly verdict: "confirmed_not_applied" | "inconclusive"; readonly evidenceSha256: string }
  | { readonly status: "unauthorized" | "adapter_mismatch" | "effect_not_found" | "integrity_error" | "invalid_observation" | "conflict" };

export async function reconcileAgentEffect(
  db: D1Database,
  authorizationHeader: string | null,
  secrets: AgentVerifierCredentialSecretResolver,
  adapter: AgentVerifierReadOnlyAdapter,
  expectedIssuer: string,
  expectedAudience: string,
): Promise<ReconcileAgentEffectResult> {
  const initialPrincipal = await verifyAgentVerifierBearerCredential(
    db, authorizationHeader, secrets, expectedIssuer, expectedAudience,
  );
  if (!initialPrincipal) return { status: "unauthorized" };

  const evidence = await recordAgentEffectVerificationEvidence(
    db, authorizationHeader, secrets, adapter, expectedIssuer, expectedAudience,
  );
  if (evidence.status !== "recorded") return evidence;

  if (evidence.verdict !== "confirmed_applied") {
    return {
      status: "evidence_recorded",
      verificationId: evidence.verificationId,
      verdict: evidence.verdict,
      evidenceSha256: evidence.evidenceSha256,
    };
  }

  // Re-authenticate after the provider readback: a credential or grant may
  // have been revoked while the read-only observation was in flight.
  const currentPrincipal = await verifyAgentVerifierBearerCredential(
    db, authorizationHeader, secrets, expectedIssuer, expectedAudience,
  );
  if (!currentPrincipal) return { status: "unauthorized" };
  if (
    currentPrincipal.identity !== initialPrincipal.identity ||
    currentPrincipal.verifierGrantId !== initialPrincipal.verifierGrantId ||
    currentPrincipal.attemptId !== initialPrincipal.attemptId ||
    currentPrincipal.effectId !== initialPrincipal.effectId ||
    currentPrincipal.effectSha256 !== initialPrincipal.effectSha256 ||
    currentPrincipal.payloadSha256 !== initialPrincipal.payloadSha256 ||
    currentPrincipal.implementationSha256 !== initialPrincipal.implementationSha256
  ) return { status: "conflict" };

  const finalization = await commitVerifiedAgentEffect(db, currentPrincipal, {
    verificationId: evidence.verificationId,
    idempotencyKey: "agent-effect-finalize:" + evidence.verificationId,
  });
  if (finalization.status !== "committed" && finalization.status !== "already_committed") {
    return finalization.status === "unauthorized"
      ? { status: "unauthorized" }
      : { status: "conflict" };
  }
  return {
    status: finalization.status,
    verificationId: evidence.verificationId,
    evidenceSha256: evidence.evidenceSha256,
    finalization,
  };
}
