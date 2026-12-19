import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { setPrivateNoStore } from "../server/response-cache.server";
import { calculateTahawyNetTotals } from "../commerce/budget-surplus-net";

const uuid = () => crypto.randomUUID();

async function allowBudgetSurplusOperation(
  db: ReturnType<typeof requireDb>,
  actorId: string,
  scope: string,
  limit: number,
): Promise<boolean> {
  try {
    const ip = requestIp();
    if (!ip) return false;
    const rateKey = await digestKey(scope + ":" + actorId + ":" + ip);
    return (await incrementRateLimit(db, rateKey)) <= limit;
  } catch {
    return false;
  }
}

type BudgetSurplusCorrectionSource = {
  id: string;
  allocation_id: string;
  component_key: string;
  currency: string;
  amount_text: string;
};

async function loadBudgetSurplusCorrectionSource(
  db: ReturnType<typeof requireDb>,
  sourceKind: "cash_minor" | "tahawy",
  sourceEntryId: string,
): Promise<BudgetSurplusCorrectionSource | null> {
  if (sourceKind === "cash_minor") {
    return db.prepare(
      "SELECT id,allocation_id,bucket_key AS component_key,currency,CAST(amount_minor AS TEXT) AS amount_text FROM budget_surplus_entries WHERE id=? LIMIT 1",
    ).bind(sourceEntryId).first<BudgetSurplusCorrectionSource>();
  }
  return db.prepare(
    "SELECT id,allocation_id,component_key,currency,amount_tahawy AS amount_text FROM budget_surplus_tahawy_entries WHERE id=? LIMIT 1",
  ).bind(sourceEntryId).first<BudgetSurplusCorrectionSource>();
}

function compareCanonicalPositiveIntegerText(left: string, right: string): number {
  if (!/^[1-9][0-9]*$/.test(left) || !/^[1-9][0-9]*$/.test(right)) {
    throw new TypeError("positive integer text must be canonical");
  }
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  return left === right ? 0 : left < right ? -1 : 1;
}

export const getOwnerLegacyOrderCommissionSnapshotGapPreview = createServerFn({ method: "GET" }).validator(z.object({
  offset: z.number().int().min(0).max(1_000_000).default(0),
  limit: z.number().int().min(1).max(250).default(100),
}).default({ offset: 0, limit: 100 })).handler(async ({ data }) => {
  setPrivateNoStore();
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "مراجعة الطلبات القديمة بلا لقطة عمولة متاحة لصاحب المشروع فقط." };
  }
  const db = requireDb();
  if (!await allowBudgetSurplusOperation(db, actor.id, "legacy-commission-snapshot-gap-preview", 30)) {
    return { ok: false as const, message: "تعذر التحقق من اتصالك أو تم تجاوز عدد مراجعات فجوة لقطات العمولة مؤقتًا." };
  }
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
  setPrivateNoStore();
  const actor = await currentUser();
  if (!actor) {
    return { ok: false as const, code: "unauthenticated" as const, message: "سجّل الدخول لمتابعة طلبات تصحيح الفائض." };
  }
  const db = requireDb();
  if (!await allowBudgetSurplusOperation(db, actor.id, "my-budget-surplus-correction-requests-read", 60)) {
    return { ok: false as const, code: "rate_limited" as const, message: "تعذر التحقق من اتصالك أو تم تجاوز عدد مراجعات طلبات التصحيح مؤقتًا." };
  }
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

