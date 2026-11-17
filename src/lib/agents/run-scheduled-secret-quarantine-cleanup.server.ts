import type { D1Database } from "@cloudflare/workers-types";
import {
  retryAgentVerifierSecretQuarantineCleanup,
  type AgentVerifierQuarantineSecretDeleter,
} from "./retry-agent-verifier-secret-quarantine-cleanup.server";
import {
  retryAgentWorkloadSecretQuarantineCleanup,
  type AgentWorkloadQuarantineSecretDeleter,
} from "./retry-agent-workload-secret-quarantine-cleanup.server";

export interface ScheduledSecretQuarantineCleanupSummary {
  examined: number;
  recovered: number;
  alreadyRecovered: number;
  inProgress: number;
  notFound: number;
  failed: number;
  /** Opaque references requiring operator reconciliation after a scheduled failure. */
  failedReferences: string[];
}

interface PendingSecretQuarantineCandidate {
  secret_kind: "workload" | "verifier";
  credential_reference: string;
}

async function scheduledIdempotencyKey(
  secretKind: "workload" | "verifier",
  credentialReference: string,
): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(credentialReference),
  );
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return `scheduled-quarantine-cleanup:${secretKind}:${hash.slice(0, 48)}`;
}

/**
 * Bounded, cross-family cleanup pass. It only reads pending references from D1;
 * lease claims inside the retry services serialize overlapping scheduled runs.
 * The secret-store delete operation must be idempotent because a crashed worker
 * can be retried after its lease expires.
 */
export async function runScheduledSecretQuarantineCleanup(
  db: D1Database,
  stores: {
    workload: AgentWorkloadQuarantineSecretDeleter;
    verifier: AgentVerifierQuarantineSecretDeleter;
  },
  input: {
    actorPrincipalId: string;
    maxRecoveries?: number;
    nowEpochSeconds?: number;
  },
): Promise<ScheduledSecretQuarantineCleanupSummary> {
  if (!input.actorPrincipalId || !input.actorPrincipalId.trim() || input.actorPrincipalId.length > 160) {
    throw new TypeError("A trusted scheduled cleanup actor is required.");
  }
  const maxRecoveries = input.maxRecoveries ?? 25;
  if (!Number.isSafeInteger(maxRecoveries) || maxRecoveries < 1 || maxRecoveries > 25) {
    throw new TypeError("maxRecoveries must be between 1 and 25.");
  }
  const now = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new TypeError("Invalid scheduled cleanup timestamp.");
  }

  // Remove abandoned lease rows, including leases left behind by a worker
  // that completed its D1 recovery transaction but crashed before finally-release.
  const pruned = await db.prepare(
    "DELETE FROM agent_secret_quarantine_cleanup_leases WHERE lease_expires_at_epoch_seconds<=?",
  ).bind(now).run();
  if (pruned.success !== true || !Number.isSafeInteger(pruned.meta?.changes) || pruned.meta.changes! < 0) {
    throw new Error("Expired cleanup lease pruning was not confirmed by D1.");
  }

  const candidates = await db.prepare(
    `SELECT secret_kind,credential_reference FROM (
       SELECT 'workload' AS secret_kind,quarantine.credential_reference,
         quarantine.last_failure_epoch_seconds
       FROM agent_workload_secret_quarantine quarantine
       WHERE quarantine.status='pending'
         AND NOT EXISTS (
           SELECT 1 FROM agent_secret_quarantine_cleanup_leases lease
           WHERE lease.secret_kind='workload'
             AND lease.credential_reference=quarantine.credential_reference
             AND lease.lease_expires_at_epoch_seconds>?
         )
       UNION ALL
       SELECT 'verifier' AS secret_kind,quarantine.credential_reference,
         quarantine.last_failure_epoch_seconds
       FROM agent_verifier_secret_quarantine quarantine
       WHERE quarantine.status='pending'
         AND NOT EXISTS (
           SELECT 1 FROM agent_secret_quarantine_cleanup_leases lease
           WHERE lease.secret_kind='verifier'
             AND lease.credential_reference=quarantine.credential_reference
             AND lease.lease_expires_at_epoch_seconds>?
         )
     )
     ORDER BY last_failure_epoch_seconds,secret_kind,credential_reference
     LIMIT ?`,
  ).bind(now,now,maxRecoveries).all<PendingSecretQuarantineCandidate>();
  if (candidates.success !== true || !Array.isArray(candidates.results)) {
    throw new Error("Scheduled cleanup candidate selection was not confirmed by D1.");
  }

  const summary: ScheduledSecretQuarantineCleanupSummary = {
    examined: (candidates.results ?? []).length,
    recovered: 0,
    alreadyRecovered: 0,
    inProgress: 0,
    notFound: 0,
    failed: 0,
    failedReferences: [],
  };

  for (const candidate of candidates.results ?? []) {
    try {
      // Re-read wall-clock time for each sequential secret-store operation.
      // A long batch must not create leases whose expiry is already in the past.
      const attemptNow = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
      if (!Number.isSafeInteger(attemptNow) || attemptNow < 0) {
        throw new TypeError("Invalid scheduled cleanup attempt timestamp.");
      }
      const idempotencyKey = await scheduledIdempotencyKey(
        candidate.secret_kind,
        candidate.credential_reference,
      );
      const result = candidate.secret_kind === "workload"
        ? await retryAgentWorkloadSecretQuarantineCleanup(db, stores.workload, {
            credentialReference: candidate.credential_reference,
            actorUserId: input.actorPrincipalId,
            actorPrincipalType: "service",
            idempotencyKey,
            nowEpochSeconds: attemptNow,
          })
        : await retryAgentVerifierSecretQuarantineCleanup(db, stores.verifier, {
            credentialReference: candidate.credential_reference,
            actorUserId: input.actorPrincipalId,
            actorPrincipalType: "service",
            idempotencyKey,
            nowEpochSeconds: attemptNow,
          });

      if (result.status === "recovered") summary.recovered += 1;
      else if (result.status === "already_recovered") summary.alreadyRecovered += 1;
      else if (result.status === "in_progress") summary.inProgress += 1;
      else summary.notFound += 1;
    } catch {
      summary.failed += 1;
      summary.failedReferences.push(`${candidate.secret_kind}:${candidate.credential_reference}`);
    }
  }
  return summary;
}
