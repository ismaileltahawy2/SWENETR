import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { currentUser, requireDb } from "../server/identity-context.server";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { calculateCommissionRateRestatementPreview } from "../commerce/commission-restatement-preview";

export const getOwnerCommissionRateRestatementPreview = createServerFn({ method: "GET" }).validator(z.object({
  allocationId: z.string().trim().min(1).max(120),
})).handler(async ({ data }) => {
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
})).handler(async ({ data }) => {
  const actor = await currentUser();
  const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
  if (!actor || !canReadBudgetSurplus(actor.id, ownerId)) {
    return { ok: false as const, message: "معاينة التسوية التاريخية متاحة لصاحب المشروع فقط." };
  }
  const db = requireDb();
  const count = await db.prepare(
    "SELECT COUNT(*) AS total_count FROM commission_allocations WHERE commission_rate_rule_version='commission-rate-v1-100bp'"
  ).first<{ total_count: number }>();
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
  for (const row of rows.results ?? []) {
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
  const pageRows = rows.results ?? [];
  return {
    ok: true as const,
    page: {
      offset: data.offset,
      limit: data.limit,
      returned: pageRows.length,
      totalHistoricalV1Allocations: count?.total_count ?? 0,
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
    if (!reconciliation || reconciliation.reconciliation_state !== "balanced") {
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

  const previewId = uuid();
  const statements = [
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
  if (!recorded) {
    return { ok: false as const, message: "تعذر حفظ المعاينة أو تأكيدها؛ لم تُنشأ أي مستحقات أو تحصيلات." };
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
});


export const getOwnerCommissionLedgerAudit = createServerFn({ method: "GET" }).validator(z.object({
  accountCode: z.enum([
    "commission_pending","swenetr_project","merchant_association","vertical_merchant","vertical_customer",
    "horizontal_merchant","budget_surplus","buyer_commission","seller_commission","commission_collected",
    "commission_refunded","commission_payable","tahawy_units",
  ]).optional(),
  limit: z.number().int().min(1).max(500).optional(),
})).handler(async ({ data }) => {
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
  return {
    ok: true as const,
    sourceOfTruth: "commission_ledger_entries" as const,
    entries: entries.results ?? [],
    unitDomainsSeparated: true as const,
    fxApplied: false as const,
    settlementOrPayoutPerformed: false as const,
  };
});