export const getOwnerBudgetSurplusLedger = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "دفتر فائض الميزانية متاح لصاحب المشروع فقط." };
  }
  const db = requireDb();
  if (!await allowBudgetSurplusOperation(db, actor.id, "owner-budget-surplus-ledger-read", 30)) {
    return { ok: false as const, message: "تعذر التحقق من اتصالك أو تم تجاوز عدد مراجعات دفتر فائض الميزانية مؤقتًا." };
  }
  const rows = await db.prepare(
    "SELECT id,allocation_id,bucket_key,CAST(amount_minor AS TEXT) AS amount_minor,currency,reason,idempotency_key,created_at FROM budget_surplus_entries ORDER BY created_at DESC,id DESC LIMIT 500"
  ).all<{
    id: string; allocation_id: string; bucket_key: string; amount_minor: string;
    currency: string; reason: string; idempotency_key: string; created_at: string;
  }>();
  const totals = await db.prepare(
    "SELECT currency,bucket_key,COUNT(*) AS entries FROM budget_surplus_entries GROUP BY currency,bucket_key ORDER BY currency,bucket_key"
  ).all<{currency:string;bucket_key:string;entries:number}>();

  // Pending V2 entitlements are intentionally reported separately from collected
  // Budget Surplus cash. This owner-only read does not promote or post funds.
  // Canonical journal read model. The V2/V4 pending surplus tables remain
  // immutable compatibility projections; owner reconciliation reads the
  // canonical ledger as the authoritative entitlement source.
  const canonicalBudgetSurplusEntries = await db.prepare(
    "SELECT id,source_table,source_id,order_id,line_id,component,recipient_id,disposition,reason,unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,CAST(amount_minor AS TEXT) AS amount_minor,amount_tahawy,direction,commission_policy_version,destination_policy_version,idempotency_key,created_at FROM commission_ledger_entries WHERE account_code='budget_surplus' ORDER BY created_at DESC,id DESC LIMIT 1000"
  ).all<{
    id:string;source_table:string;source_id:string;order_id:string|null;line_id:string|null;
    component:string;recipient_id:string|null;disposition:string;reason:string|null;
    unit_domain:"currency_minor"|"tahawy_units";currency:string|null;
    currency_minor_unit_precision:number|null;currency_definition_version_id:string|null;
    amount_minor:string|null;amount_tahawy:string|null;direction:string;
    commission_policy_version:string|null;destination_policy_version:string|null;
    idempotency_key:string;source_currency:string|null;source_currency_minor_unit_precision:number|null;
    source_currency_definition_version_id:string|null;source_amount_minor:string|null;created_at:string;
  }>();
  const canonicalBudgetSurplusTotals = await db.prepare(
    "SELECT unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,source_currency,source_currency_minor_unit_precision,source_currency_definition_version_id,component,disposition,COUNT(*) AS entries FROM commission_ledger_entries WHERE account_code='budget_surplus' GROUP BY unit_domain,currency,currency_minor_unit_precision,currency_definition_version_id,source_currency,source_currency_minor_unit_precision,source_currency_definition_version_id,component,disposition ORDER BY unit_domain,currency,source_currency,component,disposition"
  ).all<{
    unit_domain:"currency_minor"|"tahawy_units";currency:string|null;
    currency_minor_unit_precision:number|null;currency_definition_version_id:string|null;
    source_currency:string|null;source_currency_minor_unit_precision:number|null;
    source_currency_definition_version_id:string|null;component:string;disposition:string;entries:number;
  }>();
  const pendingDestinationSurplus = await db.prepare(
    "SELECT b.id,b.vault_id,b.order_id,b.destination_line_id,b.source_component,b.currency,b.currency_minor_unit_precision,b.currency_definition_version_id,CAST(b.amount_minor AS TEXT) AS amount_minor,b.reason,b.status,b.idempotency_key,b.created_at FROM commission_pending_budget_surplus_entries b ORDER BY b.created_at DESC,b.id DESC LIMIT 500"
  ).all<{
    id:string;vault_id:string;order_id:string;destination_line_id:string;source_component:string;
    currency:string;currency_minor_unit_precision:number;currency_definition_version_id:string;
    amount_minor:string;reason:string;status:string;idempotency_key:string;created_at:string;
  }>();
  const pendingDestinationSurplusTotals = await db.prepare(
    "SELECT currency,currency_minor_unit_precision,currency_definition_version_id,source_component,COUNT(*) AS entries FROM commission_pending_budget_surplus_entries GROUP BY currency,currency_minor_unit_precision,currency_definition_version_id,source_component ORDER BY currency,source_component"
  ).all<{currency:string;currency_minor_unit_precision:number;currency_definition_version_id:string;source_component:string;entries:number}>();
  // TAHAWY is stored as decimal text to preserve precision beyond SQLite's integer range.
  // Never SUM it with SQLite numeric casts; return exact strings for trusted owner-side display.
  const tahawyEntries = await db.prepare(
    "SELECT id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key,created_at FROM budget_surplus_tahawy_entries ORDER BY created_at DESC,id DESC LIMIT 500"
  ).all<{
    id:string; allocation_id:string; component_key:string; amount_tahawy:string;
    currency:string; reason:string; idempotency_key:string; created_at:string;
  }>();
  const tahawyCounts = await db.prepare(
    "SELECT currency,component_key,COUNT(*) AS entries FROM budget_surplus_tahawy_entries GROUP BY currency,component_key ORDER BY currency,component_key"
  ).all<{currency:string;component_key:string;entries:number}>();
  const cashNetTotals = await db.prepare(
    "SELECT allocation_id,bucket_key,currency,CAST(amount_minor AS TEXT) AS amount_minor FROM budget_surplus_cash_net_by_allocation_bucket ORDER BY allocation_id,bucket_key,currency"
  ).all<{allocation_id:string;bucket_key:string;currency:string;amount_minor:string}>();
  const tahawyNetRows = await db.prepare(
    "SELECT allocation_id,component_key,currency,amount_tahawy AS amount_text,'credit' AS entry_side FROM budget_surplus_tahawy_entries UNION ALL SELECT c.allocation_id,c.component_key,c.currency,r.amount_text,'reversal' AS entry_side FROM budget_surplus_correction_reversal_entries r JOIN budget_surplus_correction_cases c ON c.id=r.case_id AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text JOIN budget_surplus_correction_approvals a ON a.case_id=c.id JOIN budget_surplus_correction_events e ON e.case_id=c.id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id WHERE c.source_kind='tahawy'"
  ).all<{
    allocation_id:string;component_key:string;currency:string;amount_text:string;entry_side:"credit"|"reversal";
  }>();
  const tahawyNetCalculation = calculateTahawyNetTotals(tahawyNetRows.results);
  if (!tahawyNetCalculation.ok) {
    return { ok: false as const, message: tahawyNetCalculation.message };
  }
  const tahawyNetTotals = tahawyNetCalculation.totals;
  const correctionCases = await db.prepare(
    "SELECT c.id,c.source_kind,c.source_entry_id,c.component_key,c.currency,c.source_amount_text,c.correction_amount_text,c.requester_user_id,c.request_reason,c.created_at,CASE WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a JOIN budget_surplus_correction_events e ON e.case_id=a.case_id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text WHERE a.case_id=c.id) THEN 'reversed' WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a WHERE a.case_id=c.id) THEN 'approved' ELSE 'requested' END AS status,a.approver_user_id FROM budget_surplus_correction_cases c LEFT JOIN budget_surplus_correction_approvals a ON a.case_id=c.id ORDER BY c.created_at DESC,c.id DESC LIMIT 500"
  ).all<{
    id:string;source_kind:"cash_minor"|"tahawy";source_entry_id:string;component_key:string;
    currency:string;source_amount_text:string;correction_amount_text:string;requester_user_id:string;
    request_reason:string;created_at:string;status:"requested"|"approved"|"reversed";approver_user_id:string|null;
  }>();
  const correctionReversals = await db.prepare(
    "SELECT id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key,created_at FROM budget_surplus_correction_reversal_entries ORDER BY created_at DESC,id DESC LIMIT 500"
  ).all<{
    id:string;case_id:string;source_kind:"cash_minor"|"tahawy";source_entry_id:string;
    allocation_id:string;component_key:string;currency:string;amount_text:string;
    idempotency_key:string;created_at:string;
  }>();
  const projectSharePolicy = await db.prepare(
    "SELECT enabled,version,updated_at FROM owner_policy_settings WHERE policy_key='project_share_exception'"
  ).first<{enabled:number;version:number;updated_at:string|null}>();
  const projectShareAudit = await db.prepare(
    "SELECT id,actor_user_id,action,previous_enabled,next_enabled,previous_version,next_version,reason,created_at FROM owner_policy_audit_events WHERE policy_key='project_share_exception' ORDER BY created_at DESC,id DESC LIMIT 20"
  ).all<{
    id:string;actor_user_id:string;action:"enabled"|"disabled";previous_enabled:number;next_enabled:number;
    previous_version:number;next_version:number;reason:string;created_at:string;
  }>();
  const ledgerReads = [rows,totals,canonicalBudgetSurplusEntries,canonicalBudgetSurplusTotals,pendingDestinationSurplus,pendingDestinationSurplusTotals,tahawyEntries,tahawyCounts,cashNetTotals,tahawyNetRows,correctionCases,correctionReversals,projectShareAudit];
  if (ledgerReads.some((result) => result.success !== true || !Array.isArray(result.results))) {
    return {ok:false as const,message:"تعذر تأكيد قراءة جميع مكونات دفتر فائض الميزانية؛ أوقفنا عرض دفتر جزئي أو إجماليات غير مكتملة."};
  }
  return {
    ok: true as const,
    entries: rows.results ?? [],
    totals: totals.results ?? [],
    canonicalBudgetSurplusEntries: canonicalBudgetSurplusEntries.results ?? [],
    canonicalBudgetSurplusTotals: canonicalBudgetSurplusTotals.results ?? [],
    pendingDestinationSurplus: pendingDestinationSurplus.results ?? [],
    pendingDestinationSurplusTotals: pendingDestinationSurplusTotals.results ?? [],
    tahawyEntries: tahawyEntries.results ?? [],
    tahawyCounts: tahawyCounts.results ?? [],
    correctionCases: correctionCases.results ?? [],
    correctionReversals: correctionReversals.results ?? [],
    cashNetTotals: cashNetTotals.results ?? [],
    tahawyNetTotals,
    projectShareException: projectSharePolicy
      ? { enabled: projectSharePolicy.enabled === 1, version: projectSharePolicy.version, updatedAt: projectSharePolicy.updated_at }
      : null,
    projectShareAudit: projectShareAudit.results ?? [],
  };
});

