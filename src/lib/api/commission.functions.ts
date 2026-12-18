import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { setPrivateNoStore } from "../server/response-cache.server";
import { calculateCommissionRateRestatementPreview } from "../commerce/commission-restatement-preview";
import { auditPendingReferralV4CanonicalProjection } from "../commerce/commission-pending-v4-canonical-audit";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

export const getOwnerCommissionRateRestatementPreview = createServerFn({ method: "GET" }).validator(z.object({
  allocationId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
  setPrivateNoStore();
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "معاينة التسوية التاريخية متاحة لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const source = await db.prepare(
    "SELECT a.id,a.order_id,a.currency,a.gross_minor,a.commission_minor,a.commission_rate_rule_version,a.rule_version,a.status AS allocation_status,o.status AS order_status FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE a.id=?"
  ).bind(data.allocationId).first<{
    id: string;
    order_id: string;
    currency: string;
    gross_minor: number;
    commission_minor: number;
    commission_rate_rule_version: string;
    rule_version: string;
    allocation_status: string;
    order_status: string;
  }>();
  if (!source) return { ok: false as const, message: "سجل العمولة التاريخي غير موجود." };
  if (source.order_status !== "fulfilled") {
    return { ok: false as const, message: "لا يمكن معاينة طلب غير مكتمل؛ تم عزله للمراجعة." };
  }
  if (!["eligible", "held", "payable", "paid"].includes(source.allocation_status)) {
    return { ok: false as const, message: "حالة سجل العمولة غير نهائية أو ملغاة؛ تم عزله للمراجعة." };
  }
  try {
    const preview = calculateCommissionRateRestatementPreview({
      allocationId: source.id,
      orderId: source.order_id,
      currency: source.currency,
      grossMinor: source.gross_minor,
      commissionMinor: source.commission_minor,
      commissionRateRuleVersion: source.commission_rate_rule_version,
      splitRuleVersion: source.rule_version,
    });
    return { ok: true as const, preview };
  } catch {
    return {
      ok: false as const,
      message: "هذا السجل لا يطابق مصدر العمولة التاريخي المعتمد للتسوية؛ تم إيقاف المعاينة للمراجعة.",
    };
  }
});

import { summarizeCommissionRestatementRowsByCurrency } from "../commerce/commission-restatement-batch-summary";

