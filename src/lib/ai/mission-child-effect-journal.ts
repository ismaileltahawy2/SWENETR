import type { D1Database } from "@cloudflare/workers-types";
import { snapshotPlainData } from "./plain-data-snapshot";
import { isValidAiTaskTimestamp } from "./task-timestamp";

type Database = Pick<D1Database, "prepare">;

export type MissionChildEffectIdentity = {
  taskId: string;
  agentId: string;
  attempt: number;
  effectName: string;
};

export type MissionChildEffectContract = {
  readonly idempotencyKey: string;
  readonly taskId: string;
  readonly agentId: string;
  readonly attempt: number;
  readonly effectName: string;
  readonly retryMode: "provider_keyed" | "transactional" | "manual_no_retry";
};

/** Stable key for the same logical effect across process restarts. */
export function createMissionChildEffectContract(
  input: MissionChildEffectIdentity,
  retryMode: MissionChildEffectContract["retryMode"],
): MissionChildEffectContract | null {
  if (!input || typeof input !== "object" ||
      typeof input.taskId !== "string" || !input.taskId.trim() || input.taskId.length > 128 ||
      typeof input.agentId !== "string" || !input.agentId.trim() || input.agentId.length > 128 ||
      typeof input.effectName !== "string" || !input.effectName.trim() || input.effectName.length > 128 ||
      !Number.isSafeInteger(input.attempt) || input.attempt < 1 ||
      !["provider_keyed","transactional","manual_no_retry"].includes(retryMode)) {
    return null;
  }
  const idempotencyKey = [
    "swenetr-effect-v1",
    encodeURIComponent(input.taskId),
    encodeURIComponent(input.agentId),
    String(input.attempt),
    encodeURIComponent(input.effectName),
  ].join(":");
  return Object.freeze({
    idempotencyKey,
    taskId: input.taskId,
    agentId: input.agentId,
    attempt: input.attempt,
    effectName: input.effectName,
    retryMode,
  });
}

export type MissionChildEffectIntentResult =
  | { accepted: true; executable: false; effectId: string; idempotencyKey: string }
  | { accepted: false; executable: false; reason: "invalid_input" | "execution_not_running" | "effect_already_prepared" | "idempotency_payload_mismatch" | "persistence_failed" };

/**
 * Persist the exact effect identity and payload digest before contacting an
 * external system. The payload itself is intentionally not stored here.
 */