/**
 * Owner-only, explicitly confirmed project-share policy update.
 * This changes policy metadata only; it does not move funds or bypass ledger guards.
 */

export const requestMyBudgetSurplusCorrection = createServerFn({ method: "POST" })
  .validator(z.object({
    sourceKind: z.enum(["cash_minor", "tahawy"]),
    sourceEntryId: z.string().trim().min(1).max(128),
    correctionAmountText: z.string().min(1).max(120).regex(/^[1-9][0-9]*$/),
    requestReason: z.string().trim().min(10).max(500),
    idempotencyKey: z.string().uuid(),
  }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actor = await currentUser();
    if (!actor) return { ok: false as const, code: "unauthenticated" as const, message: "سجّل الدخول لتقديم طلب تصحيح." };
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!ownerId) return { ok: false as const, code: "unavailable" as const, message: "تعذر التحقق من صاحب المشروع؛ أوقف النظام طلب التصحيح." };
    if (actor.id === ownerId) {
      return { ok: false as const, code: "independent_requester_required" as const, message: "يجب أن يصدر طلب التصحيح من حساب مستقل عن صاحب المشروع حتى يتمكن صاحب المشروع من اعتماده بصورة مستقلة." };
    }

    const db = requireDb();
    const prior = await db.prepare(
      "SELECT c.id,c.source_kind,c.source_entry_id,c.correction_amount_text,c.requester_user_id,c.request_reason,CASE WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a JOIN budget_surplus_correction_events e ON e.case_id=a.case_id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text WHERE a.case_id=c.id) THEN 'reversed' WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a WHERE a.case_id=c.id) THEN 'approved' ELSE 'requested' END AS status FROM budget_surplus_correction_cases c WHERE c.idempotency_key=? AND EXISTS (SELECT 1 FROM budget_surplus_correction_events re WHERE re.case_id=c.id AND re.event_type='requested' AND re.actor_user_id=c.requester_user_id) LIMIT 1",
    ).bind(data.idempotencyKey).first<{
      id:string;source_kind:string;source_entry_id:string;correction_amount_text:string;
      requester_user_id:string;request_reason:string;status:"requested"|"approved"|"reversed";
    }>();
    if (prior) {
      if (prior.requester_user_id !== actor.id || prior.source_kind !== data.sourceKind ||
          prior.source_entry_id !== data.sourceEntryId || prior.correction_amount_text !== data.correctionAmountText ||
          prior.request_reason !== data.requestReason) {
        return { ok: false as const, code: "idempotency_conflict" as const, message: "مفتاح الطلب مستخدم لطلب تصحيح مختلف." };
      }
      return { ok: true as const, replayed: true, caseId: prior.id, status: prior.status };
    }

    if (!await allowBudgetSurplusOperation(db, actor.id, "budget-surplus-correction-request", 5)) return { ok: false as const, code: "rate_limited" as const, message: "تعذر التحقق من اتصالك أو تم تجاوز عدد طلبات التصحيح المسموح بها مؤقتًا." };

    const source = await loadBudgetSurplusCorrectionSource(db, data.sourceKind, data.sourceEntryId);
    if (!source || !/^[1-9][0-9]*$/.test(source.amount_text) ||
        compareCanonicalPositiveIntegerText(data.correctionAmountText, source.amount_text) > 0) {
      return { ok: false as const, code: "invalid_source_or_amount" as const, message: "القيد الأصلي غير موجود أو أن مبلغ التصحيح يتجاوز قيمته الأصلية." };
    }

    let caseId:string;
    let requestEventId:string;
    try {
      caseId=uuid();
      requestEventId=uuid();
    } catch {
      return {ok:false as const,code:"identifier_unavailable" as const,message:"تعذر إنشاء معرفات آمنة لطلب التصحيح؛ لم يُنشأ أي طلب."};
    }
    try {
      const results = await db.batch([
        db.prepare(
          "INSERT INTO budget_surplus_correction_cases (id,source_kind,source_entry_id,allocation_id,component_key,currency,source_amount_text,correction_amount_text,requester_user_id,request_reason,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        ).bind(caseId,data.sourceKind,source.id,source.allocation_id,source.component_key,source.currency,source.amount_text,data.correctionAmountText,actor.id,data.requestReason,data.idempotencyKey),
        db.prepare(
          "INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES (?,?,'requested',?)",
        ).bind(requestEventId,caseId,actor.id),
      ]);
      if (!Array.isArray(results) || results.length !== 2
        || results.some(result => result.success !== true)
        || Number(results[0]?.meta?.changes ?? 0) !== 1
        || Number(results[1]?.meta?.changes ?? 0) !== 1) {
        throw new Error("budget surplus correction request batch was not fully confirmed");
      }
    } catch {
      let replay: {id:string;source_kind:string;source_entry_id:string;correction_amount_text:string;requester_user_id:string;request_reason:string;status:"requested"|"approved"|"reversed"}|null;
      try {
        replay = await db.prepare(
          "SELECT c.id,c.source_kind,c.source_entry_id,c.correction_amount_text,c.requester_user_id,c.request_reason,CASE WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a JOIN budget_surplus_correction_events e ON e.case_id=a.case_id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text WHERE a.case_id=c.id) THEN 'reversed' WHEN EXISTS (SELECT 1 FROM budget_surplus_correction_approvals a WHERE a.case_id=c.id) THEN 'approved' ELSE 'requested' END AS status FROM budget_surplus_correction_cases c WHERE c.idempotency_key=? AND EXISTS (SELECT 1 FROM budget_surplus_correction_events re WHERE re.case_id=c.id AND re.event_type='requested' AND re.actor_user_id=c.requester_user_id) LIMIT 1",
        ).bind(data.idempotencyKey).first<typeof replay>();
      } catch {
        return {ok:false as const,code:"request_reconciliation_unconfirmed" as const,message:"تعذر التحقق من نتيجة طلب التصحيح بعد تعثر الحفظ؛ لا تستخدم مفتاحًا جديدًا قبل مراجعة سجل التصحيحات."};
      }
      if (replay && replay.requester_user_id===actor.id && replay.source_kind===data.sourceKind &&
          replay.source_entry_id===data.sourceEntryId && replay.correction_amount_text===data.correctionAmountText &&
          replay.request_reason===data.requestReason) {
        return { ok: true as const, replayed: true, caseId: replay.id, status: replay.status };
      }
      return { ok: false as const, code: "request_conflict" as const, message: "تعذر تسجيل الطلب بصورة مؤكدة؛ راجع سجل الطلبات قبل إعادة المحاولة." };
    }
    return { ok: true as const, replayed: false, caseId, status: "requested" as const };
  });