export const getOwnerCommissionRateRestatementBatchPreview = createServerFn({ method: "GET" }).validator(z.object({
  offset: z.number().int().min(0).max(1_000_000).default(0),
  limit: z.number().int().min(1).max(250).default(100),
}).default({ offset: 0, limit: 100 })).handler(async ({ data }) => {
  setPrivateNoStore();
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "معاينة التسوية التاريخية متاحة لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const count = await db.prepare(
    "SELECT COUNT(*) AS total_count FROM commission_allocations WHERE commission_rate_rule_version='commission-rate-v1-100bp'"
  ).first<{ total_count: number }>();
  if (!count || !Number.isSafeInteger(count.total_count) || count.total_count < 0) {
    return { ok: false as const, message: "تعذر تأكيد عدد سجلات العمولة التاريخية؛ أُوقفت المعاينة بدلاً من عرض بيانات ناقصة." };
  }
  const rows = await db.prepare(
    "SELECT a.id,a.order_id,a.currency,a.gross_minor,a.commission_minor,a.commission_rate_rule_version,a.rule_version,a.status AS allocation_status,o.status AS order_status,EXISTS(SELECT 1 FROM commission_rate_restatement_previews p WHERE p.source_allocation_id=a.id AND p.target_rate_rule_version='commission-rate-v2-250bp') AS already_previewed FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE a.commission_rate_rule_version='commission-rate-v1-100bp' ORDER BY a.created_at ASC,a.id ASC LIMIT ? OFFSET ?"
  ).bind(data.limit, data.offset).all<{
    id: string;
    order_id: string;
    currency: string;
    gross_minor: number;
    commission_minor: number;
    commission_rate_rule_version: string;
    rule_version: string;
    allocation_status: string;
    order_status: string;
    already_previewed: number;
  }>();
  if (rows.success !== true || !Array.isArray(rows.results)) {
    return { ok: false as const, message: "تعذر تأكيد قراءة سجلات العمولة التاريخية؛ أُوقفت المعاينة بدلاً من اعتبارها فارغة." };
  }
  const previewRows: Array<{
    allocationId: string;
    orderId: string;
    currency: string;
    grossMinor: number;
    sourceCommissionMinor: number;
    targetCommissionMinor: number;
    totalDeltaMinor: number;
    precisionProvenance: "legacy_unknown";
    alreadyPreviewed: boolean;
    components: ReturnType<typeof calculateCommissionRateRestatementPreview>["components"];
  }> = [];
  const quarantinedRows: Array<{
    allocationId: string;
    orderId: string;
    reason: "order_not_fulfilled" | "allocation_not_finalized" | "source_snapshot_mismatch";
  }> = [];
  const eligibleCurrencyRows: Array<{ currency: string; precisionProvenance: "legacy_unknown" }> = [];
  for (const row of rows.results) {
    if (row.order_status !== "fulfilled") {
      quarantinedRows.push({ allocationId: row.id, orderId: row.order_id, reason: "order_not_fulfilled" });
      continue;
    }
    if (!["eligible", "held", "payable", "paid"].includes(row.allocation_status)) {
      quarantinedRows.push({ allocationId: row.id, orderId: row.order_id, reason: "allocation_not_finalized" });
      continue;
    }
    try {
      const preview = calculateCommissionRateRestatementPreview({
        allocationId: row.id,
        orderId: row.order_id,
        currency: row.currency,
        grossMinor: row.gross_minor,
        commissionMinor: row.commission_minor,
        commissionRateRuleVersion: row.commission_rate_rule_version,
        splitRuleVersion: row.rule_version,
      });
      previewRows.push({
        allocationId: preview.sourceAllocationId,
        orderId: preview.sourceOrderId,
        currency: preview.currency,
        grossMinor: preview.grossMinor,
        sourceCommissionMinor: preview.sourceCommissionMinor,
        targetCommissionMinor: preview.targetCommissionMinor,
        totalDeltaMinor: preview.totalDeltaMinor,
        precisionProvenance: preview.precisionProvenance,
        alreadyPreviewed: row.already_previewed === 1,
        components: preview.components,
      });
      eligibleCurrencyRows.push({
        currency: preview.currency,
        precisionProvenance: preview.precisionProvenance,
      });
    } catch {
      quarantinedRows.push({ allocationId: row.id, orderId: row.order_id, reason: "source_snapshot_mismatch" });
    }
  }
  const pageRows = rows.results;
  return {
    ok: true as const,
    page: {
      offset: data.offset,
      limit: data.limit,
      returned: pageRows.length,
      totalHistoricalV1Allocations: count.total_count,
      hasMore: pageRows.length === data.limit,
      nextOffset: pageRows.length === data.limit ? data.offset + pageRows.length : null,
    },
    eligible: {
      count: previewRows.length,
      alreadyPreviewedCount: previewRows.filter((row) => row.alreadyPreviewed).length,
      byCurrency: summarizeCommissionRestatementRowsByCurrency(eligibleCurrencyRows),
      precisionProvenance: "legacy_unknown" as const,
      monetaryTotalsAvailable: false as const,
      monetaryTotalsUnavailableReason: "Historical source precision is legacy_unknown; minor units are not aggregated across currencies or assumed to share one verified exponent.",
    },
    quarantined: {
      count: quarantinedRows.length,
      rows: quarantinedRows,
    },
    rows: previewRows,
    financialBoundary: {
      buyerReceivableCreatedByPreviewMinor: "0",
      cashCollectedMinor: null,
      beneficiaryPayableCreatedByPreviewMinor: "0",
      cashCollectionState: "not_verified_not_counted" as const,
      writesPerformed: false as const,
      receivablePostingEnabled: false as const,
      collectionEnabled: false as const,
      settlementEnabled: false as const,
    },
  };
});

const uuid = () => crypto.randomUUID();

