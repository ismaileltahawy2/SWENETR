import type { D1Database } from "@cloudflare/workers-types";
import { canReadBudgetSurplus } from "./budget-surplus-access";

type Database = Pick<D1Database, "prepare" | "batch">;
type Actor = { id: string; role: string };

export type BudgetSurplusCorrectionRequestInput = {
  originalEntryId: string;
  reasonCode: string;
  reasonText: string;
  evidenceRefs: string[];
  idempotencyKey: string;
};

export type BudgetSurplusCorrectionRequestResult =
  | { ok: true; repeated: boolean; requestId: string; amountMinor: number; currency: string }
  | { ok: false; reason: "unauthenticated" | "forbidden" | "source_not_eligible" | "idempotency_conflict" | "unverified" };

export type BudgetSurplusCorrectionApprovalInput = {
  requestId: string;
  decision: "approved" | "rejected";
  decisionReason: string;
  idempotencyKey: string;
};

export type BudgetSurplusCorrectionApprovalResult =
  | { ok: true; repeated: boolean; requestId: string; approvalId: string; decision: "approved" | "rejected" }
  | { ok: false; reason: "unauthenticated" | "forbidden" | "request_not_pending" | "self_approval" | "idempotency_conflict" | "unverified" };

function sameRequest(
  row: {
    id: string; original_entry_id: string; requester_user_id: string;
    reason_code: string; reason_text: string; evidence_refs_json: string;
    idempotency_key: string; amount_minor: number; currency: string;
  } | null,
  actor: Actor,
  input: BudgetSurplusCorrectionRequestInput,
): row is NonNullable<typeof row> {
  return !!row
    && row.requester_user_id === actor.id
    && row.original_entry_id === input.originalEntryId
    && row.reason_code === input.reasonCode.trim()
    && row.reason_text === input.reasonText.trim()
    && row.evidence_refs_json === JSON.stringify(input.evidenceRefs.map((ref) => ref.trim()))
    && row.idempotency_key === input.idempotencyKey;
}

/**
 * Create a correction request only for the authenticated merchant's own
 * fulfilled order. The amount and currency are always derived from the
 * immutable original Budget Surplus entry, never accepted from the caller.
 */
