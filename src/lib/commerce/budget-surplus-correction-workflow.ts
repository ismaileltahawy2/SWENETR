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
  if (existing) {
    if (!sameRequest(existing, actor, input)) return { ok: false, reason: "idempotency_conflict" };
    return { ok: true, repeated: true, requestId: existing.id, amountMinor: existing.amount_minor, currency: existing.currency };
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