/**
 * Owner-only correction execution. Approval, linked reversal, and terminal
 * event are committed in one D1 batch. The original surplus row is untouched.
 */
export const approveOwnerBudgetSurplusCorrection = createServerFn({ method: "POST" })
  .validator(z.object({
    caseId: z.string().trim().min(1).max(128),
    approvalReason: z.string().trim().min(10).max(500),
    idempotencyKey: z.string().uuid(),
    confirmationPhrase: z.literal("اعتماد تصحيح فائض الميزانية"),
  }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actor = await currentUser();
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
      return { ok: false as const, code: "forbidden" as const, message: "اعتماد تصحيح فائض الميزانية متاح لصاحب المشروع فقط." };
    }
    const db = requireDb();
    const priorByKey = await db.prepare(
      "SELECT case_id,approver_user_id,approval_reason FROM budget_surplus_correction_approvals WHERE idempotency_key=? LIMIT 1",
    ).bind(data.idempotencyKey).first<{case_id:string;approver_user_id:string;approval_reason:string}>();
    if (priorByKey) {
      if (priorByKey.case_id!==data.caseId || priorByKey.approver_user_id!==actor.id || priorByKey.approval_reason!==data.approvalReason) {
        return { ok: false as const, code: "idempotency_conflict" as const, message: "مفتاح الاعتماد مستخدم لعملية مختلفة." };
      }
      const completed = await db.prepare(
        "SELECT r.id FROM budget_surplus_correction_cases c JOIN budget_surplus_correction_approvals a ON a.case_id=c.id JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id JOIN budget_surplus_correction_events e ON e.case_id=c.id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id WHERE c.id=? AND a.idempotency_key=? AND a.approver_user_id=? AND a.approval_reason=? AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text LIMIT 1",
      ).bind(data.caseId,data.idempotencyKey,actor.id,data.approvalReason).first<{id:string}>();
      return completed
        ? { ok: true as const, replayed: true, caseId: data.caseId, reversalId: completed.id }
        : { ok: false as const, code: "incomplete_prior_attempt" as const, message: "يوجد اعتماد سابق دون اكتمال مطابق للقيد الأصلي؛ يلزم تدقيق السجل قبل أي إعادة محاولة." };
    }

    if (!await allowBudgetSurplusOperation(db, actor.id, "budget-surplus-correction-approve", 10)) return { ok: false as const, code: "rate_limited" as const, message: "تعذر التحقق من اتصالك أو تم تجاوز عدد محاولات الاعتماد المسموح بها مؤقتًا." };

    const correction = await db.prepare(
      "SELECT id,source_kind,source_entry_id,allocation_id,component_key,currency,source_amount_text,correction_amount_text,requester_user_id FROM budget_surplus_correction_cases WHERE id=? LIMIT 1",
    ).bind(data.caseId).first<{
      id:string;source_kind:"cash_minor"|"tahawy";source_entry_id:string;allocation_id:string;
      component_key:string;currency:string;source_amount_text:string;correction_amount_text:string;requester_user_id:string;
    }>();
    if (!correction) return { ok: false as const, code: "not_found" as const, message: "طلب التصحيح غير موجود." };
    if (correction.requester_user_id===actor.id) {
      return { ok: false as const, code: "not_independent" as const, message: "لا يجوز لصاحب الطلب اعتماد طلبه." };
    }

    const existingApproval = await db.prepare(
      "SELECT id,approver_user_id,approval_reason,idempotency_key FROM budget_surplus_correction_approvals WHERE case_id=? LIMIT 1",
    ).bind(data.caseId).first<{id:string;approver_user_id:string;approval_reason:string;idempotency_key:string}>();
    if (existingApproval) {
      if (existingApproval.approver_user_id===actor.id && existingApproval.approval_reason===data.approvalReason && existingApproval.idempotency_key===data.idempotencyKey) {
        const reversal = await db.prepare(
          "SELECT r.id FROM budget_surplus_correction_cases c JOIN budget_surplus_correction_approvals a ON a.case_id=c.id JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id JOIN budget_surplus_correction_events e ON e.case_id=c.id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id WHERE c.id=? AND a.approver_user_id=? AND a.approval_reason=? AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key AND r.currency=c.currency AND r.amount_text=c.correction_amount_text LIMIT 1",
        ).bind(data.caseId,actor.id,data.approvalReason).first<{id:string}>();
        return reversal
          ? { ok: true as const, replayed: true, caseId: data.caseId, reversalId: reversal.id }
          : { ok: false as const, code: "incomplete_prior_attempt" as const, message: "يوجد اعتماد دون اكتمال مطابق للقيد الأصلي؛ يلزم تدقيق السجل." };
      }
      return { ok: false as const, code: "already_approved" as const, message: "طلب التصحيح سبق اعتماده بواسطة اعتماد مستقل آخر." };
    }

    const source = await loadBudgetSurplusCorrectionSource(db,correction.source_kind,correction.source_entry_id);
    if (!source || source.id!==correction.source_entry_id || source.allocation_id!==correction.allocation_id ||
        source.component_key!==correction.component_key || source.currency!==correction.currency ||
        source.amount_text!==correction.source_amount_text) {
      return { ok: false as const, code: "source_snapshot_changed" as const, message: "بيانات القيد الأصلي لا تطابق لقطة الطلب؛ أوقف الاعتماد." };
    }
    if (compareCanonicalPositiveIntegerText(correction.correction_amount_text,source.amount_text)>0) {
      return { ok: false as const, code: "amount_exceeds_source" as const, message: "مبلغ التصحيح يتجاوز القيمة الأصلية." };
    }

    let approvalId:string;
    let reversalId:string;
    let approvedEventId:string;
    let reversedEventId:string;
    try {
      approvalId=uuid();
      reversalId=uuid();
      approvedEventId=uuid();
      reversedEventId=uuid();
    } catch {
      return {ok:false as const,code:"identifier_unavailable" as const,message:"تعذر إنشاء معرفات آمنة لاعتماد التصحيح؛ لم يُنفذ أي قيد عكسي."};
    }
    try {
      const results = await db.batch([
        db.prepare(
          "INSERT INTO budget_surplus_correction_approvals (id,case_id,approver_user_id,approval_reason,idempotency_key) VALUES (?,?,?,?,?)",
        ).bind(approvalId,data.caseId,actor.id,data.approvalReason,data.idempotencyKey),
        db.prepare(
          "INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES (?,?,'approved',?)",
        ).bind(approvedEventId,data.caseId,actor.id),
        db.prepare(
          "INSERT INTO budget_surplus_correction_reversal_entries (id,case_id,source_kind,source_entry_id,allocation_id,component_key,currency,amount_text,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?)",
        ).bind(reversalId,data.caseId,correction.source_kind,correction.source_entry_id,correction.allocation_id,correction.component_key,correction.currency,correction.correction_amount_text,"budget-surplus-reversal:"+data.idempotencyKey),
        db.prepare(
          "INSERT INTO budget_surplus_correction_events (id,case_id,event_type,actor_user_id) VALUES (?,?,'reversed',?)",
        ).bind(reversedEventId,data.caseId,actor.id),
      ]);
      if (!Array.isArray(results) || results.length !== 4
        || results.some(result => result.success !== true)
        || results.some(result => Number(result.meta?.changes ?? 0) !== 1)) {
        throw new Error("Budget Surplus correction approval batch was not fully confirmed");
      }
    } catch {
      let persisted: {approver_user_id:string;approval_reason:string;approval_idempotency_key:string;reversal_id:string;source_kind:string;source_entry_id:string;allocation_id:string;component_key:string;currency:string;amount_text:string;terminal_actor:string}|null;
      try {
        persisted = await db.prepare(
          "SELECT a.approver_user_id,a.approval_reason,a.idempotency_key AS approval_idempotency_key,r.id AS reversal_id,r.source_kind,r.source_entry_id,r.allocation_id,r.component_key,r.currency,r.amount_text,e.actor_user_id AS terminal_actor FROM budget_surplus_correction_approvals a JOIN budget_surplus_correction_reversal_entries r ON r.case_id=a.case_id JOIN budget_surplus_correction_events e ON e.case_id=a.case_id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id WHERE a.case_id=? LIMIT 1",
        ).bind(data.caseId).first<typeof persisted>();
      } catch {
        return {ok:false as const,code:"approval_reconciliation_unconfirmed" as const,message:"تعذر التحقق من نتيجة اعتماد التصحيح بعد تعثر الدفعة؛ لا تبدأ اعتمادًا جديدًا قبل مراجعة سجل التصحيحات."};
      }
      if (persisted && persisted.approver_user_id===actor.id && persisted.approval_reason===data.approvalReason && persisted.approval_idempotency_key===data.idempotencyKey && persisted.terminal_actor===actor.id && persisted.source_kind===correction.source_kind && persisted.source_entry_id===correction.source_entry_id && persisted.allocation_id===correction.allocation_id && persisted.component_key===correction.component_key && persisted.currency===correction.currency && persisted.amount_text===correction.correction_amount_text) {
        return { ok: true as const, replayed: true, caseId: data.caseId, reversalId: persisted.reversal_id };
      }
      return { ok: false as const, code: "approval_conflict" as const, message: "لم يمكن إثبات اكتمال الاعتماد والقيد العكسي؛ أوقف إعادة المحاولة لحين تدقيق السجل." };
    }
    let verified: {id:string}|null;
    try {
      verified = await db.prepare(
        "SELECT r.id FROM budget_surplus_correction_reversal_entries r JOIN budget_surplus_correction_approvals a ON a.case_id=r.case_id JOIN budget_surplus_correction_events e ON e.case_id=r.case_id AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id WHERE r.case_id=? AND a.approver_user_id=? AND r.source_kind=? AND r.source_entry_id=? AND r.allocation_id=? AND r.component_key=? AND r.currency=? AND r.amount_text=? LIMIT 1",
      ).bind(data.caseId,actor.id,correction.source_kind,correction.source_entry_id,correction.allocation_id,correction.component_key,correction.currency,correction.correction_amount_text).first<{id:string}>();
    } catch {
      return {ok:false as const,code:"approval_result_unconfirmed" as const,message:"اكتملت محاولة اعتماد التصحيح لكن تعذر تأكيد قراءة القيد العكسي؛ لا تكرر الاعتماد قبل مراجعة السجل."};
    }
    if (!verified) {
      return { ok: false as const, code: "verification_failed" as const, message: "تعذر التحقق من اكتمال القيد العكسي؛ يلزم تدقيق السجل قبل إعادة المحاولة." };
    }
    return { ok: true as const, replayed: false, caseId: data.caseId, reversalId: verified.id };
  });


/** Account-scoped read-only status for the authenticated correction requester. */