export async function requestBudgetSurplusCorrection(
  db: Database,
  actor: Actor | null,
  input: BudgetSurplusCorrectionRequestInput,
): Promise<BudgetSurplusCorrectionRequestResult> {
  if (!actor?.id) return { ok: false, reason: "unauthenticated" };
  if (actor.role !== "merchant") return { ok: false, reason: "forbidden" };
  if (!input.originalEntryId.trim() || !input.reasonCode.trim()
    || input.reasonText.trim().length < 10 || input.evidenceRefs.length < 1 || input.evidenceRefs.length > 20
    || input.evidenceRefs.some((ref) => !ref.trim()) || !input.idempotencyKey.trim()) {
    return { ok: false, reason: "source_not_eligible" };
  }

  const evidenceRefsJson = JSON.stringify(input.evidenceRefs.map((ref) => ref.trim()));
  let existing: {
    id: string; original_entry_id: string; requester_user_id: string; reason_code: string;
    reason_text: string; evidence_refs_json: string; idempotency_key: string;
    amount_minor: number; currency: string;
  } | null;
  try {
    existing = await db.prepare(
      `SELECT id,original_entry_id,requester_user_id,reason_code,reason_text,
              evidence_refs_json,idempotency_key,amount_minor,currency
       FROM budget_surplus_correction_requests WHERE idempotency_key=? LIMIT 1`,
    ).bind(input.idempotencyKey).first<{
      id: string; original_entry_id: string; requester_user_id: string; reason_code: string;
      reason_text: string; evidence_refs_json: string; idempotency_key: string;
      amount_minor: number; currency: string;
    }>();
  } catch {
    return { ok: false, reason: "unverified" };
  }
  // A persisted request is an immutable receipt. Resolve exact retries before
  // rechecking mutable order eligibility so a lost acknowledgement cannot
  // become unrecoverable after a later order-state transition.
  if (existing) {
    if (!sameRequest(existing, actor, input)) return { ok: false, reason: "idempotency_conflict" };
    return { ok: true, repeated: true, requestId: existing.id, amountMinor: existing.amount_minor, currency: existing.currency };
  }

  let source: { id: string; allocation_id: string; amount_minor: number; currency: string;
    merchant_id: string | null; order_status: string } | null;
  try {
    source = await db.prepare(
      `SELECT e.id,e.allocation_id,e.amount_minor,e.currency,o.merchant_id,o.status AS order_status
       FROM budget_surplus_entries e
       JOIN commission_allocations a ON a.id=e.allocation_id
       JOIN orders o ON o.id=a.order_id
       WHERE e.id=? LIMIT 1`,
    ).bind(input.originalEntryId).first<{
      id: string; allocation_id: string; amount_minor: number; currency: string;
      merchant_id: string | null; order_status: string;
    }>();
  } catch {
    return { ok: false, reason: "unverified" };
  }
  if (!source || source.merchant_id !== actor.id || source.order_status !== "fulfilled") {
    return { ok: false, reason: "source_not_eligible" };
  }

  const requestId = crypto.randomUUID();
  try {
    await db.prepare(
      `INSERT INTO budget_surplus_correction_requests
        (id,original_entry_id,allocation_id,requester_user_id,amount_minor,currency,
         reason_code,reason_text,evidence_refs_json,idempotency_key)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).bind(
      requestId, source.id, source.allocation_id, actor.id, source.amount_minor,
      source.currency, input.reasonCode.trim(), input.reasonText.trim(),
      evidenceRefsJson, input.idempotencyKey,
    ).run();
  } catch {
    let recovered: {
      id: string; original_entry_id: string; requester_user_id: string; reason_code: string;
      reason_text: string; evidence_refs_json: string; idempotency_key: string;
      amount_minor: number; currency: string;
    } | null;
    try {
      recovered = await db.prepare(
        `SELECT id,original_entry_id,requester_user_id,reason_code,reason_text,
                evidence_refs_json,idempotency_key,amount_minor,currency
         FROM budget_surplus_correction_requests WHERE idempotency_key=? LIMIT 1`,
      ).bind(input.idempotencyKey).first<{
        id: string; original_entry_id: string; requester_user_id: string; reason_code: string;
        reason_text: string; evidence_refs_json: string; idempotency_key: string;
        amount_minor: number; currency: string;
      }>();
    } catch {
      return { ok: false, reason: "unverified" };
    }
    if (recovered && sameRequest(recovered, actor, input)) {
      return { ok: true, repeated: true, requestId: recovered.id, amountMinor: recovered.amount_minor, currency: recovered.currency };
    }
    return { ok: false, reason: recovered ? "idempotency_conflict" : "unverified" };
  }
  return { ok: true, repeated: false, requestId, amountMinor: source.amount_minor, currency: source.currency };
}

/**
 * The owner-only approval is bound to the configured owner identity.
 * Approval and request-state transition are one D1 batch; a lost acknowledgement
 * is reconciled against the exact persisted approval/request pair.
 */
export async function decideBudgetSurplusCorrection(
  db: Database,
  actor: Actor | null,
  configuredOwnerUserId: string | null | undefined,
  input: BudgetSurplusCorrectionApprovalInput,
): Promise<BudgetSurplusCorrectionApprovalResult> {
  if (!actor?.id) return { ok: false, reason: "unauthenticated" };
  if (!canReadBudgetSurplus(actor.id, configuredOwnerUserId)) return { ok: false, reason: "forbidden" };
  if (!input.requestId.trim() || input.decisionReason.trim().length < 10 || !input.idempotencyKey.trim()) {
    return { ok: false, reason: "request_not_pending" };
  }

  let current: {
    id: string; requester_user_id: string; status: "pending" | "approved" | "rejected";
    approval_id: string | null; approver_user_id: string | null; decision: "approved" | "rejected" | null;
    decision_reason: string | null; approval_idempotency_key: string | null;
  } | null;
  try {
    current = await db.prepare(
      `SELECT r.id,r.requester_user_id,r.status,a.id AS approval_id,
              a.approver_user_id,a.decision,a.decision_reason,a.idempotency_key AS approval_idempotency_key
       FROM budget_surplus_correction_requests r
       LEFT JOIN budget_surplus_correction_approvals a ON a.request_id=r.id
       WHERE r.id=? LIMIT 1`,
    ).bind(input.requestId).first<{
      id: string; requester_user_id: string; status: "pending" | "approved" | "rejected";
      approval_id: string | null; approver_user_id: string | null; decision: "approved" | "rejected" | null;
      decision_reason: string | null; approval_idempotency_key: string | null;
    }>();
  } catch {
    return { ok: false, reason: "unverified" };
  }
  if (!current) return { ok: false, reason: "request_not_pending" };

  // Resolve a globally reused approval key before attempting a write. A key
  // already committed for another request is a payload conflict, not an
  // unverifiable database failure.
  let priorApproval: {
    id: string; request_id: string; approver_user_id: string;
    decision: "approved" | "rejected"; decision_reason: string;
  } | null;
  try {
    priorApproval = await db.prepare(
      `SELECT id,request_id,approver_user_id,decision,decision_reason
       FROM budget_surplus_correction_approvals WHERE idempotency_key=? LIMIT 1`,
    ).bind(input.idempotencyKey).first<{
      id: string; request_id: string; approver_user_id: string;
      decision: "approved" | "rejected"; decision_reason: string;
    }>();
  } catch {
    return { ok: false, reason: "unverified" };
  }
  if (priorApproval) {
    const exact = priorApproval.request_id === current.id
      && priorApproval.approver_user_id === actor.id
      && priorApproval.decision === input.decision
      && priorApproval.decision_reason === input.decisionReason.trim()
      && current.status === input.decision;
    return exact
      ? { ok: true, repeated: true, requestId: current.id, approvalId: priorApproval.id, decision: input.decision }
      : { ok: false, reason: "idempotency_conflict" };
  }

  if (current.requester_user_id === actor.id) return { ok: false, reason: "self_approval" };
  if (current.approval_id) {
    if (current.approver_user_id === actor.id && current.decision === input.decision
      && current.decision_reason === input.decisionReason.trim()
      && current.approval_idempotency_key === input.idempotencyKey
      && current.status === input.decision) {
      return { ok: true, repeated: true, requestId: current.id, approvalId: current.approval_id, decision: input.decision };
    }
    return { ok: false, reason: "idempotency_conflict" };
  }
  if (current.status !== "pending") return { ok: false, reason: "request_not_pending" };

  const approvalId = crypto.randomUUID();
  const statements = [
    db.prepare(
      `INSERT INTO budget_surplus_correction_approvals
        (id,request_id,approver_user_id,decision,decision_reason,idempotency_key)
       VALUES (?,?,?,?,?,?)`,
    ).bind(approvalId, input.requestId, actor.id, input.decision, input.decisionReason.trim(), input.idempotencyKey),
    db.prepare(
      "UPDATE budget_surplus_correction_requests SET status=? WHERE id=? AND status='pending'",
    ).bind(input.decision, input.requestId),
  ];

  let batchAcknowledged = true;
  try {
    await db.batch(statements);
  } catch {
    batchAcknowledged = false;
    // D1 may commit before an acknowledgement is lost. Exact readback below
    // distinguishes a committed retry from a conflicting or partial state.
  }

  let readback: {
    id: string; status: string; approval_id: string; approver_user_id: string;
    decision: string; decision_reason: string; idempotency_key: string;
  } | null;
  try {
    readback = await db.prepare(
      `SELECT r.id,r.status,a.id AS approval_id,a.approver_user_id,
              a.decision,a.decision_reason,a.idempotency_key
       FROM budget_surplus_correction_requests r
       JOIN budget_surplus_correction_approvals a ON a.request_id=r.id
       WHERE r.id=? LIMIT 1`,
    ).bind(input.requestId).first<{
      id: string; status: string; approval_id: string; approver_user_id: string;
      decision: string; decision_reason: string; idempotency_key: string;
    }>();
  } catch {
    return { ok: false, reason: "unverified" };
  }
  if (readback && readback.status === input.decision
    && readback.approval_id === approvalId
    && readback.approver_user_id === actor.id
    && readback.decision === input.decision
    && readback.decision_reason === input.decisionReason.trim()
    && readback.idempotency_key === input.idempotencyKey) {
    return { ok: true, repeated: !batchAcknowledged, requestId: current.id, approvalId, decision: input.decision };
  }

  let recovered: {
    id: string; status: string; approval_id: string; approver_user_id: string;
    decision: string; decision_reason: string; idempotency_key: string;
  } | null;
  try {
    recovered = await db.prepare(
      `SELECT r.id,r.status,a.id AS approval_id,a.approver_user_id,
              a.decision,a.decision_reason,a.idempotency_key
       FROM budget_surplus_correction_requests r
       JOIN budget_surplus_correction_approvals a ON a.request_id=r.id
       WHERE r.id=? LIMIT 1`,
    ).bind(input.requestId).first<{
      id: string; status: string; approval_id: string; approver_user_id: string;
      decision: string; decision_reason: string; idempotency_key: string;
    }>();
  } catch {
    return { ok: false, reason: "unverified" };
  }
  if (recovered && recovered.status === input.decision
    && recovered.approver_user_id === actor.id
    && recovered.decision === input.decision
    && recovered.decision_reason === input.decisionReason.trim()
    && recovered.idempotency_key === input.idempotencyKey) {
    return { ok: true, repeated: true, requestId: current.id, approvalId: recovered.approval_id, decision: input.decision };
  }
  return { ok: false, reason: recovered ? "idempotency_conflict" : "unverified" };
}


export type BudgetSurplusCorrectionExecutionResult =
  | { ok: true; repeated: boolean; correctionEntryId: string; requestId: string }
  | { ok: false; reason: "unauthenticated" | "forbidden" | "not_approved" | "role_collision" | "idempotency_conflict" | "unverified" };

export type BudgetSurplusCorrectionAuditInput = {
  correctionEntryId: string;
  decision: "verified" | "exception";
  auditReason: string;
  idempotencyKey: string;
};

export type BudgetSurplusCorrectionAuditResult =
  | { ok: true; repeated: boolean; auditId: string; correctionEntryId: string; decision: "verified" | "exception" }
  | { ok: false; reason: "unauthenticated" | "forbidden" | "not_found" | "role_collision" | "idempotency_conflict" | "unverified" };

/**
 * Execute only an owner-approved request. The source facts are re-read from
 * D1 and all financial fields are derived server-side. The configured
 * accounting executor is distinct from requester and approver.
 */
export async function executeBudgetSurplusCorrection(
  db: Database,
  actor: Actor | null,
  configuredExecutorUserId: string | null | undefined,
  requestId: string,
  idempotencyKey: string,
): Promise<BudgetSurplusCorrectionExecutionResult> {
  if (!actor?.id) return { ok: false, reason: "unauthenticated" };
  if (!configuredExecutorUserId?.trim() || actor.id !== configuredExecutorUserId.trim()) {
    return { ok: false, reason: "forbidden" };
  }
  if (!requestId.trim() || !idempotencyKey.trim()) return { ok: false, reason: "not_approved" };

  type Source = {
    request_id: string; status: string; requester_user_id: string; original_entry_id: string;
    allocation_id: string; amount_minor: number; currency: string; reason_code: string;
    approval_id: string | null; approver_user_id: string | null; decision: string | null;
    bucket_key: string;
  };
  let source: Source | null;
  try {
    source = await db.prepare(
      `SELECT r.id AS request_id,r.status,r.requester_user_id,r.original_entry_id,
              r.allocation_id,r.amount_minor,r.currency,r.reason_code,
              a.id AS approval_id,a.approver_user_id,a.decision,e.bucket_key
       FROM budget_surplus_correction_requests r
       JOIN budget_surplus_entries e ON e.id=r.original_entry_id
       LEFT JOIN budget_surplus_correction_approvals a ON a.request_id=r.id
       WHERE r.id=? LIMIT 1`,
    ).bind(requestId).first<Source>();
  } catch {
    return { ok: false, reason: "unverified" };
  }
  if (!source || source.status !== "approved" || source.decision !== "approved" || !source.approval_id) {
    return { ok: false, reason: "not_approved" };
  }
  if (actor.id === source.requester_user_id || actor.id === source.approver_user_id) {
    return { ok: false, reason: "role_collision" };
  }

  let existing: { id: string; request_id: string; original_entry_id: string; approval_id: string;
    allocation_id: string; bucket_key: string; amount_minor: number; currency: string;
    reason_code: string; executor_user_id: string; idempotency_key: string } | null;
  try {
    existing = await db.prepare(
      `SELECT id,request_id,original_entry_id,approval_id,allocation_id,bucket_key,
              amount_minor,currency,reason_code,executor_user_id,idempotency_key
       FROM budget_surplus_correction_entries
       WHERE idempotency_key=? OR request_id=? LIMIT 1`,
    ).bind(idempotencyKey, requestId).first<{
        id: string; request_id: string; original_entry_id: string; approval_id: string;
        allocation_id: string; bucket_key: string; amount_minor: number; currency: string;
        reason_code: string; executor_user_id: string; idempotency_key: string;
      }>();
  } catch {
    return { ok: false, reason: "unverified" };
  }
  if (existing) {
    const exact = existing.request_id === requestId
      && existing.original_entry_id === source.original_entry_id
      && existing.approval_id === source.approval_id
      && existing.allocation_id === source.allocation_id
      && existing.bucket_key === source.bucket_key
      && existing.amount_minor === source.amount_minor
      && existing.currency === source.currency
      && existing.reason_code === source.reason_code
      && existing.executor_user_id === actor.id
      && existing.idempotency_key === idempotencyKey;
    return exact
      ? { ok: true, repeated: true, correctionEntryId: existing.id, requestId }
      : { ok: false, reason: "idempotency_conflict" };
  }

  const correctionEntryId = crypto.randomUUID();
  try {
    await db.prepare(
      `INSERT INTO budget_surplus_correction_entries
        (id,request_id,approval_id,original_entry_id,allocation_id,bucket_key,
         amount_minor,currency,reason_code,executor_user_id,idempotency_key)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(
      correctionEntryId, requestId, source.approval_id, source.original_entry_id,
      source.allocation_id, source.bucket_key, source.amount_minor, source.currency,
      source.reason_code, actor.id, idempotencyKey,
    ).run();
  } catch {
    let recovered: typeof existing = null;
    try {
      recovered = await db.prepare(
        `SELECT id,request_id,original_entry_id,approval_id,allocation_id,bucket_key,
                amount_minor,currency,reason_code,executor_user_id,idempotency_key
         FROM budget_surplus_correction_entries
         WHERE idempotency_key=? OR request_id=? LIMIT 1`,
      ).bind(idempotencyKey, requestId).first<{
        id: string; request_id: string; original_entry_id: string; approval_id: string;
        allocation_id: string; bucket_key: string; amount_minor: number; currency: string;
        reason_code: string; executor_user_id: string; idempotency_key: string;
      }>();
    } catch {
      return { ok: false, reason: "unverified" };
    }
    if (recovered && recovered.request_id === requestId
      && recovered.original_entry_id === source.original_entry_id
      && recovered.approval_id === source.approval_id
      && recovered.allocation_id === source.allocation_id
      && recovered.bucket_key === source.bucket_key
      && recovered.amount_minor === source.amount_minor
      && recovered.currency === source.currency
      && recovered.reason_code === source.reason_code
      && recovered.executor_user_id === actor.id
      && recovered.idempotency_key === idempotencyKey) {
      return { ok: true, repeated: true, correctionEntryId: recovered.id, requestId };
    }
    return { ok: false, reason: recovered ? "idempotency_conflict" : "unverified" };
  }
  return { ok: true, repeated: false, correctionEntryId, requestId };
}

/**
 * Record an independent audit. Only the configured audit principal may decide;
 * the database trigger additionally separates it from requester, approver
 * and executor. A verified audit is the sole event that changes net balance.
 */
export async function auditBudgetSurplusCorrection(
  db: Database,
  actor: Actor | null,
  configuredAuditorUserId: string | null | undefined,
  input: BudgetSurplusCorrectionAuditInput,
): Promise<BudgetSurplusCorrectionAuditResult> {
  if (!actor?.id) return { ok: false, reason: "unauthenticated" };
  if (!configuredAuditorUserId?.trim() || actor.id !== configuredAuditorUserId.trim()) {
    return { ok: false, reason: "forbidden" };
  }
  if (!input.correctionEntryId.trim() || input.auditReason.trim().length < 10
    || !input.idempotencyKey.trim()) return { ok: false, reason: "not_found" };

  let source: { id: string; requester_user_id: string; approver_user_id: string;
    executor_user_id: string; latest_audit_sequence: number } | null;
  try {
    source = await db.prepare(
      `SELECT c.id,r.requester_user_id,a.approver_user_id,c.executor_user_id,
              COALESCE((SELECT MAX(previous.audit_sequence)
                FROM budget_surplus_correction_audits previous
                WHERE previous.correction_entry_id=c.id),0) AS latest_audit_sequence
       FROM budget_surplus_correction_entries c
       JOIN budget_surplus_correction_requests r ON r.id=c.request_id
       JOIN budget_surplus_correction_approvals a ON a.id=c.approval_id
       WHERE c.id=? LIMIT 1`,
    ).bind(input.correctionEntryId).first<{
      id: string; requester_user_id: string; approver_user_id: string;
      executor_user_id: string; latest_audit_sequence: number;
    }>();
  } catch {
    return { ok: false, reason: "unverified" };
  }
  if (!source) return { ok: false, reason: "not_found" };
  if ([source.requester_user_id, source.approver_user_id, source.executor_user_id].includes(actor.id)) {
    return { ok: false, reason: "role_collision" };
  }

  const readByKey = async () => db.prepare(
    `SELECT id,correction_entry_id,auditor_user_id,decision,audit_reason,
            idempotency_key,audit_sequence
     FROM budget_surplus_correction_audits WHERE idempotency_key=? LIMIT 1`,
  ).bind(input.idempotencyKey).first<{
    id: string; correction_entry_id: string; auditor_user_id: string;
    decision: string; audit_reason: string; idempotency_key: string; audit_sequence: number;
  }>();

  let existing: Awaited<ReturnType<typeof readByKey>>;
  try {
    existing = await readByKey();
  } catch {
    return { ok: false, reason: "unverified" };
  }
  if (existing) {
    const exact = existing.correction_entry_id === input.correctionEntryId
      && existing.auditor_user_id === actor.id
      && existing.decision === input.decision
      && existing.audit_reason === input.auditReason.trim()
      && existing.idempotency_key === input.idempotencyKey;
    return exact
      ? { ok: true, repeated: true, auditId: existing.id,
          correctionEntryId: input.correctionEntryId, decision: input.decision }
      : { ok: false, reason: "idempotency_conflict" };
  }

  const auditId = crypto.randomUUID();
  const auditSequence = source.latest_audit_sequence + 1;
  try {
    await db.prepare(
      `INSERT INTO budget_surplus_correction_audits
        (id,correction_entry_id,audit_sequence,auditor_user_id,decision,audit_reason,idempotency_key)
       VALUES (?,?,?,?,?,?,?)`,
    ).bind(auditId, input.correctionEntryId, auditSequence, actor.id, input.decision,
      input.auditReason.trim(), input.idempotencyKey).run();
  } catch {
    let recovered: Awaited<ReturnType<typeof readByKey>>;
    try {
      recovered = await readByKey();
    } catch {
      return { ok: false, reason: "unverified" };
    }
    if (recovered && recovered.correction_entry_id === input.correctionEntryId
      && recovered.auditor_user_id === actor.id && recovered.decision === input.decision
      && recovered.audit_reason === input.auditReason.trim()
      && recovered.idempotency_key === input.idempotencyKey) {
      return { ok: true, repeated: true, auditId: recovered.id,
        correctionEntryId: input.correctionEntryId, decision: input.decision };
    }
    // A concurrent re-audit may have claimed this sequence. Retrying the
    // same idempotency key re-reads the latest sequence and remains safe.
    return { ok: false, reason: recovered ? "idempotency_conflict" : "unverified" };
  }
  return { ok: true, repeated: false, auditId, correctionEntryId: input.correctionEntryId, decision: input.decision };
}