export const createOwnerCommissionRateRestatementPreview = createServerFn({ method: "POST" }).validator(z.object({
  allocationId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
  try {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "تسجيل معاينة التسوية التاريخية متاح لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const source = await db.prepare(
    "SELECT a.id,a.order_id,a.currency,a.gross_minor,a.commission_minor,a.commission_rate_rule_version,a.rule_version,a.status AS allocation_status,o.status AS order_status FROM commission_allocations a JOIN orders o ON o.id=a.order_id WHERE a.id=?"
  ).bind(data.allocationId).first<{
    id: string;
    order_id: string;
    currency: string;
    gross_minor: number;
    commission_minor: number;
    commission_rate_rule_version: string;
    rule_version: string;
    allocation_status: string;
    order_status: string;
  }>();
  if (!source) return { ok: false as const, message: "سجل العمولة التاريخي غير موجود." };
  if (source.order_status !== "fulfilled") {
    return { ok: false as const, message: "لا يمكن تسجيل معاينة لطلب غير مكتمل؛ تم عزله للمراجعة." };
  }
  if (!["eligible", "held", "payable", "paid"].includes(source.allocation_status)) {
    return { ok: false as const, message: "حالة سجل العمولة غير نهائية أو ملغاة؛ لا يمكن إنشاء معاينة له." };
  }
  let preview: ReturnType<typeof calculateCommissionRateRestatementPreview>;
  try {
    preview = calculateCommissionRateRestatementPreview({
      allocationId: source.id,
      orderId: source.order_id,
      currency: source.currency,
      grossMinor: source.gross_minor,
      commissionMinor: source.commission_minor,
      commissionRateRuleVersion: source.commission_rate_rule_version,
      splitRuleVersion: source.rule_version,
    });
  } catch {
    return { ok: false as const, message: "مصدر العمولة لا يطابق سجل 1% التاريخي المعتمد؛ لم تُسجل معاينة." };
  }
  const idempotencyKey = "commission-rate-restatement-preview:" + source.id + ":" + preview.targetRateRuleVersion;
  const existing = await db.prepare(
    "SELECT id,source_allocation_id,source_order_id,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor,precision_provenance FROM commission_rate_restatement_previews WHERE source_allocation_id=? AND target_rate_rule_version=?"
  ).bind(source.id, preview.targetRateRuleVersion).first<{
    id: string;
    source_allocation_id: string;
    source_order_id: string;
    currency: string;
    gross_minor: number;
    source_commission_minor: number;
    target_commission_minor: number;
    total_delta_minor: number;
    precision_provenance: "legacy_unknown";
  }>();
  if (existing) {
    const reconciliation = await db.prepare(
      "SELECT component_count,aggregate_source_minor,aggregate_target_minor,aggregate_delta_minor,reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE restatement_id=?"
    ).bind(existing.id).first<{
      component_count: number;
      aggregate_source_minor: number;
      aggregate_target_minor: number;
      aggregate_delta_minor: number;
      reconciliation_state: string;
    }>();
    if (existing.source_order_id !== source.order_id || existing.currency !== source.currency
      || existing.gross_minor !== source.gross_minor
      || existing.source_commission_minor !== source.commission_minor
      || existing.target_commission_minor !== preview.targetCommissionMinor
      || existing.total_delta_minor !== preview.totalDeltaMinor
      || existing.precision_provenance !== "legacy_unknown") {
      return {ok:false as const,message:"بيانات معاينة إعادة الاحتساب السابقة لا تطابق مصدر العمولة الحالي؛ أوقفنا إعادة استخدامها للمراجعة.",previewId:existing.id};
    }
    if (!reconciliation || reconciliation.reconciliation_state !== "balanced"
      || reconciliation.component_count !== preview.components.length
      || reconciliation.aggregate_source_minor !== preview.sourceCommissionMinor
      || reconciliation.aggregate_target_minor !== preview.targetCommissionMinor
      || reconciliation.aggregate_delta_minor !== preview.totalDeltaMinor) {
      return { ok: false as const, message: "توجد معاينة سابقة غير مكتملة أو غير متوازنة؛ يلزم فحص يدوي ولا يجوز استبدالها.", previewId: existing.id };
    }
    return {
      ok: true as const,
      created: false,
      previewId: existing.id,
      preview,
      reconciliation,
      financialBoundary: {
        previewLedgerWritesPerformed: false as const,
        financialWritesPerformed: false as const,
        buyerReceivableCreatedMinor: "0",
        cashCollectedMinor: null,
        beneficiaryPayableCreatedMinor: "0",
        receivablePostingEnabled: false as const,
        collectionEnabled: false as const,
        settlementEnabled: false as const,
      },
    };
  }

  let rateAllowed: boolean;
  try {
    const ip = requestIp();
    if (!ip) return {ok:false as const,message:"تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى."};
    const rateKey = await digestKey("owner-commission-restatement-preview:" + actor.id + ":" + ip);
    rateAllowed = await incrementRateLimit(db, rateKey) <= 10;
  } catch {
    return {ok:false as const,message:"تعذر تأكيد حد أمان معاينة إعادة احتساب العمولة؛ لم تُسجل معاينة."};
  }
  if (!rateAllowed) {
    return { ok: false as const, message: "تم تجاوز عدد معاينات إعادة احتساب العمولة التاريخية مؤقتًا. حاول بعد 15 دقيقة." };
  }

  let previewId: string;
  let statements: ReturnType<typeof db.prepare>[];
  try {
    previewId = uuid();
    statements = [
    db.prepare(
      "INSERT INTO commission_rate_restatement_previews (id,source_allocation_id,source_order_id,idempotency_key,source_rate_rule_version,target_rate_rule_version,source_split_rule_version,target_split_rule_version,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM commission_rate_restatement_previews WHERE source_allocation_id=? AND target_rate_rule_version=?) AND NOT EXISTS (SELECT 1 FROM commission_rate_restatement_previews WHERE idempotency_key=?)"
    ).bind(
      previewId,source.id,source.order_id,idempotencyKey,preview.sourceRateRuleVersion,
      preview.targetRateRuleVersion,preview.sourceSplitRuleVersion,preview.targetSplitRuleVersion,
      source.currency,source.gross_minor,preview.sourceCommissionMinor,preview.targetCommissionMinor,
      preview.totalDeltaMinor,source.id,preview.targetRateRuleVersion,idempotencyKey,
    ),
    ...preview.components.map((component) => db.prepare(
      "INSERT INTO commission_rate_restatement_preview_components (id,restatement_id,component_key,reconciliation_role,source_minor,target_minor,delta_minor) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM commission_rate_restatement_previews WHERE id=? AND idempotency_key=?)"
    ).bind(
      uuid(),previewId,component.componentKey,component.reconciliationRole,
      component.sourceMinor,component.targetMinor,component.deltaMinor,previewId,idempotencyKey,
    )),
    ];
  } catch {
    return {ok:false as const,message:"تعذر تجهيز معرفات وقيود معاينة العمولة؛ لم تُكتب أي معاينة."};
  }
  try {
    await db.batch(statements);
  } catch {
    // A concurrent request may have won the unique source/target key. Reconcile below.
  }
  const recorded = await db.prepare(
    "SELECT id,source_allocation_id,source_order_id,currency,gross_minor,source_commission_minor,target_commission_minor,total_delta_minor,precision_provenance FROM commission_rate_restatement_previews WHERE source_allocation_id=? AND target_rate_rule_version=?"
  ).bind(source.id,preview.targetRateRuleVersion).first<{
    id: string;
    source_allocation_id: string;
    source_order_id: string;
    currency: string;
    gross_minor: number;
    source_commission_minor: number;
    target_commission_minor: number;
    total_delta_minor: number;
    precision_provenance: "legacy_unknown";
  }>();
  if (!recorded || recorded.source_order_id !== source.order_id
    || recorded.currency !== source.currency || recorded.gross_minor !== source.gross_minor
    || recorded.source_commission_minor !== source.commission_minor
    || recorded.target_commission_minor !== preview.targetCommissionMinor
    || recorded.total_delta_minor !== preview.totalDeltaMinor
    || recorded.precision_provenance !== "legacy_unknown") {
    return { ok: false as const, message: "تعذر حفظ معاينة مطابقة لمصدر العمولة أو تأكيدها؛ لم تُنشأ أي مستحقات أو تحصيلات." };
  }
  const reconciliation = await db.prepare(
    "SELECT component_count,aggregate_source_minor,aggregate_target_minor,aggregate_delta_minor,reconciliation_state FROM commission_rate_restatement_preview_reconciliation WHERE restatement_id=?"
  ).bind(recorded.id).first<{
    component_count: number;
    aggregate_source_minor: number;
    aggregate_target_minor: number;
    aggregate_delta_minor: number;
    reconciliation_state: string;
  }>();
  if (!reconciliation || reconciliation.reconciliation_state !== "balanced") {
    return { ok: false as const, message: "تم العثور على سجل معاينة غير متوازن؛ تم إيقاف أي إجراء لاحق للمراجعة.", previewId: recorded.id };
  }
  return {
    ok: true as const,
    created: recorded.id === previewId,
    previewId: recorded.id,
    preview,
    reconciliation,
    financialBoundary: {
      previewLedgerWritesPerformed: recorded.id === previewId,
      financialWritesPerformed: false as const,
      buyerReceivableCreatedMinor: "0",
      cashCollectedMinor: null,
      beneficiaryPayableCreatedMinor: "0",
      receivablePostingEnabled: false as const,
      collectionEnabled: false as const,
      settlementEnabled: false as const,
    },
  };
  } catch {
    return {ok:false as const,message:"تعذر تأكيد معاينة إعادة احتساب العمولة؛ لم نعلن نجاح أي كتابة أو إجراء مالي."};
  }
});


