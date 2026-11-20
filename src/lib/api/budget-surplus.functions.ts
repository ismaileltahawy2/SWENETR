import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { currentUser, requireDb } from "../server/identity-context.server";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";

export const getOwnerLegacyOrderCommissionSnapshotGapPreview = createServerFn({ method: "GET" }).validator(z.object({
  offset: z.number().int().min(0).max(1_000_000).default(0),
  limit: z.number().int().min(1).max(250).default(100),
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "مراجعة الطلبات القديمة بلا لقطة عمولة متاحة لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const count = await db.prepare(
    "SELECT COUNT(*) AS total_count FROM orders WHERE commission_snapshot_required=0"
  ).first<{ total_count: number }>();
  const statusCounts = await db.prepare(
    "SELECT status,COUNT(*) AS order_count FROM orders WHERE commission_snapshot_required=0 GROUP BY status ORDER BY status"
  ).all<{ status: string; order_count: number }>();
  const rows = await db.prepare(
    "SELECT o.id,o.merchant_id,o.status,o.created_at,o.currency,o.total_minor,o.commission_basis_minor,o.commission_status,(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id) AS allocation_count,(SELECT a.commission_rate_rule_version FROM commission_allocations a WHERE a.order_id=o.id LIMIT 1) AS allocation_rate_rule_version,(SELECT a.rule_version FROM commission_allocations a WHERE a.order_id=o.id LIMIT 1) AS allocation_split_rule_version FROM orders o WHERE o.commission_snapshot_required=0 ORDER BY o.created_at ASC,o.id ASC LIMIT ? OFFSET ?"
  ).bind(data.limit, data.offset).all<{
    id: string;
    merchant_id: string | null;
    status: string;
    created_at: string;
    currency: string;
    total_minor: number;
    commission_basis_minor: number;
    commission_status: string;
    allocation_count: number;
    allocation_rate_rule_version: string | null;
    allocation_split_rule_version: string | null;
  }>();
  const pageRows = rows.results ?? [];
  return {
    ok: true as const,
    page: {
      offset: data.offset,
      limit: data.limit,
      returned: pageRows.length,
      totalLegacyOrders: count?.total_count ?? 0,
      hasMore: pageRows.length === data.limit,
      nextOffset: pageRows.length === data.limit ? data.offset + pageRows.length : null,
    },
    statusCounts: statusCounts.results ?? [],
    rows: pageRows.map((row) => ({
      orderId: row.id,
      merchantId: row.merchant_id,
      orderStatus: row.status,
      createdAt: row.created_at,
      currency: row.currency,
      merchantGrossMinor: row.total_minor,
      commissionBasisMinor: row.commission_basis_minor,
      commissionStatus: row.commission_status,
      allocationCount: row.allocation_count,
      allocationRateRuleVersion: row.allocation_rate_rule_version,
      allocationSplitRuleVersion: row.allocation_split_rule_version,
      snapshotProvenance: "legacy_unknown" as const,
      requiresManualReview: row.status === "pending" || row.status === "accepted",
    })),
    financialBoundary: {
      writesPerformed: false as const,
      commissionRecalculated: false as const,
      receivableCreatedMinor: "0",
      cashCollectedMinor: null,
      beneficiaryPayableCreatedMinor: "0",
      fulfillmentEnabled: false as const,
      collectionEnabled: false as const,
      settlementEnabled: false as const,
    },
  };
});

/**
 * Owner-only view of Budget Surplus. Authorization is enforced on the server;
 * an unset owner binding fails closed. Do not expose this result to public stats
 * or role-based dashboards.
 */

export const getMyBudgetSurplusCorrectionRequests = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const actor = await currentUser();
  if (!actor) {
    return { ok: false as const, code: "unauthenticated" as const, message: "سجّل الدخول لمتابعة طلبات تصحيح الفائض." };
  }
  const db = requireDb();
  const rows = await db.prepare(
    "SELECT c.id,c.source_kind,c.source_entry_id,c.component_key,c.currency,c.source_amount_text,c.correction_amount_text,c.request_reason,c.created_at,CASE WHEN r.id IS NOT NULL THEN 'reversed' WHEN a.id IS NOT NULL THEN 'approved' ELSE 'requested' END AS status,r.id AS reversal_id,r.amount_text AS reversed_amount_text FROM budget_surplus_correction_cases c LEFT JOIN budget_surplus_correction_approvals a ON a.case_id=c.id LEFT JOIN budget_surplus_correction_events e ON e.case_id=c.id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id LEFT JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text AND e.id IS NOT NULL WHERE c.requester_user_id=? ORDER BY c.created_at DESC,c.id DESC LIMIT 100"
  ).bind(actor.id).all<{
    id:string;source_kind:"cash_minor"|"tahawy";source_entry_id:string;component_key:string;
    currency:string;source_amount_text:string;correction_amount_text:string;request_reason:string;
    created_at:string;status:"requested"|"approved"|"reversed";
    reversal_id:string|null;reversed_amount_text:string|null;
  }>();
  return { ok: true as const, requests: rows.results ?? [] };
});
