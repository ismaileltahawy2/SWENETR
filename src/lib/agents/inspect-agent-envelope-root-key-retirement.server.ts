import type { D1Database } from "@cloudflare/workers-types";

export interface AgentEnvelopeRootKeyRetirementCount {
  rootKeyId: string;
  workloadEnvelopeCount: number;
  verifierEnvelopeCount: number;
  eligibleForRetirement: boolean;
}

/**
 * Read-only, cross-family reference-count inspection.
 * eligibleForRetirement means only that both envelope tables currently report
 * exactly zero rows. It is a necessary database condition, NOT authorization
 * to destroy a key: callers must first prove all old Worker writers are drained
 * and every live writer uses a non-retiring active key, then re-check counts.
 * Query failures propagate; callers must treat them as a blocked retirement.
 */
export async function inspectAgentEnvelopeRootKeyRetirement(
  db: D1Database,
  retiringRootKeyIds: readonly string[],
): Promise<AgentEnvelopeRootKeyRetirementCount[]> {
  if (!Array.isArray(retiringRootKeyIds) || retiringRootKeyIds.length === 0 ||
      retiringRootKeyIds.length > 20 ||
      retiringRootKeyIds.some((id) => typeof id !== "string" || !/^[A-Za-z0-9._-]{1,120}$/.test(id)) ||
      new Set(retiringRootKeyIds).size !== retiringRootKeyIds.length) {
    throw new Error("Retiring root-key IDs must be a non-empty, unique list of valid identifiers.");
  }

  const results: AgentEnvelopeRootKeyRetirementCount[] = [];
  for (const rootKeyId of retiringRootKeyIds) {
    const counts = await db.prepare(
      "SELECT (SELECT COUNT(*) FROM agent_workload_secret_envelopes WHERE root_key_id=?) AS workload_envelope_count, " +
      "(SELECT COUNT(*) FROM agent_verifier_secret_envelopes WHERE root_key_id=?) AS verifier_envelope_count",
    ).bind(rootKeyId, rootKeyId).first<{
      workload_envelope_count: number;
      verifier_envelope_count: number;
    }>();

    const workloadEnvelopeCount = counts?.workload_envelope_count;
    const verifierEnvelopeCount = counts?.verifier_envelope_count;
    if (!Number.isSafeInteger(workloadEnvelopeCount) || workloadEnvelopeCount! < 0 ||
        !Number.isSafeInteger(verifierEnvelopeCount) || verifierEnvelopeCount! < 0) {
      throw new Error("Root-key retirement inspection returned an invalid envelope count.");
    }
    results.push({
      rootKeyId,
      workloadEnvelopeCount: workloadEnvelopeCount!,
      verifierEnvelopeCount: verifierEnvelopeCount!,
      eligibleForRetirement: workloadEnvelopeCount === 0 && verifierEnvelopeCount === 0,
    });
  }
  return results;
}