export const getOwnerCommissionLedgerAudit = createServerFn({ method: "GET" }).validator(z.object({
  accountCode: z.enum([
    "commission_pending","swenetr_project","merchant_association","vertical_merchant","vertical_customer",
    "horizontal_merchant","budget_surplus","buyer_commission","seller_commission","commission_collected",
    "commission_refunded","commission_payable",
  ]).optional(),
  limit: z.number().int().min(1).max(500).optional(),
})).handler(async ({ data }) => {
  setPrivateNoStore();
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "دفتر العمولة الموحد متاح لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const limit = data.limit ?? 200;
  const entries = await db.prepare(`
    SELECT id,source_table,source_id,order_id,line_id,entry_kind,account_code,component,
      recipient_id,disposition,reason,unit_domain,currency,currency_minor_unit_precision,
      currency_definition_version_id,CAST(amount_minor AS TEXT) AS amount_minor,amount_tahawy,
      source_currency,source_currency_minor_unit_precision,source_currency_definition_version_id,
      CAST(source_amount_minor AS TEXT) AS source_amount_minor,direction,commission_policy_version,
      destination_policy_version,source_sha256,idempotency_key,created_at
    FROM commission_ledger_entries
    WHERE (? IS NULL OR account_code=?)
    ORDER BY created_at DESC,id DESC
    LIMIT ?
  `).bind(data.accountCode ?? null,data.accountCode ?? null,limit).all<{
    id:string;source_table:string;source_id:string;order_id:string|null;line_id:string|null;
    entry_kind:string;account_code:string;component:string;recipient_id:string|null;
    disposition:string;reason:string|null;unit_domain:"currency_minor"|"tahawy_units";
    currency:string|null;currency_minor_unit_precision:number|null;currency_definition_version_id:string|null;
    amount_minor:string|null;amount_tahawy:string|null;source_currency:string|null;
    source_currency_minor_unit_precision:number|null;source_currency_definition_version_id:string|null;
    source_amount_minor:string|null;direction:string;commission_policy_version:string|null;
    destination_policy_version:string|null;source_sha256:string|null;idempotency_key:string;created_at:string;
  }>();
  if (entries.success !== true || !Array.isArray(entries.results)) {
    return { ok: false as const, message: "تعذر تأكيد قراءة دفتر العمولات؛ لا يمكن عرض قائمة ناقصة باعتبارها دفترًا كاملاً." };
  }
  return {
    ok: true as const,
    sourceOfTruth: "commission_ledger_entries" as const,
    entries: entries.results,
    unitDomainsSeparated: true as const,
    fxApplied: false as const,
    settlementOrPayoutPerformed: false as const,
  };
});


