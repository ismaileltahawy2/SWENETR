import type { D1Database } from "@cloudflare/workers-types";

export interface AgentEnvelopeRootKeyRetirementCount {
  rootKeyId: string;
  workloadEnvelopeCount: number;
  verifierEnvelopeCount: number;
  eligibleForRetirement: boolean;
}

/**
 * Read-only, cross-family retirement inspection.
 * A key is eligible only when both envelope tables report exactly zero rows.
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
    const workload = await db.prepare(
      "SELECT COUNT(*) AS envelope_count FROM agent_workload_secret_envelopes WHERE root_key_id=?",
    ).bind(rootKeyId).first<{ envelope_count: number }>();
    const verifier = await db.prepare(
      "SELECT COUNT(*) AS envelope_count FROM agent_verifier_secret_envelopes WHERE root_key_id=?",
    ).bind(rootKeyId).first<{ envelope_count: number }>();

    const workloadEnvelopeCount = workload?.envelope_count;
    const verifierEnvelopeCount = verifier?.envelope_count;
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