export async function prepareMissionChildEffect(
  db: Database,
  input: {
    effectId: string;
    executionId: string;
    taskId: string;
    agentId: string;
    attempt: number;
    contract: MissionChildEffectContract;
    target: string;
    operation: string;
    payload: unknown;
    preparedAt: string;
  },
): Promise<MissionChildEffectIntentResult> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const v = safe as typeof input;
  const textOk = (value: unknown, max: number) =>
    typeof value === "string" && value.trim().length > 0 && value.length <= max;
  if (!textOk(v.effectId,200) || !textOk(v.executionId,200) ||
      !textOk(v.taskId,128) || !textOk(v.agentId,128) ||
      !Number.isSafeInteger(v.attempt) || v.attempt < 1 ||
      !textOk(v.target,200) || !textOk(v.operation,128) ||
      !isValidAiTaskTimestamp(v.preparedAt) ||
      !v.contract || v.contract.taskId !== v.taskId ||
      v.contract.agentId !== v.agentId || v.contract.attempt !== v.attempt ||
      !textOk(v.contract.effectName,128) ||
      !["provider_keyed","transactional","manual_no_retry"].includes(v.contract.retryMode) ||
      !textOk(v.contract.idempotencyKey,512)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const payloadSha256 = await hashMissionChildEffectPayload(v.payload);
  if (!payloadSha256) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const expectedContract = createMissionChildEffectContract({
    taskId: v.taskId,
    agentId: v.agentId,
    attempt: v.attempt,
    effectName: v.contract.effectName,
  }, v.contract.retryMode);
  if (!expectedContract || expectedContract.idempotencyKey !== v.contract.idempotencyKey) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  try {
    const result = await db.prepare(
      `INSERT INTO ai_mission_child_effect_intents
        (effect_id,execution_id,task_id,agent_id,attempt,idempotency_key,
         idempotency_mode,target,operation,effect_name,payload_sha256,prepared_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(
      v.effectId,v.executionId,v.taskId,v.agentId,v.attempt,
      v.contract.idempotencyKey,v.contract.retryMode,v.target,v.operation,
      v.contract.effectName,payloadSha256,v.preparedAt,
    ).run();
    if (result.meta.changes !== 1) {
      return { accepted: false, executable: false, reason: "persistence_failed" };
    }
    return {
      accepted: true, executable: false,
      effectId: v.effectId, idempotencyKey: v.contract.idempotencyKey,
    };
  } catch {
    try {
      const existing = await db.prepare(
        `SELECT effect_id,task_id,agent_id,attempt,effect_name,idempotency_mode,target,operation,payload_sha256
         FROM ai_mission_child_effect_intents WHERE idempotency_key=?`,
      ).bind(v.contract.idempotencyKey).first<{
        effect_id: string;
        task_id: string;
        agent_id: string;
        attempt: number;
        effect_name: string;
        idempotency_mode: "provider_keyed" | "transactional" | "manual_no_retry";
        target: string;
        operation: string;
        payload_sha256: string;
      }>();
      if (!existing) {
        return { accepted: false, executable: false, reason: "persistence_failed" };
      }
      const sameIdentity = existing.task_id === v.taskId &&
        existing.agent_id === v.agentId &&
        existing.attempt === v.attempt &&
        existing.effect_name === v.contract.effectName &&
        existing.idempotency_mode === v.contract.retryMode &&
        existing.target === v.target &&
        existing.operation === v.operation;
      if (!sameIdentity || existing.payload_sha256 !== payloadSha256) {
        return { accepted: false, executable: false, reason: "idempotency_payload_mismatch" };
      }
      return { accepted: false, executable: false, reason: "effect_already_prepared" };
    } catch {
      return { accepted: false, executable: false, reason: "persistence_failed" };
    }
  }
}

export type MissionChildEffectOutcomeResult =
  | { accepted: true; executable: false; effectId: string; outcome: "succeeded" | "failed" | "outcome_unknown" }
  | { accepted: false; executable: false; reason: "invalid_input" | "intent_unavailable" | "outcome_already_recorded" | "persistence_failed" };

/** Append one immutable provider outcome. Unknown is terminal absent reconciliation evidence. */
export async function recordMissionChildEffectOutcome(
  db: Database,
  input: {
    outcomeId: string;
    effectId: string;
    outcome: "succeeded" | "failed" | "outcome_unknown";
    providerReceiptId: string | null;
    evidenceSha256: string;
    observedAt: string;
  },
): Promise<MissionChildEffectOutcomeResult> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const v = safe as typeof input;
  const textOk = (value: unknown, max: number) =>
    typeof value === "string" && value.trim().length > 0 && value.length <= max;
  if (!textOk(v.outcomeId,200) || !textOk(v.effectId,200) ||
      !["succeeded","failed","outcome_unknown"].includes(v.outcome) ||
      (v.providerReceiptId !== null && !textOk(v.providerReceiptId,256)) ||
      !/^[a-f0-9]{64}$/.test(v.evidenceSha256) ||
      !isValidAiTaskTimestamp(v.observedAt) ||
      (v.outcome !== "outcome_unknown" && !v.providerReceiptId)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  try {
    const result = await db.prepare(
      `INSERT INTO ai_mission_child_effect_outcomes
        (outcome_id,effect_id,outcome,provider_receipt_id,evidence_sha256,observed_at)
       VALUES (?,?,?,?,?,?)`,
    ).bind(
      v.outcomeId,v.effectId,v.outcome,v.providerReceiptId,
      v.evidenceSha256,v.observedAt,
    ).run();
    if (result.meta.changes !== 1) {
      return { accepted: false, executable: false, reason: "intent_unavailable" };
    }
    return {
      accepted: true, executable: false,
      effectId: v.effectId, outcome: v.outcome,
    };
  } catch {
    return { accepted: false, executable: false, reason: "outcome_already_recorded" };
  }
}


export type MissionChildEffectReconciliationResult =
  | { accepted: true; executable: false; effectId: string; resolvedOutcome: "succeeded" | "failed" }
  | { accepted: false; executable: false; reason: "invalid_input" | "unknown_outcome_required" | "already_reconciled" | "persistence_failed" };

/**
 * Resolves an immutable outcome_unknown receipt using independently obtained
 * provider evidence. This records a reconciliation decision; it never retries
 * or replays the external operation.
 */
export async function recordMissionChildEffectReconciliation(
  db: Database,
  input: {
    reconciliationId: string;
    effectId: string;
    resolvedOutcome: "succeeded" | "failed";
    providerReceiptId: string;
    evidenceSha256: string;
    reconciledAt: string;
    reconcilerId: string;
  },
): Promise<MissionChildEffectReconciliationResult> {
  const safe = snapshotPlainData(input);
  if (!safe || typeof safe !== "object" || Array.isArray(safe)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  const v = safe as typeof input;
  const textOk = (value: unknown, max: number) =>
    typeof value === "string" && value.trim().length > 0 && value.length <= max;
  if (!textOk(v.reconciliationId,200) || !textOk(v.effectId,200) ||
      !["succeeded","failed"].includes(v.resolvedOutcome) ||
      !textOk(v.providerReceiptId,256) ||
      !/^[a-f0-9]{64}$/.test(v.evidenceSha256) ||
      !isValidAiTaskTimestamp(v.reconciledAt) ||
      !textOk(v.reconcilerId,128)) {
    return { accepted: false, executable: false, reason: "invalid_input" };
  }
  try {
    const result = await db.prepare(
      `INSERT INTO ai_mission_child_effect_reconciliations
        (reconciliation_id,effect_id,resolved_outcome,provider_receipt_id,
         evidence_sha256,reconciled_at,reconciler_id)
       VALUES (?,?,?,?,?,?,?)`,
    ).bind(
      v.reconciliationId,v.effectId,v.resolvedOutcome,v.providerReceiptId,
      v.evidenceSha256,v.reconciledAt,v.reconcilerId,
    ).run();
    if (result.meta.changes !== 1) {
      return { accepted: false, executable: false, reason: "unknown_outcome_required" };
    }
    return {
      accepted: true, executable: false,
      effectId: v.effectId, resolvedOutcome: v.resolvedOutcome,
    };
  } catch {
    return { accepted: false, executable: false, reason: "already_reconciled" };
  }
}


export type MissionChildEffectRecoverySnapshot =
  | { found: false; executable: false; state: "not_found" | "invalid_input" | "unavailable" }
  | {
      found: true;
      executable: false;
      state: "prepared_unresolved" | "succeeded" | "failed" | "outcome_unknown" | "reconciled";
      effectId: string;
      idempotencyKey: string;
      payloadSha256: string;
      outcomeId: string | null;
      providerReceiptId: string | null;
      resolvedOutcome: "succeeded" | "failed" | null;
      reconciliationId: string | null;
    };

/** Read-only recovery inspection. It never authorizes a retry or external call. */
export async function inspectMissionChildEffectRecovery(
  db: Database,
  effectId: string,
): Promise<MissionChildEffectRecoverySnapshot> {
  if (typeof effectId !== "string" || !effectId.trim() || effectId.length > 200) {
    return { found: false, executable: false, state: "invalid_input" };
  }
  try {
    const row = await db.prepare(
      `SELECT intent.effect_id,intent.idempotency_key,intent.payload_sha256,
              outcome.outcome_id,outcome.outcome,outcome.provider_receipt_id,
              reconciliation.reconciliation_id,reconciliation.resolved_outcome
       FROM ai_mission_child_effect_intents intent
       LEFT JOIN ai_mission_child_effect_outcomes outcome
         ON outcome.effect_id=intent.effect_id
       LEFT JOIN ai_mission_child_effect_reconciliations reconciliation
         ON reconciliation.effect_id=intent.effect_id
       WHERE intent.effect_id=?`,
    ).bind(effectId).first<{
      effect_id: string;
      idempotency_key: string;
      payload_sha256: string;
      outcome_id: string | null;
      outcome: "succeeded" | "failed" | "outcome_unknown" | null;
      provider_receipt_id: string | null;
      reconciliation_id: string | null;
      resolved_outcome: "succeeded" | "failed" | null;
    }>();
    if (!row) return { found: false, executable: false, state: "not_found" };
    const state = row.reconciliation_id
      ? "reconciled"
      : row.outcome ?? "prepared_unresolved";
    return {
      found: true,
      executable: false,
      state,
      effectId: row.effect_id,
      idempotencyKey: row.idempotency_key,
      payloadSha256: row.payload_sha256,
      outcomeId: row.outcome_id,
      providerReceiptId: row.provider_receipt_id,
      resolvedOutcome: row.resolved_outcome,
      reconciliationId: row.reconciliation_id,
    };
  } catch {
    return { found: false, executable: false, state: "unavailable" };
  }
}


function canonicalEffectJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    const encoded = JSON.stringify(value);
    if (encoded === undefined) throw new TypeError("Unsupported effect payload");
    return encoded;
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalEffectJson(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) =>
    `${JSON.stringify(key)}:${canonicalEffectJson(record[key])}`,
  ).join(",")}}`;
}

/** Compute a canonical SHA-256 digest; object key order does not affect identity. */
export async function hashMissionChildEffectPayload(payload: unknown): Promise<string | null> {
  const safe = snapshotPlainData(payload);
  if (safe === null && payload !== null) return null;
  try {
    const canonical = canonicalEffectJson(safe);
    const digest = await globalThis.crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(canonical),
    );
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  } catch {
    return null;
  }
}