/**
 * Owner-only, read-only reconciliation of V4 referral projections against the
 * immutable pending sources and their existing canonical journal memo entries.
 * This endpoint never promotes, posts, releases, settles, or pays funds.
 */
export const getOwnerPendingReferralV4CanonicalAudit = createServerFn({ method: "GET" })
  .validator(z.object({ orderId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    try {
      setPrivateNoStore();
      const actor = await currentUser();
      const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
      if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
        return { ok: false as const, message: "مطابقة دفتر إحالات V4 متاحة لصاحب المشروع فقط." };
      }
      const db = requireDb();
      const vaultRows = await db.prepare(`
        SELECT id,order_id,payload_sha256,commission_policy_version,destination_policy_version,
          currency,currency_minor_unit_precision,currency_definition_version_id,
          CAST(gross_minor AS TEXT) AS gross_minor
        FROM commission_pending_vault
        WHERE order_id=?
        LIMIT 2
      `).bind(data.orderId).all<{
        id:string;order_id:string;payload_sha256:string;commission_policy_version:string;
        destination_policy_version:string;currency:string;currency_minor_unit_precision:number;
        currency_definition_version_id:string;gross_minor:string;
      }>();
      if (vaultRows.success !== true || !Array.isArray(vaultRows.results) || vaultRows.results.length !== 1) {
        return { ok:false as const, reason:"commission_vault_missing_or_ambiguous" as const };
      }
      const vault = vaultRows.results[0];
      const [destinationCommitRows,currencyPlanRows,tahawyPlanRows,currencyV4Rows,
        currencyDestinationRows,nonReferralCurrencyRows,tahawyV4Rows,tahawySourceRows,
        nonReferralTahawyRows,currencyV4SurplusRows,tahawyV4SurplusRows,journalRows] = await Promise.all([
        db.prepare(`SELECT evidence_sha256 FROM commission_pending_destination_plan_commits
          WHERE vault_id=? AND order_id=? LIMIT 2`).bind(vault.id,vault.order_id).all<{evidence_sha256:string}>(),
        db.prepare(`SELECT p.plan_sha256,p.evidence_sha256,p.source_fulfillment_evidence_sha256,
            p.line_count,CAST(p.vertical_pool_minor AS TEXT) AS vertical_pool_minor,
            CAST(p.horizontal_pool_minor AS TEXT) AS horizontal_pool_minor,
            c.plan_sha256 AS committed_plan_sha256,c.evidence_sha256 AS committed_evidence_sha256,
            c.line_count AS committed_line_count,
            CAST(c.vertical_pool_minor AS TEXT) AS committed_vertical_pool,
            CAST(c.horizontal_pool_minor AS TEXT) AS committed_horizontal_pool
          FROM commission_pending_referral_v4_plans p
          LEFT JOIN commission_pending_referral_v4_plan_commits c ON c.plan_id=p.id
            AND c.vault_id=p.vault_id AND c.order_id=p.order_id
          WHERE p.vault_id=? AND p.order_id=? LIMIT 2`).bind(vault.id,vault.order_id).all<{
            plan_sha256:string;evidence_sha256:string;source_fulfillment_evidence_sha256:string;
            line_count:number;vertical_pool_minor:string;horizontal_pool_minor:string;
            committed_plan_sha256:string|null;committed_evidence_sha256:string|null;committed_line_count:number|null;
            committed_vertical_pool:string|null;committed_horizontal_pool:string|null;
          }>(),
        db.prepare(`SELECT p.plan_sha256,p.evidence_sha256,p.source_fulfillment_evidence_sha256,
            p.line_count,p.vertical_pool_tahawy,p.horizontal_pool_tahawy,
            c.plan_sha256 AS committed_plan_sha256,c.evidence_sha256 AS committed_evidence_sha256,
            c.line_count AS committed_line_count,
            c.vertical_pool_tahawy AS committed_vertical_pool,
            c.horizontal_pool_tahawy AS committed_horizontal_pool
          FROM commission_pending_referral_v4_tahawy_plans p
          LEFT JOIN commission_pending_referral_v4_tahawy_plan_commits c ON c.plan_id=p.id
            AND c.vault_id=p.vault_id AND c.order_id=p.order_id
          WHERE p.vault_id=? AND p.order_id=? LIMIT 2`).bind(vault.id,vault.order_id).all<{
            plan_sha256:string;evidence_sha256:string;source_fulfillment_evidence_sha256:string;
            line_count:number;vertical_pool_tahawy:string;horizontal_pool_tahawy:string;
            committed_plan_sha256:string|null;committed_evidence_sha256:string|null;committed_line_count:number|null;
            committed_vertical_pool:string|null;committed_horizontal_pool:string|null;
          }>(),
        db.prepare(`SELECT id,vault_id,order_id,mechanism,subpath,recipient_id,disposition,
            disposition_reason,CAST(amount_minor AS TEXT) AS amount_minor,depth_from_root
          FROM commission_pending_referral_v4_lines
          WHERE vault_id=? AND order_id=? ORDER BY line_index`).bind(vault.id,vault.order_id)
          .all<{
            id:string;vault_id:string;order_id:string;mechanism:"vertical"|"horizontal";
            subpath:"vertical_merchant"|"vertical_customer"|"horizontal_merchant"|null;
            recipient_id:string|null;disposition:"reward"|"budget_surplus"|"held";
            disposition_reason:"eligible_beneficiary"|"verified_absent"|"fractional_remainder"|"evidence_unverified";
            amount_minor:string;depth_from_root:number|null;
          }>(),
        db.prepare(`SELECT id,vault_id,order_id,source_component,destination,recipient_id,
            disposition,reason,CAST(amount_minor AS TEXT) AS amount_minor,currency,
            currency_minor_unit_precision,currency_definition_version_id,depth_from_root,idempotency_key
          FROM commission_pending_destination_lines
          WHERE vault_id=? AND order_id=? AND source_component IN ('vertical','horizontal')
          ORDER BY id`).bind(vault.id,vault.order_id).all<{
            id:string;vault_id:string;order_id:string;source_component:"vertical"|"horizontal";
            destination:string;recipient_id:string|null;disposition:string;reason:string;
            amount_minor:string;currency:string;currency_minor_unit_precision:number;
            currency_definition_version_id:string;depth_from_root:number|null;idempotency_key:string;
          }>(),
        db.prepare(`SELECT id FROM commission_pending_destination_lines
          WHERE vault_id=? AND order_id=? AND source_component NOT IN ('vertical','horizontal')`)
          .bind(vault.id,vault.order_id).all<{id:string}>(),
        db.prepare(`SELECT id,vault_id,order_id,mechanism,subpath,recipient_id,disposition,
            disposition_reason,amount_tahawy,depth_from_root
          FROM commission_pending_referral_v4_tahawy_lines
          WHERE vault_id=? AND order_id=? ORDER BY line_index`).bind(vault.id,vault.order_id)
          .all<{
            id:string;vault_id:string;order_id:string;mechanism:"vertical"|"horizontal";
            subpath:"vertical_merchant"|"vertical_customer"|"horizontal_merchant"|null;
            recipient_id:string|null;disposition:"reward"|"budget_surplus"|"held";
            disposition_reason:"eligible_beneficiary"|"verified_absent"|"fractional_remainder"|"evidence_unverified";
            amount_tahawy:string;depth_from_root:number|null;
          }>(),
        db.prepare(`SELECT id,vault_id,order_id,component,destination,recipient_id,disposition,
            reason,amount_tahawy,depth_from_root,idempotency_key
          FROM commission_pending_tahawy_lines
          WHERE vault_id=? AND order_id=? AND component IN ('vertical','horizontal')
          ORDER BY line_index`).bind(vault.id,vault.order_id).all<{
            id:string;vault_id:string;order_id:string;component:"vertical"|"horizontal";
            destination:string;recipient_id:string|null;disposition:string;reason:string;
            amount_tahawy:string;depth_from_root:number|null;idempotency_key:string;
          }>(),
        db.prepare(`SELECT id FROM commission_pending_tahawy_lines
          WHERE vault_id=? AND order_id=? AND component NOT IN ('vertical','horizontal')`)
          .bind(vault.id,vault.order_id).all<{id:string}>(),
        db.prepare(`SELECT id FROM commission_pending_referral_v4_budget_surplus_entries
          WHERE vault_id=? AND order_id=?`)
          .bind(vault.id,vault.order_id).all<{id:string}>(),
        db.prepare(`SELECT id FROM commission_pending_referral_v4_tahawy_budget_surplus_entries
          WHERE vault_id=? AND order_id=?`)
          .bind(vault.id,vault.order_id).all<{id:string}>(),
        db.prepare(`SELECT id,source_table,source_id,order_id,line_id,entry_kind,account_code,
            component,recipient_id,disposition,reason,unit_domain,currency,
            currency_minor_unit_precision,currency_definition_version_id,
            CAST(amount_minor AS TEXT) AS amount_minor,amount_tahawy,direction,
            commission_policy_version,destination_policy_version,source_sha256,source_currency,
            source_currency_minor_unit_precision,source_currency_definition_version_id,
            CAST(source_amount_minor AS TEXT) AS source_amount_minor,idempotency_key
          FROM commission_ledger_entries AS entry
          WHERE entry.order_id=?
            OR EXISTS (
              SELECT 1
              FROM (
                SELECT id AS source_id,id AS line_id
                FROM commission_pending_destination_lines
                WHERE vault_id=? AND order_id=?
                UNION
                SELECT vault_id || ':tahawy:line:' || id AS source_id,id AS line_id
                FROM commission_pending_tahawy_lines
                WHERE vault_id=? AND order_id=?
                UNION
                SELECT id AS source_id,id AS line_id
                FROM commission_pending_tahawy_lines
                WHERE vault_id=? AND order_id=?
                UNION
                SELECT id AS source_id,id AS line_id
                FROM commission_pending_referral_v4_lines
                WHERE vault_id=? AND order_id=?
                UNION
                SELECT id AS source_id,id AS line_id
                FROM commission_pending_referral_v4_tahawy_lines
                WHERE vault_id=? AND order_id=?
                UNION
                SELECT id AS source_id,id AS line_id
                FROM commission_pending_referral_v4_budget_surplus_entries
                WHERE vault_id=? AND order_id=?
                UNION
                SELECT id AS source_id,id AS line_id
                FROM commission_pending_referral_v4_tahawy_budget_surplus_entries
                WHERE vault_id=? AND order_id=?
              ) AS source_identity
              WHERE entry.source_id=source_identity.source_id
                 OR entry.line_id=source_identity.line_id
            )
            OR EXISTS (
              SELECT 1
              FROM (
                SELECT 'commission_pending_referral_v4_lines' AS source_table
                FROM commission_pending_referral_v4_lines
                WHERE vault_id=? AND order_id=?
                UNION
                SELECT 'commission_pending_referral_v4_tahawy_lines' AS source_table
                FROM commission_pending_referral_v4_tahawy_lines
                WHERE vault_id=? AND order_id=?
                UNION
                SELECT 'commission_pending_referral_v4_budget_surplus_entries' AS source_table
                FROM commission_pending_referral_v4_budget_surplus_entries
                WHERE vault_id=? AND order_id=?
                UNION
                SELECT 'commission_pending_referral_v4_tahawy_budget_surplus_entries' AS source_table
                FROM commission_pending_referral_v4_tahawy_budget_surplus_entries
                WHERE vault_id=? AND order_id=?
              ) AS v4_source_table
              WHERE entry.source_table=v4_source_table.source_table
            )
          ORDER BY entry.id`).bind(
            vault.order_id,
            vault.id,vault.order_id,
            vault.id,vault.order_id,
            vault.id,vault.order_id,
            vault.id,vault.order_id,
            vault.id,vault.order_id,
            vault.id,vault.order_id,
            vault.id,vault.order_id,
            vault.id,vault.order_id,
            vault.id,vault.order_id,
            vault.id,vault.order_id,
            vault.id,vault.order_id,
          ).all<{
            id:string;source_table:string;source_id:string;order_id:string|null;line_id:string|null;
            entry_kind:string;account_code:string;component:string;recipient_id:string|null;
            disposition:string;reason:string|null;unit_domain:"currency_minor"|"tahawy_units";
            currency:string|null;currency_minor_unit_precision:number|null;currency_definition_version_id:string|null;
            amount_minor:string|null;amount_tahawy:string|null;direction:string;
            commission_policy_version:string|null;destination_policy_version:string|null;source_sha256:string|null;
            source_currency:string|null;source_currency_minor_unit_precision:number|null;
            source_currency_definition_version_id:string|null;source_amount_minor:string|null;
            idempotency_key:string;
          }>(),
      ]);
      const readResults = [
        destinationCommitRows,currencyPlanRows,tahawyPlanRows,currencyV4Rows,
        currencyDestinationRows,nonReferralCurrencyRows,tahawyV4Rows,tahawySourceRows,
        nonReferralTahawyRows,currencyV4SurplusRows,tahawyV4SurplusRows,journalRows,
      ];
      if (readResults.some((result) => result.success !== true || !Array.isArray(result.results))) {
        return {
          ok:false as const,
          reason:"commission_audit_read_unconfirmed" as const,
          readOnly:true as const,
          settlementOrPayoutPerformed:false as const,
        };
      }
      const destinationCommits = destinationCommitRows.results;
      const currencyPlans = currencyPlanRows.results;
      const tahawyPlans = tahawyPlanRows.results;
      if (destinationCommits.length !== 1 || currencyPlans.length !== 1 || tahawyPlans.length !== 1) {
        return {
          ok:false as const,
          reason:"v4_plan_or_source_commit_missing_or_ambiguous" as const,
          counts:{
            destinationCommits:destinationCommits.length,
            currencyPlans:currencyPlans.length,
            tahawyPlans:tahawyPlans.length,
          },
          readOnly:true as const,
          settlementOrPayoutPerformed:false as const,
        };
      }
      const currencyPlan=currencyPlans[0], tahawyPlan=tahawyPlans[0];
      const result=auditPendingReferralV4CanonicalProjection({
        source:{
          vaultId:vault.id,orderId:vault.order_id,payloadSha256:vault.payload_sha256,
          commissionPolicyVersion:vault.commission_policy_version,
          destinationPolicyVersion:vault.destination_policy_version,currency:vault.currency,
          currencyMinorUnitPrecision:vault.currency_minor_unit_precision,
          currencyDefinitionVersionId:vault.currency_definition_version_id,
          grossMinor:vault.gross_minor,destinationEvidenceSha256:destinationCommits[0].evidence_sha256,
        },
        currencyPlan:{
          planSha256:currencyPlan.plan_sha256,committedPlanSha256:currencyPlan.committed_plan_sha256 ?? "",
          evidenceSha256:currencyPlan.evidence_sha256,committedEvidenceSha256:currencyPlan.committed_evidence_sha256 ?? "",
          sourceFulfillmentEvidenceSha256:currencyPlan.source_fulfillment_evidence_sha256,
          destinationEvidenceSha256:destinationCommits[0].evidence_sha256,
          lineCount:currencyPlan.line_count,committedLineCount:currencyPlan.committed_line_count ?? -1,
          verticalPool:currencyPlan.vertical_pool_minor,horizontalPool:currencyPlan.horizontal_pool_minor,
          committedVerticalPool:currencyPlan.committed_vertical_pool ?? "",
          committedHorizontalPool:currencyPlan.committed_horizontal_pool ?? "",
        },
        tahawyPlan:{
          planSha256:tahawyPlan.plan_sha256,committedPlanSha256:tahawyPlan.committed_plan_sha256 ?? "",
          evidenceSha256:tahawyPlan.evidence_sha256,committedEvidenceSha256:tahawyPlan.committed_evidence_sha256 ?? "",
          sourceFulfillmentEvidenceSha256:tahawyPlan.source_fulfillment_evidence_sha256,
          destinationEvidenceSha256:destinationCommits[0].evidence_sha256,
          lineCount:tahawyPlan.line_count,committedLineCount:tahawyPlan.committed_line_count ?? -1,
          verticalPool:tahawyPlan.vertical_pool_tahawy,horizontalPool:tahawyPlan.horizontal_pool_tahawy,
          committedVerticalPool:tahawyPlan.committed_vertical_pool ?? "",
          committedHorizontalPool:tahawyPlan.committed_horizontal_pool ?? "",
        },
        currencyV4Lines:currencyV4Rows.results,
        currencyDestinationLines:currencyDestinationRows.results,
        nonReferralCurrencySourceIds:nonReferralCurrencyRows.results.map(row => row.id),
        tahawyV4Lines:tahawyV4Rows.results,
        tahawySourceLines:tahawySourceRows.results,
        v4ProjectionSourceIds:[
          ...currencyV4Rows.results.map(row => row.id),
          ...tahawyV4Rows.results.map(row => row.id),
          ...currencyV4SurplusRows.results.map(row => row.id),
          ...tahawyV4SurplusRows.results.map(row => row.id),
        ],
        nonReferralTahawyJournalSourceIds:nonReferralTahawyRows.results.flatMap(row => [
          vault.id + ":tahawy:line:" + row.id,
          row.id,
        ]),
        journalEntries:journalRows.results,
      });
      return {
        ok:true as const,
        sourceOfTruth:"commission_ledger_entries" as const,
        audit:result,
        unitDomainsSeparated:true as const,
        readOnly:true as const,
        ledgerRowsInserted:false as const,
        reservesChanged:false as const,
        settlementOrPayoutPerformed:false as const,
      };
    } catch {
      return {
        ok:false as const,
        reason:"commission_audit_read_unconfirmed" as const,
        readOnly:true as const,
        settlementOrPayoutPerformed:false as const,
      };
    }
  });
