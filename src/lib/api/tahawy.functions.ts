import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { digestHex, digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { summarizeTahawyAggregationByCurrencyContext } from "../commerce/tahawy-aggregation";

const uuid = () => crypto.randomUUID();

export const getMyTahawyAggregationLedgerStatus = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  const actor = await currentUser();
  if (!actor) {
    return { ok: false as const, message: "سجّل الدخول لعرض سجل تجميع الطحاوي الخاص بك." };
  }
  const db = requireDb();
  const rows = await db.prepare(
    "SELECT entry_kind,route_choice,amount_tahawy,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context FROM tahawy_aggregation_book_entries WHERE account_user_id=? ORDER BY created_at,id"
  ).bind(actor.id).all<{
    entry_kind:"claim"|"reversal";
    route_choice:"swenetr_threshold"|"direct_live_currency";
    amount_tahawy:string;
    source_currency:string;
    source_minor_digits:number;
    source_fx_snapshot_id:string|null;
    source_fx_rule_version:string|null;
    source_fx_rate_source:string|null;
    source_fx_effective_at:string|null;
    source_fx_context:string|null;
  }>();
  const pendingCommission = await db.prepare(`
    SELECT e.id,e.order_id,e.component,e.account_code,e.disposition,e.reason,
      e.amount_tahawy,e.source_currency,e.source_currency_minor_unit_precision,
      e.source_currency_definition_version_id,e.source_amount_minor,e.created_at
    FROM commission_ledger_entries e
    JOIN commission_pending_tahawy_lines l ON l.id=e.line_id
    JOIN commission_pending_tahawy_plan_commits c ON c.vault_id=l.vault_id AND c.order_id=l.order_id
    JOIN commission_pending_vault v ON v.id=l.vault_id
    JOIN orders o ON o.id=e.order_id
    WHERE e.unit_domain='tahawy_units' AND e.recipient_id=?
      AND e.component IN ('vertical','horizontal')
      AND e.disposition='reward' AND v.state='policy_review' AND o.status='fulfilled'
    ORDER BY e.created_at,e.id
  `).bind(actor.id).all<{
    id:string;order_id:string;component:"vertical"|"horizontal";
    account_code:"vertical_merchant"|"vertical_customer"|"horizontal_merchant";
    disposition:"reward";reason:string;amount_tahawy:string;source_currency:string;
    source_currency_minor_unit_precision:number;source_currency_definition_version_id:string;
    source_amount_minor:string;created_at:string;
  }>();

  if (rows.success !== true || !Array.isArray(rows.results)
    || pendingCommission.success !== true || !Array.isArray(pendingCommission.results)) {
    return { ok: false as const, message: "تعذر تأكيد قراءة سجل TAHAWY أو مستحقات العمولة؛ أوقفنا عرض الأرصدة بدلاً من إظهار بيانات ناقصة." };
  }

  // Until FX-context-aware aggregation is implemented, never silently drop
  // persisted conversion provenance from the account's balance grouping.
  if (rows.results.some((row) =>
    row.source_fx_snapshot_id !== null
    || row.source_fx_rule_version !== null
    || row.source_fx_rate_source !== null
    || row.source_fx_effective_at !== null
    || row.source_fx_context !== null
  )) {
    return { ok: false as const, message: "يحتوي سجل التجميع على سياق تحويل عملة يحتاج إلى مراجعة قبل عرض الإجمالي." };
  }

  let currencyContexts;
  try {
    // Never add TAHAWY totals from different source currencies into one threshold.
    currencyContexts = summarizeTahawyAggregationByCurrencyContext(rows.results);
  } catch {
    // Fail closed if stored ledger facts are malformed or net to an impossible balance.
    return { ok: false as const, message: "تعذر التحقق من سجل الطحاوي. يلزم تدقيق السجل قبل عرض الرصيد." };
  }
  const pendingByCurrency = new Map<string,{sourceCurrency:string;sourceMinorDigits:number;currencyDefinitionVersionId:string;amount:bigint}>();
  for (const entry of pendingCommission.results) {
    const key = [entry.source_currency,entry.source_currency_minor_unit_precision,entry.source_currency_definition_version_id].join("|");
    const group = pendingByCurrency.get(key) ?? {
      sourceCurrency:entry.source_currency,sourceMinorDigits:entry.source_currency_minor_unit_precision,
      currencyDefinitionVersionId:entry.source_currency_definition_version_id,amount:0n,
    };
    group.amount += BigInt(entry.amount_tahawy);
    pendingByCurrency.set(key,group);
  }
  return {
    ok: true as const,
    pendingCommissionEntries: pendingCommission.results.map((entry) => ({
      ...entry,
      claimable: false as const,
      status: "pending_receipt_or_policy_review" as const,
    })),
    pendingCommissionContexts: [...pendingByCurrency.values()].map((group) => ({
      sourceCurrency:group.sourceCurrency,sourceMinorDigits:group.sourceMinorDigits,
      currencyDefinitionVersionId:group.currencyDefinitionVersionId,
      pendingTahawyTotal:group.amount.toString(),claimable:false as const,
    })),
    pendingCommissionClaimingEnabled: false as const,
    currencyContexts: currencyContexts.map(({ sourceCurrency, sourceMinorDigits, summary }) => ({
      sourceCurrency,
      sourceMinorDigits,
      eligibleTahawyTotal: summary.eligibleTahawyTotal.toString(),
      thresholdPathTahawy: summary.thresholdPathTahawy.toString(),
      // Provisional arithmetic only; never present it as an enabled threshold while denomination is unresolved.
      plannedSwenetrUnits: summary.plan.plannedSwenetrUnits.toString(),
      planningOnly: true as const,
      swenetrDenominationReconciled: false as const,
      tahawyRemainder: summary.plan.tahawyRemainder.toString(),
      // Fail closed operationally: the provisional ratio cannot unlock a user choice.
      choiceThresholdReached: false as const,
      recordedLiveCurrencyChoiceTahawy: summary.liveCurrencyChoiceTahawy.toString(),
    })),
    issuanceEnabled: false as const,
    liveCurrencySettlementEnabled: false as const,
    marketTradingEnabled: false as const,
  };
});


/**
 * Record an account holder's explicit TAHAWY aggregation route choice.
 * This is a ledger-choice record only: it never settles cash or issues SWENETR.
 * Source amount/currency and beneficiary are derived server-side, never trusted
 * from client-supplied financial fields.
 */

export const recordMyTahawyAggregationChoice = createServerFn({ method: "POST" })
  .validator(z.object({
    sourceEntitlementType: z.enum(["referral_tree_reward", "referral_v3_settlement_line", "referral_v3_tahawy_only_settlement_line"]),
    sourceEntitlementId: z.string().trim().min(1).max(512),
    routeChoice: z.enum(["swenetr_threshold", "direct_live_currency"]),
    idempotencyKey: z.string().trim().min(8).max(180).regex(/^[A-Za-z0-9:_-]+$/),
  }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    try {
    const actor = await currentUser();
    if (!actor) {
      return { ok: false as const, message: "سجّل الدخول أولًا لتسجيل اختيار تجميع الطحاوي." };
    }

    // The current schema stores one route per source claim, but the approved
    // live-wallet option is a single threshold-level decision over the accumulated
    // balance. Do not misrepresent a per-source row as authorization to settle cash.
    if (data.routeChoice === "direct_live_currency") {
      return { ok: false as const, message: "اختيار التحويل إلى المحفظة النقدية يتطلب سجل قرار مستقلًا عند بلوغ العتبة؛ لم يُسجل أي اختيار أو تحويل." };
    }

    const db = requireDb();
    const existing = await db.prepare(
      "SELECT id,account_user_id,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_currency,source_minor_digits,idempotency_key FROM tahawy_aggregation_book_entries b WHERE b.idempotency_key=? AND b.entry_kind='claim' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries reversal WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=b.id) AND (b.source_entitlement_type <> 'referral_v3_tahawy_only_settlement_line' OR NOT EXISTS (SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id JOIN commission_reserves cr ON cr.allocation_id=s.allocation_id AND cr.bucket_key='referral' WHERE l.id=b.source_entitlement_id)) LIMIT 1"
    ).bind(data.idempotencyKey).first<{
      id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
      source_entitlement_id:string; amount_tahawy:string; source_currency:string;
      source_minor_digits:number; idempotency_key:string;
    }>();

    if (existing) {
      const sameRequest = existing.account_user_id === actor.id
        && existing.route_choice === data.routeChoice
        && existing.source_entitlement_type === data.sourceEntitlementType
        && existing.source_entitlement_id === data.sourceEntitlementId;
      if (!sameRequest) {
        return { ok: false as const, message: "مفتاح التكرار مستخدم لطلب مختلف؛ تم رفض التغيير." };
      }
      return { ok: true as const, repeated: true as const, entryId: existing.id,
        routeChoice: existing.route_choice, amountTahawy: existing.amount_tahawy,
        sourceCurrency: existing.source_currency, sourceMinorDigits: existing.source_minor_digits,
        issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
    }

    let rateAllowed: boolean;
    try {
      const ip = requestIp();
      if (!ip) return {ok:false as const,message:"تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى."};
      const rateKey = await digestKey("tahawy-aggregation-choice:" + actor.id + ":" + ip);
      rateAllowed = await incrementRateLimit(db, rateKey) <= 20;
    } catch {
      return {ok:false as const,message:"تعذر تأكيد حد أمان اختيار تجميع TAHAWY؛ لم يُسجل أي اختيار."};
    }
    if (!rateAllowed) {
      return {ok:false as const,message:"تم تجاوز عدد اختيارات تجميع TAHAWY مؤقتًا. حاول بعد 15 دقيقة."};
    }

    // Association rewards remain in the independent Association ledger and cannot enter TAHAWY aggregation.
    type Source = { id:string; beneficiary_user_id:string; amount_tahawy:string; currency:string; status:string; amount_minor:string; order_status:string };
    let source: Source | null;
    if (data.sourceEntitlementType === "referral_tree_reward") {
      source = await db.prepare(
        "SELECT r.id,r.beneficiary_user_id,r.amount_tahawy,r.currency,r.status,CAST(r.amount_minor AS TEXT) AS amount_minor,o.status AS order_status FROM referral_tree_rewards r JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
      ).bind(data.sourceEntitlementId).first<Source>();
    } else if (data.sourceEntitlementType === "referral_v3_settlement_line") {
      // Cash-backed mixed-unit V3 reward lines require both their exact held
      // TAHAWY hold and the still-reserved cash referral pool.
      source = await db.prepare(
        "SELECT l.id,l.recipient_id AS beneficiary_user_id,l.amount_tahawy,s.currency,CASE WHEN l.disposition='reward' AND l.subpath IN ('vertical_merchant','vertical_customer','horizontal_merchant') AND s.status='committed' AND o.status='fulfilled' THEN 'held' ELSE 'not_held' END AS status,CAST(l.amount_minor AS TEXT) AS amount_minor,o.status AS order_status FROM commission_referral_v3_settlement_lines l JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id JOIN commission_reserves r ON r.id=s.reserve_id AND r.allocation_id=s.allocation_id AND r.bucket_key='referral' AND r.reason='held_for_review' AND r.status='reserved' AND r.amount_minor=s.vertical_source_pool_minor+s.horizontal_source_pool_minor JOIN orders o ON o.id=s.order_id WHERE l.id=? LIMIT 1"
      ).bind(data.sourceEntitlementId).first<Source>();
    } else {
      // TAHAWY-only V3 lines are backed by the independent immutable hold; they
      // intentionally have no cash reserve and carry a zero minor-unit source.
      source = await db.prepare(
        `SELECT l.id,l.recipient_id AS beneficiary_user_id,l.amount_tahawy,s.currency,CASE WHEN l.disposition='reward' AND s.status='committed' AND h.status='held' AND o.status='fulfilled' AND hl.amount_tahawy=CASE l.source_mechanism WHEN 'vertical' THEN h.vertical_source_pool_tahawy ELSE h.horizontal_source_pool_tahawy END THEN 'held' ELSE 'not_held' END AS status,'0' AS amount_minor,o.status AS order_status FROM commission_referral_v3_tahawy_only_settlement_lines l JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id JOIN commission_referral_v3_tahawy_hold_lines hl ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism JOIN orders o ON o.id=s.order_id WHERE l.id=?
          AND NOT EXISTS (
            SELECT 1 FROM commission_reserves cr
            WHERE cr.allocation_id=s.allocation_id AND cr.bucket_key='referral'
           ) LIMIT 1`
      ).bind(data.sourceEntitlementId).first<Source>();
    }

    if (!source || source.beneficiary_user_id !== actor.id
      || !/^[1-9][0-9]*$/.test(source.amount_tahawy)
      || !/^(0|[1-9][0-9]*)$/.test(source.amount_minor)
      || !/^[A-Z]{3}$/.test(source.currency)) {
      return { ok: false as const, message: "الاستحقاق غير موجود أو لا يتبع حسابك أو بياناته غير صالحة." };
    }
    // A held reward attached to a pending/accepted order is not a finalized entitlement.
    if (source.order_status !== "fulfilled") {
      return { ok: false as const, message: "لا يمكن اختيار مسار قبل اكتمال البيع وتأكيد الطلب؛ لم يُسجل أي اختيار." };
    }
    if (source.status !== "held") {
      return { ok: false as const, message: "لا يمكن تجميع الاستحقاق إلا وهو محجوز وغير مصروف؛ لم يُسجل أي اختيار." };
    }

    if (source.currency !== "EGP") {
      return { ok: false as const, message: "Currency precision provenance is not approved for this order; no aggregation choice was recorded." };
    }
    const sourceMinorDigits = 2;

    let entryId: string;
    try { entryId = uuid(); } catch {
      return {ok:false as const,message:"تعذر إنشاء معرف آمن لاختيار تجميع TAHAWY؛ لم يُسجل أي اختيار."};
    }
    const confirmedAt = new Date().toISOString();
    try {
      const result = await db.prepare(
        "INSERT INTO tahawy_aggregation_book_entries (id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id) VALUES (?,?,'claim',?,?,?,?,?,?,?,NULL,NULL,NULL,NULL,NULL,?,'tahawy-aggregation-choice-v1',?,NULL)"
      ).bind(
        entryId, actor.id, data.routeChoice, data.sourceEntitlementType, source.id,
        source.amount_tahawy, source.amount_minor, source.currency,
        sourceMinorDigits, confirmedAt, data.idempotencyKey,
      ).run();
      if (result.success !== true || Number(result.meta?.changes ?? 0) !== 1) {
        throw new Error("TAHAWY aggregation choice insert was not confirmed");
      }
    } catch {
      // Reconcile only an exact durable claim; an uncertain read is never success.
      let retry: {
        id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
        source_entitlement_id:string; amount_tahawy:string; source_currency:string;
        source_minor_digits:number; idempotency_key:string;
      } | null;
      try {
        retry = await db.prepare(
          "SELECT id,account_user_id,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_currency,source_minor_digits,idempotency_key FROM tahawy_aggregation_book_entries b WHERE b.idempotency_key=? AND b.entry_kind='claim' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries reversal WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=b.id) AND (b.source_entitlement_type <> 'referral_v3_tahawy_only_settlement_line' OR NOT EXISTS (SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id JOIN commission_reserves cr ON cr.allocation_id=s.allocation_id AND cr.bucket_key='referral' WHERE l.id=b.source_entitlement_id)) LIMIT 1"
        ).bind(data.idempotencyKey).first<{
          id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
          source_entitlement_id:string; amount_tahawy:string; source_currency:string;
          source_minor_digits:number; idempotency_key:string;
        }>();
      } catch {
        return {ok:false as const,message:"تعذر تأكيد نتيجة تسجيل اختيار تجميع TAHAWY؛ لا تكرر الطلب بمفتاح جديد قبل مراجعة دفتر التجميع."};
      }
      if (retry && retry.account_user_id === actor.id
        && retry.route_choice === data.routeChoice
        && retry.source_entitlement_type === data.sourceEntitlementType
        && retry.source_entitlement_id === data.sourceEntitlementId
        && retry.idempotency_key === data.idempotencyKey) {
        return { ok: true as const, repeated: true as const, entryId: retry.id,
          routeChoice: retry.route_choice, amountTahawy: retry.amount_tahawy,
          sourceCurrency: retry.source_currency, sourceMinorDigits: retry.source_minor_digits,
          issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
      }
      return { ok: false as const, message: "تعذر تسجيل الاختيار؛ ربما استُخدم الاستحقاق بالفعل أو حدث تعارض متزامن. لم تُنفذ أي تسوية." };
    }

    return { ok: true as const, repeated: false as const, entryId,
      routeChoice: data.routeChoice, amountTahawy: source.amount_tahawy,
      sourceCurrency: source.currency, sourceMinorDigits,
      issuanceEnabled: false as const, liveCurrencySettlementEnabled: false as const };
    } catch {
      return {ok:false as const,message:"تعذر تأكيد تسجيل اختيار تجميع TAHAWY؛ لم نعلن نجاح العملية أو تنفيذ أي تسوية."};
    }
  });



type TahawyV3CompensationSource = {
  claimId: string;
  sourceEntitlementType: "referral_v3_settlement_line" | "referral_v3_tahawy_only_settlement_line";
  sourceEntitlementId: string;
  beneficiaryUserId: string;
  sourceSettlementId: string;
  enrollmentId: string;
  reserveId: string | null;
  holdId: string;
  holdLineId: string;
  sourceMechanismMinor: "vertical" | "horizontal" | null;
  sourceMechanismTahawy: "vertical" | "horizontal";
  amountMinor: number;
  amountTahawy: string;
  sourceCurrency: string;
  sourceMinorDigits: number;
  snapshotJson: string;
  snapshotSha256: string;
};

async function loadTahawyV3CompensationSource(
  db: ReturnType<typeof requireDb>,
  claimEntryId: string,
  beneficiaryUserId: string,
): Promise<TahawyV3CompensationSource | null> {
  const cashBacked = await db.prepare(
    "SELECT b.id AS claim_id,b.account_user_id,b.route_choice,b.source_entitlement_type,b.source_entitlement_id,b.amount_tahawy AS claim_amount_tahawy,b.source_amount_minor AS claim_source_amount_minor,b.source_currency AS claim_source_currency,b.source_minor_digits AS claim_source_minor_digits,b.source_fx_snapshot_id,b.source_fx_rule_version,b.source_fx_rate_source,b.source_fx_effective_at,b.source_fx_context,b.choice_confirmed_at,b.choice_policy_version,b.idempotency_key AS claim_idempotency_key,l.id AS source_line_id,l.recipient_id AS beneficiary_user_id,l.disposition AS line_disposition,l.subpath AS line_subpath,l.amount_minor AS line_amount_minor,l.amount_tahawy AS line_amount_tahawy,l.source_mechanism_minor,l.source_mechanism_tahawy,l.effective_mechanism,s.id AS settlement_id,s.enrollment_id,s.reserve_id,s.allocation_id AS settlement_allocation_id,s.order_id AS settlement_order_id,s.evidence_snapshot_id AS settlement_evidence_snapshot_id,s.policy_version AS settlement_policy_version,s.prepared_by_user_id AS settlement_prepared_by_user_id,s.currency AS settlement_currency,s.status AS settlement_status,s.vertical_source_pool_minor,s.horizontal_source_pool_minor,s.vertical_source_pool_tahawy,s.horizontal_source_pool_tahawy,r.status AS reserve_status,r.amount_minor AS reserve_amount_minor,r.bucket_key AS reserve_bucket_key,r.reason AS reserve_reason,h.id AS hold_id,h.status AS hold_status,h.enrollment_id AS hold_enrollment_id,h.evidence_snapshot_id AS hold_evidence_snapshot_id,h.evidence_snapshot_sha256 AS hold_evidence_snapshot_sha256,h.allocation_id AS hold_allocation_id,h.order_id AS hold_order_id,hl.id AS hold_line_id,hl.source_mechanism AS hold_line_source_mechanism,hl.amount_tahawy AS hold_line_amount_tahawy,o.status AS order_status FROM tahawy_aggregation_book_entries b JOIN commission_referral_v3_settlement_lines l ON l.id=b.source_entitlement_id JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id JOIN commission_reserves r ON r.id=s.reserve_id AND r.allocation_id=s.allocation_id JOIN commission_referral_v3_tahawy_holds h ON h.id=s.tahawy_hold_id JOIN commission_referral_v3_tahawy_hold_lines hl ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism_tahawy JOIN orders o ON o.id=s.order_id WHERE b.id=? AND b.account_user_id=? AND b.entry_kind='claim' AND b.route_choice='swenetr_threshold' AND b.source_entitlement_type='referral_v3_settlement_line' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id) LIMIT 2"
  ).bind(claimEntryId, beneficiaryUserId).all<{
    claim_id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
    source_entitlement_id:string; claim_amount_tahawy:string; claim_source_amount_minor:string;
    claim_source_currency:string; claim_source_minor_digits:number;
    source_fx_snapshot_id:string|null; source_fx_rule_version:string|null;
    source_fx_rate_source:string|null; source_fx_effective_at:string|null; source_fx_context:string|null;
    choice_confirmed_at:string; choice_policy_version:string; claim_idempotency_key:string;
    source_line_id:string; beneficiary_user_id:string; line_disposition:string; line_subpath:string;
    line_amount_minor:number; line_amount_tahawy:string; source_mechanism_minor:string;
    source_mechanism_tahawy:string; effective_mechanism:string; settlement_id:string;
    enrollment_id:string; reserve_id:string; settlement_allocation_id:string; settlement_order_id:string;
     settlement_evidence_snapshot_id:string; settlement_policy_version:string;
     settlement_currency:string; settlement_status:string; settlement_prepared_by_user_id:string|null;
    vertical_source_pool_minor:number; horizontal_source_pool_minor:number;
    vertical_source_pool_tahawy:string; horizontal_source_pool_tahawy:string;
    reserve_status:string; reserve_amount_minor:number; reserve_bucket_key:string; reserve_reason:string;
    hold_id:string; hold_status:string; hold_enrollment_id:string; hold_evidence_snapshot_id:string;
    hold_evidence_snapshot_sha256:string; hold_allocation_id:string; hold_order_id:string;
    hold_line_id:string; hold_line_source_mechanism:string; hold_line_amount_tahawy:string;
    order_status:string;
  }>();
  if (cashBacked.results?.length === 1) {
    const row = cashBacked.results[0];
    const poolMinor = row.vertical_source_pool_minor + row.horizontal_source_pool_minor;
    const expectedHoldTahawy = row.source_mechanism_tahawy === "vertical"
      ? row.vertical_source_pool_tahawy : row.horizontal_source_pool_tahawy;
    if (!row || row.account_user_id !== beneficiaryUserId
      || row.beneficiary_user_id !== beneficiaryUserId
      || row.claim_id !== claimEntryId
      || row.source_entitlement_id !== row.source_line_id
      || row.claim_amount_tahawy !== row.line_amount_tahawy
      || row.claim_source_amount_minor !== String(row.line_amount_minor)
      || row.claim_source_currency !== row.settlement_currency
      || row.claim_source_minor_digits !== 2
      || row.settlement_currency !== "EGP"
      || !/^[1-9][0-9]*$/.test(row.line_amount_tahawy)
      || !Number.isSafeInteger(row.line_amount_minor) || row.line_amount_minor < 0
      || !Number.isSafeInteger(poolMinor) || poolMinor < 0
      || row.line_disposition !== "reward"
      || !["vertical_merchant","vertical_customer","horizontal_merchant"].includes(row.line_subpath)
      || !["vertical","horizontal"].includes(row.source_mechanism_minor)
      || !["vertical","horizontal"].includes(row.source_mechanism_tahawy)
      || !["vertical","horizontal"].includes(row.effective_mechanism)
      || row.settlement_status !== "committed"
      || row.reserve_status !== "reserved" || row.reserve_bucket_key !== "referral"
      || row.reserve_reason !== "held_for_review" || row.reserve_amount_minor !== poolMinor
      || row.hold_status !== "held" || row.hold_enrollment_id !== row.enrollment_id
      || row.hold_evidence_snapshot_id !== row.settlement_evidence_snapshot_id
      || row.hold_allocation_id !== row.settlement_allocation_id
      || row.hold_order_id !== row.settlement_order_id
      || row.hold_line_source_mechanism !== row.source_mechanism_tahawy
      || row.hold_line_amount_tahawy !== expectedHoldTahawy
      || row.order_status !== "fulfilled") return null;
    const snapshot = {
      version:"tahawy-v3-compensation-source-v1",
      claim:{
        id:row.claim_id,accountUserId:row.account_user_id,routeChoice:row.route_choice,
        sourceEntitlementType:row.source_entitlement_type,sourceEntitlementId:row.source_entitlement_id,
        amountTahawy:row.claim_amount_tahawy,sourceAmountMinor:row.claim_source_amount_minor,
        sourceCurrency:row.claim_source_currency,sourceMinorDigits:row.claim_source_minor_digits,
        sourceFxSnapshotId:row.source_fx_snapshot_id,sourceFxRuleVersion:row.source_fx_rule_version,
        sourceFxRateSource:row.source_fx_rate_source,sourceFxEffectiveAt:row.source_fx_effective_at,
        sourceFxContext:row.source_fx_context,choiceConfirmedAt:row.choice_confirmed_at,
        choicePolicyVersion:row.choice_policy_version,idempotencyKey:row.claim_idempotency_key,
      },
      source:{
        lineId:row.source_line_id,beneficiaryUserId:row.beneficiary_user_id,
        disposition:row.line_disposition,subpath:row.line_subpath,
        amountMinor:row.line_amount_minor,amountTahawy:row.line_amount_tahawy,
        sourceMechanismMinor:row.source_mechanism_minor,
        sourceMechanismTahawy:row.source_mechanism_tahawy,effectiveMechanism:row.effective_mechanism,
      },
      settlement:{
        id:row.settlement_id,enrollmentId:row.enrollment_id,reserveId:row.reserve_id,
        currency:row.settlement_currency,status:row.settlement_status,
        verticalSourcePoolMinor:row.vertical_source_pool_minor,
        horizontalSourcePoolMinor:row.horizontal_source_pool_minor,
        verticalSourcePoolTahawy:row.vertical_source_pool_tahawy,
        horizontalSourcePoolTahawy:row.horizontal_source_pool_tahawy,
        allocationId:row.settlement_allocation_id,orderId:row.settlement_order_id,
        evidenceSnapshotId:row.settlement_evidence_snapshot_id,policyVersion:row.settlement_policy_version,
        preparedByUserId:row.settlement_prepared_by_user_id,
      },
      reserve:{
        status:row.reserve_status,amountMinor:row.reserve_amount_minor,
        bucketKey:row.reserve_bucket_key,reason:row.reserve_reason,
      },
      hold:{
        id:row.hold_id,status:row.hold_status,enrollmentId:row.hold_enrollment_id,
        evidenceSnapshotId:row.hold_evidence_snapshot_id,
        evidenceSnapshotSha256:row.hold_evidence_snapshot_sha256,
        allocationId:row.hold_allocation_id,orderId:row.hold_order_id,
      },
      holdLine:{
        id:row.hold_line_id,sourceMechanism:row.hold_line_source_mechanism,
        amountTahawy:row.hold_line_amount_tahawy,
      },
      orderStatus:row.order_status,
    };
    const snapshotJson = JSON.stringify(snapshot);
    return {
      claimId:row.claim_id,sourceEntitlementType:"referral_v3_settlement_line",
      sourceEntitlementId:row.source_line_id,beneficiaryUserId:row.beneficiary_user_id,
      sourceSettlementId:row.settlement_id,enrollmentId:row.enrollment_id,reserveId:row.reserve_id,
      holdId:row.hold_id,holdLineId:row.hold_line_id,
      sourceMechanismMinor:row.source_mechanism_minor as "vertical"|"horizontal",
      sourceMechanismTahawy:row.source_mechanism_tahawy as "vertical"|"horizontal",
      amountMinor:row.line_amount_minor,amountTahawy:row.line_amount_tahawy,
      sourceCurrency:row.settlement_currency,sourceMinorDigits:2,
      snapshotJson,snapshotSha256:await digestHex(snapshotJson),
    };
  }
  if ((cashBacked.results?.length ?? 0) > 1) return null;

  const cashless = await db.prepare(
    "SELECT b.id AS claim_id,b.account_user_id,b.route_choice,b.source_entitlement_type,b.source_entitlement_id,b.amount_tahawy AS claim_amount_tahawy,b.source_amount_minor AS claim_source_amount_minor,b.source_currency AS claim_source_currency,b.source_minor_digits AS claim_source_minor_digits,b.source_fx_snapshot_id,b.source_fx_rule_version,b.source_fx_rate_source,b.source_fx_effective_at,b.source_fx_context,b.choice_confirmed_at,b.choice_policy_version,b.idempotency_key AS claim_idempotency_key,l.id AS source_line_id,l.recipient_id AS beneficiary_user_id,l.disposition AS line_disposition,l.subpath AS line_subpath,l.amount_tahawy AS line_amount_tahawy,l.source_mechanism,l.effective_mechanism,s.id AS settlement_id,s.enrollment_id,s.hold_id,s.allocation_id AS settlement_allocation_id,s.order_id AS settlement_order_id,s.evidence_snapshot_id AS settlement_evidence_snapshot_id,s.policy_version AS settlement_policy_version,s.prepared_by_user_id AS settlement_prepared_by_user_id,s.currency AS settlement_currency,s.status AS settlement_status,s.vertical_source_pool_tahawy,s.horizontal_source_pool_tahawy,h.status AS hold_status,h.enrollment_id AS hold_enrollment_id,h.evidence_snapshot_id AS hold_evidence_snapshot_id,h.evidence_snapshot_sha256 AS hold_evidence_snapshot_sha256,h.allocation_id AS hold_allocation_id,h.order_id AS hold_order_id,hl.id AS hold_line_id,hl.source_mechanism AS hold_line_source_mechanism,hl.amount_tahawy AS hold_line_amount_tahawy,o.status AS order_status FROM tahawy_aggregation_book_entries b JOIN commission_referral_v3_tahawy_only_settlement_lines l ON l.id=b.source_entitlement_id JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id JOIN commission_referral_v3_tahawy_hold_lines hl ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism JOIN orders o ON o.id=s.order_id WHERE b.id=? AND b.account_user_id=? AND b.entry_kind='claim' AND b.route_choice='swenetr_threshold' AND b.source_entitlement_type='referral_v3_tahawy_only_settlement_line' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id) AND NOT EXISTS (SELECT 1 FROM commission_reserves cr WHERE cr.allocation_id=s.allocation_id AND cr.bucket_key='referral') LIMIT 2"
  ).bind(claimEntryId, beneficiaryUserId).all<{
    claim_id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
    source_entitlement_id:string; claim_amount_tahawy:string; claim_source_amount_minor:string;
    claim_source_currency:string; claim_source_minor_digits:number;
    source_fx_snapshot_id:string|null; source_fx_rule_version:string|null;
    source_fx_rate_source:string|null; source_fx_effective_at:string|null; source_fx_context:string|null;
    choice_confirmed_at:string; choice_policy_version:string; claim_idempotency_key:string;
    source_line_id:string; beneficiary_user_id:string; line_disposition:string; line_subpath:string;
    line_amount_tahawy:string; source_mechanism:string; effective_mechanism:string;
    settlement_id:string; enrollment_id:string; hold_id:string; settlement_allocation_id:string;
    settlement_order_id:string; settlement_evidence_snapshot_id:string; settlement_policy_version:string;
     settlement_currency:string; settlement_status:string; settlement_prepared_by_user_id:string|null; vertical_source_pool_tahawy:string; horizontal_source_pool_tahawy:string;
    hold_status:string; hold_enrollment_id:string; hold_evidence_snapshot_id:string;
    hold_evidence_snapshot_sha256:string; hold_allocation_id:string; hold_order_id:string;
    hold_line_id:string; hold_line_source_mechanism:string; hold_line_amount_tahawy:string;
    order_status:string;
  }>();
  if (cashless.results?.length !== 1) return null;
  const row = cashless.results[0];
  const expectedHoldTahawy = row.source_mechanism === "vertical"
    ? row.vertical_source_pool_tahawy : row.horizontal_source_pool_tahawy;
  if (!row || row.account_user_id !== beneficiaryUserId
    || row.beneficiary_user_id !== beneficiaryUserId
    || row.claim_id !== claimEntryId
    || row.source_entitlement_id !== row.source_line_id
    || row.claim_amount_tahawy !== row.line_amount_tahawy
    || row.claim_source_amount_minor !== "0"
    || row.claim_source_currency !== row.settlement_currency
    || row.claim_source_minor_digits !== 2
    || row.settlement_currency !== "EGP"
    || !/^[1-9][0-9]*$/.test(row.line_amount_tahawy)
    || row.line_disposition !== "reward"
    || !["vertical_merchant","vertical_customer","horizontal_merchant"].includes(row.line_subpath)
    || !["vertical","horizontal"].includes(row.source_mechanism)
    || !["vertical","horizontal"].includes(row.effective_mechanism)
    || row.settlement_status !== "committed"
    || row.hold_status !== "held" || row.hold_enrollment_id !== row.enrollment_id
    || row.hold_evidence_snapshot_id !== row.settlement_evidence_snapshot_id
    || row.hold_allocation_id !== row.settlement_allocation_id
    || row.hold_order_id !== row.settlement_order_id
    || row.hold_line_source_mechanism !== row.source_mechanism
    || row.hold_line_amount_tahawy !== expectedHoldTahawy
    || row.order_status !== "fulfilled") return null;
  const snapshot = {
    version:"tahawy-v3-compensation-source-v1",
    claim:{
      id:row.claim_id,accountUserId:row.account_user_id,routeChoice:row.route_choice,
      sourceEntitlementType:row.source_entitlement_type,sourceEntitlementId:row.source_entitlement_id,
      amountTahawy:row.claim_amount_tahawy,sourceAmountMinor:row.claim_source_amount_minor,
      sourceCurrency:row.claim_source_currency,sourceMinorDigits:row.claim_source_minor_digits,
      sourceFxSnapshotId:row.source_fx_snapshot_id,sourceFxRuleVersion:row.source_fx_rule_version,
      sourceFxRateSource:row.source_fx_rate_source,sourceFxEffectiveAt:row.source_fx_effective_at,
      sourceFxContext:row.source_fx_context,choiceConfirmedAt:row.choice_confirmed_at,
      choicePolicyVersion:row.choice_policy_version,idempotencyKey:row.claim_idempotency_key,
    },
    source:{
      lineId:row.source_line_id,beneficiaryUserId:row.beneficiary_user_id,
      disposition:row.line_disposition,subpath:row.line_subpath,amountMinor:0,
      amountTahawy:row.line_amount_tahawy,sourceMechanismMinor:null,
      sourceMechanismTahawy:row.source_mechanism,effectiveMechanism:row.effective_mechanism,
    },
    settlement:{
      id:row.settlement_id,enrollmentId:row.enrollment_id,currency:row.settlement_currency,
      status:row.settlement_status,verticalSourcePoolTahawy:row.vertical_source_pool_tahawy,
      horizontalSourcePoolTahawy:row.horizontal_source_pool_tahawy,
      allocationId:row.settlement_allocation_id,orderId:row.settlement_order_id,
      evidenceSnapshotId:row.settlement_evidence_snapshot_id,policyVersion:row.settlement_policy_version,
      preparedByUserId:row.settlement_prepared_by_user_id,
    },
    hold:{
      id:row.hold_id,status:row.hold_status,enrollmentId:row.hold_enrollment_id,
      evidenceSnapshotId:row.hold_evidence_snapshot_id,
      evidenceSnapshotSha256:row.hold_evidence_snapshot_sha256,
      allocationId:row.hold_allocation_id,orderId:row.hold_order_id,
    },
    holdLine:{
      id:row.hold_line_id,sourceMechanism:row.hold_line_source_mechanism,
      amountTahawy:row.hold_line_amount_tahawy,
    },
    orderStatus:row.order_status,
  };
  const snapshotJson = JSON.stringify(snapshot);
  return {
    claimId:row.claim_id,sourceEntitlementType:"referral_v3_tahawy_only_settlement_line",
    sourceEntitlementId:row.source_line_id,beneficiaryUserId:row.beneficiary_user_id,
    sourceSettlementId:row.settlement_id,enrollmentId:row.enrollment_id,reserveId:null,
    holdId:row.hold_id,holdLineId:row.hold_line_id,sourceMechanismMinor:null,
    sourceMechanismTahawy:row.source_mechanism as "vertical"|"horizontal",
    amountMinor:0,amountTahawy:row.line_amount_tahawy,sourceCurrency:row.settlement_currency,
    sourceMinorDigits:2,snapshotJson,snapshotSha256:await digestHex(snapshotJson),
  };
}

export const getOwnerTahawyAggregationCompensationQueue = createServerFn({ method: "GET" })
  .validator(z.object({ limit:z.number().int().min(1).max(100).default(50) }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    const actor=await currentUser();
    const ownerId=bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id,ownerId)) {
      return {ok:false as const,message:"قائمة مراجعة تعويضات TAHAWY متاحة لصاحب المشروع فقط."};
    }
    const db=requireDb();
    const rows=await db.prepare(
      "SELECT c.id,c.claim_entry_id,c.source_entitlement_type,c.source_entitlement_id,c.beneficiary_user_id,c.source_settlement_id,c.enrollment_id,c.reserve_id,c.hold_id,c.hold_line_id,c.amount_minor,c.amount_tahawy,c.source_currency,c.source_minor_digits,c.source_mechanism_minor,c.source_mechanism_tahawy,c.reason_code,c.evidence_snapshot_json,c.evidence_snapshot_sha256,c.created_at FROM tahawy_aggregation_compensation_cases c JOIN tahawy_aggregation_compensation_case_events opened ON opened.case_id=c.id AND opened.sequence=1 AND opened.event_type='opened' WHERE NOT EXISTS (SELECT 1 FROM tahawy_aggregation_compensation_approvals a WHERE a.case_id=c.id) AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_compensation_case_events e WHERE e.case_id=c.id AND e.event_type IN ('approved','completed','rejected')) ORDER BY c.created_at ASC,c.id ASC LIMIT ?"
    ).bind(data.limit).all<{
      id:string;claim_entry_id:string;source_entitlement_type:string;source_entitlement_id:string;
      beneficiary_user_id:string;source_settlement_id:string;enrollment_id:string;reserve_id:string|null;hold_id:string;hold_line_id:string;amount_minor:number;
      amount_tahawy:string;source_currency:string;source_minor_digits:number;
      source_mechanism_minor:string|null;source_mechanism_tahawy:string;reason_code:string;
      evidence_snapshot_json:string;evidence_snapshot_sha256:string;created_at:string;
    }>();
    if (rows.success !== true || !Array.isArray(rows.results)) {
      return {ok:false as const,message:"تعذر تأكيد قراءة حالات تعويض TAHAWY؛ أوقفنا قائمة المراجعة بدلاً من اعتبارها فارغة."};
    }
    const cases: Array<{
      id:string;claimEntryId:string;sourceEntitlementType:string;sourceEntitlementId:string;
      beneficiaryUserId:string;sourceSettlementId:string;enrollmentId:string;reserveId:string|null;holdId:string;holdLineId:string;amountMinor:string;
      amountTahawy:string;sourceCurrency:string;sourceMinorDigits:number;
      sourceMechanismMinor:string|null;sourceMechanismTahawy:string;reasonCode:string;
      settlementPreparedByUserId:string|null;evidenceSnapshotSha256:string;createdAt:string;
    }> = [];
    for (const row of rows.results) {
      const current=await loadTahawyV3CompensationSource(db,row.claim_entry_id,row.beneficiary_user_id);
      if (!current || current.snapshotJson!==row.evidence_snapshot_json
        || current.snapshotSha256!==row.evidence_snapshot_sha256
        || current.sourceEntitlementType!==row.source_entitlement_type
        || current.sourceEntitlementId!==row.source_entitlement_id
        || current.sourceSettlementId!==row.source_settlement_id
        || current.enrollmentId!==row.enrollment_id
        || current.reserveId!==row.reserve_id
        || current.holdId!==row.hold_id || current.holdLineId!==row.hold_line_id
        || current.amountMinor!==row.amount_minor || current.amountTahawy!==row.amount_tahawy
        || current.sourceCurrency!==row.source_currency
        || current.sourceMinorDigits!==row.source_minor_digits
        || current.sourceMechanismMinor!==row.source_mechanism_minor
        || current.sourceMechanismTahawy!==row.source_mechanism_tahawy) {
        return {ok:false as const,message:"توجد حالة تعويض لا تطابق لقطة المصدر الحالية؛ أُوقفت القائمة للمراجعة ولا يمكن اعتمادها."};
      }
      const snapshot=JSON.parse(current.snapshotJson) as {
        settlement?:{preparedByUserId?:string|null};
      };
      cases.push({
        id:row.id,claimEntryId:row.claim_entry_id,sourceEntitlementType:row.source_entitlement_type,
        sourceEntitlementId:row.source_entitlement_id,beneficiaryUserId:row.beneficiary_user_id,
        sourceSettlementId:row.source_settlement_id,enrollmentId:row.enrollment_id,
        reserveId:row.reserve_id,holdId:row.hold_id,holdLineId:row.hold_line_id,
        amountMinor:String(row.amount_minor),amountTahawy:row.amount_tahawy,
        sourceCurrency:row.source_currency,sourceMinorDigits:row.source_minor_digits,
        sourceMechanismMinor:row.source_mechanism_minor,sourceMechanismTahawy:row.source_mechanism_tahawy,
        reasonCode:row.reason_code,settlementPreparedByUserId:snapshot.settlement?.preparedByUserId??null,
        evidenceSnapshotSha256:row.evidence_snapshot_sha256,createdAt:row.created_at,
      });
    }
    return {ok:true as const,cases,limit:data.limit,reviewOnly:true as const,
      financialBoundary:{reversalCreated:false as const,returnPosted:false as const,payoutEnabled:false as const,
        liveCurrencyMoved:false as const,swenetrIssuanceEnabled:false as const}};
  });

export const requestMyTahawyAggregationCompensation = createServerFn({ method: "POST" })
  .validator(z.object({
    claimEntryId:z.string().trim().min(1).max(180),
    reasonCode:z.enum(["user_requested","incorrect_route_choice","source_data_correction","other"]),
    idempotencyKey:z.string().trim().min(8).max(180).regex(/^[A-Za-z0-9:_-]+$/),
  }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actor = await currentUser();
    if (!actor) return { ok:false as const, message:"سجّل الدخول أولًا لطلب مراجعة اختيار تجميع الطحاوي." };
    const ownerId = bindings().SWENETR_OWNER_USER_ID?.trim();
    if (ownerId && actor.id === ownerId) {
      return { ok:false as const, message:"لا يمكن لصاحب المشروع اعتماد طلب تعويض أنشأه بنفسه." };
    }
    const db = requireDb();
    const existing = await db.prepare(
      "SELECT id,claim_entry_id,requester_user_id,reason_code,evidence_snapshot_sha256,idempotency_key FROM tahawy_aggregation_compensation_cases c WHERE (claim_entry_id=? OR idempotency_key=?) AND EXISTS (SELECT 1 FROM tahawy_aggregation_compensation_case_events e WHERE e.case_id=c.id AND e.sequence=1 AND e.event_type='opened' AND e.actor_user_id=c.requester_user_id) LIMIT 2"
    ).bind(data.claimEntryId,data.idempotencyKey).all<{
      id:string;claim_entry_id:string;requester_user_id:string;reason_code:string;
      evidence_snapshot_sha256:string;idempotency_key:string;
    }>();
    if (existing.success !== true || !Array.isArray(existing.results)) {
      return {ok:false as const,message:"تعذر تأكيد قراءة طلبات التعويض السابقة؛ أوقفنا إنشاء طلب جديد."};
    }
    if (existing.results.length>0) {
      const row=existing.results?.[0];
      if (existing.results?.length===1 && row?.claim_entry_id===data.claimEntryId
        && row.requester_user_id===actor.id && row.reason_code===data.reasonCode
        && row.idempotency_key===data.idempotencyKey) {
        return {ok:true as const,repeated:true as const,caseId:row.id,
          evidenceSnapshotSha256:row.evidence_snapshot_sha256,reviewPending:true as const};
      }
      return {ok:false as const,message:"يوجد طلب تعويض سابق لهذا الاستحقاق أو تعارض في مفتاح التكرار."};
    }
    let rateAllowed: boolean;
    try {
      const ip = requestIp();
      if (!ip) return {ok:false as const,message:"تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى."};
      const rateKey = await digestKey("tahawy-compensation-request:" + actor.id + ":" + ip);
      rateAllowed = await incrementRateLimit(db, rateKey) <= 10;
    } catch {
      return {ok:false as const,message:"تعذر تأكيد حد أمان طلب تعويض TAHAWY؛ لم يُنشأ طلب."};
    }
    if (!rateAllowed) {
      return {ok:false as const,message:"تم تجاوز عدد طلبات مراجعة TAHAWY مؤقتًا. حاول بعد 15 دقيقة."};
    }
    const source=await loadTahawyV3CompensationSource(db,data.claimEntryId,actor.id);
    if (!source) return {ok:false as const,message:"الاختيار غير مؤهل للتعويض أو لم تعد بيانات مصدره مطابقة؛ لم يُجرَ أي تعديل مالي."};
    let caseId: string;
    let eventId: string;
    try {
      caseId=uuid();
      eventId=uuid();
    } catch {
      return {ok:false as const,message:"تعذر إنشاء معرفات آمنة لطلب تعويض TAHAWY؛ لم يُنشأ طلب."};
    }
    const statements=[
      db.prepare("INSERT INTO tahawy_aggregation_compensation_cases(id,claim_entry_id,source_entitlement_type,source_entitlement_id,beneficiary_user_id,requester_user_id,source_settlement_id,enrollment_id,reserve_id,hold_id,hold_line_id,source_mechanism_minor,source_mechanism_tahawy,amount_minor,amount_tahawy,source_currency,source_minor_digits,reason_code,evidence_snapshot_json,evidence_snapshot_sha256,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(caseId,source.claimId,source.sourceEntitlementType,source.sourceEntitlementId,
          source.beneficiaryUserId,actor.id,source.sourceSettlementId,source.enrollmentId,
          source.reserveId,source.holdId,source.holdLineId,source.sourceMechanismMinor,
          source.sourceMechanismTahawy,source.amountMinor,source.amountTahawy,
          source.sourceCurrency,source.sourceMinorDigits,data.reasonCode,
          source.snapshotJson,source.snapshotSha256,data.idempotencyKey),
      db.prepare("INSERT INTO tahawy_aggregation_compensation_case_events(id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key) VALUES (?, ?,1,'opened',?,?,?)")
        .bind(eventId,caseId,actor.id,JSON.stringify({reasonCode:data.reasonCode,evidenceSnapshotSha256:source.snapshotSha256}),
          "tahawy-compensation-case-opened:"+caseId),
    ];
    try {
      const results = await db.batch(statements);
      if (!Array.isArray(results) || results.length !== 2
        || results.some(result => result.success !== true)
        || Number(results[0]?.meta?.changes ?? 0) !== 1
        || Number(results[1]?.meta?.changes ?? 0) !== 1) {
        throw new Error("TAHAWY compensation request batch was not fully confirmed");
      }
      return {ok:true as const,repeated:false as const,caseId,
        evidenceSnapshotSha256:source.snapshotSha256,reviewPending:true as const,
        financialBoundary:{reversalCreated:false as const,returnPosted:false as const,payoutEnabled:false as const,liveCurrencyMoved:false as const}};
    } catch {
      let retry: {success:boolean;results?:Array<{id:string;claim_entry_id:string;requester_user_id:string;reason_code:string;evidence_snapshot_sha256:string;idempotency_key:string}>};
      try {
        retry=await db.prepare(
          "SELECT id,claim_entry_id,requester_user_id,reason_code,evidence_snapshot_sha256,idempotency_key FROM tahawy_aggregation_compensation_cases c WHERE (claim_entry_id=? OR idempotency_key=?) AND EXISTS (SELECT 1 FROM tahawy_aggregation_compensation_case_events e WHERE e.case_id=c.id AND e.sequence=1 AND e.event_type='opened' AND e.actor_user_id=c.requester_user_id) LIMIT 2"
        ).bind(data.claimEntryId,data.idempotencyKey).all<{id:string;claim_entry_id:string;requester_user_id:string;reason_code:string;evidence_snapshot_sha256:string;idempotency_key:string}>();
      } catch {
        return {ok:false as const,message:"تعذر تأكيد نتيجة طلب تعويض TAHAWY بعد تعثر الدفعة؛ لا تستخدم مفتاحًا جديدًا قبل مراجعة سجل التعويضات."};
      }
      if (retry.success !== true || !Array.isArray(retry.results)) {
        return {ok:false as const,message:"تعذر تأكيد قراءة طلب التعويض السابق؛ لا تبدأ طلبًا جديدًا قبل مراجعة السجل."};
      }
      const row=retry.results[0];
      if (retry.results.length===1 && row?.claim_entry_id===data.claimEntryId
        && row.requester_user_id===actor.id && row.reason_code===data.reasonCode
        && row.idempotency_key===data.idempotencyKey) {
        return {ok:true as const,repeated:true as const,caseId:row.id,
          evidenceSnapshotSha256:row.evidence_snapshot_sha256,reviewPending:true as const};
      }
      return {ok:false as const,message:"تعذر فتح طلب التعويض بسبب تعارض متزامن؛ لم يُنشأ أي إرجاع مالي."};
    }
  });

export const approveOwnerTahawyAggregationCompensation = createServerFn({ method: "POST" })
  .validator(z.object({
    caseId:z.string().trim().min(1).max(180),
    approvalReason:z.string().trim().min(10).max(500),
    confirmationPhrase:z.literal("اعتماد تعويض تجميع الطحاوي"),
    idempotencyKey:z.string().trim().min(8).max(180).regex(/^[A-Za-z0-9:_-]+$/),
  }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
    const actor=await currentUser();
    const ownerId=bindings().SWENETR_OWNER_USER_ID?.trim();
    if (!actor || !canReadBudgetSurplus(actor.id,ownerId)) {
      return {ok:false as const,message:"اعتماد تعويض تجميع الطحاوي متاح لصاحب المشروع فقط."};
    }
    const db=requireDb();
    const existingApproval=await db.prepare(
      "SELECT a.id,a.approver_user_id,a.idempotency_key,a.evidence_snapshot_sha256,c.claim_entry_id,c.amount_minor FROM tahawy_aggregation_compensation_approvals a JOIN tahawy_aggregation_compensation_cases c ON c.id=a.case_id WHERE a.case_id=? LIMIT 1"
    ).bind(data.caseId).first<{id:string;approver_user_id:string;idempotency_key:string;evidence_snapshot_sha256:string;claim_entry_id:string;amount_minor:number}>();
    if (existingApproval) {
      const completed=await db.prepare(
        "SELECT id,json_extract(details_json,'$.approvalReason') AS approval_reason,json_extract(details_json,'$.evidenceSnapshotSha256') AS evidence_snapshot_sha256 FROM tahawy_aggregation_compensation_case_events WHERE case_id=? AND event_type='completed' LIMIT 1"
      ).bind(data.caseId).first<{id:string;approval_reason:string|null;evidence_snapshot_sha256:string|null}>();
      if (completed && existingApproval.approver_user_id===actor.id
        && existingApproval.idempotency_key===data.idempotencyKey
        && completed.approval_reason===data.approvalReason
        && completed.evidence_snapshot_sha256===existingApproval.evidence_snapshot_sha256) {
        const returns=await db.prepare(
          "SELECT id FROM tahawy_aggregation_compensation_return_entries WHERE case_id=? ORDER BY instrument_kind"
        ).bind(data.caseId).all<{id:string}>();
        if (returns.success !== true || !Array.isArray(returns.results)
          || returns.results.length !== (existingApproval.amount_minor > 0 ? 2 : 1)) {
          return {ok:false as const,message:"تعذر تأكيد اكتمال قيود الإرجاع السابقة؛ لم نعرض إعادة العملية كنجاح."};
        }
        const reversal=await db.prepare(
          "SELECT id FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id=? LIMIT 1"
        ).bind(existingApproval.claim_entry_id).first<{id:string}>();
        if (!reversal) return {ok:false as const,message:"قيد عكس الاستحقاق غير مكتمل؛ يلزم تدقيق السجل."};
        return {ok:true as const,repeated:true as const,caseId:data.caseId,
          reversalEntryId:reversal.id,returnEntryIds:(returns.results).map(row=>row.id),
          financialBoundary:{payoutEnabled:false as const,liveCurrencyMoved:false as const,swenetrIssuanceEnabled:false as const}};
      }
      return {ok:false as const,message:"تم اعتماد هذا الطلب مسبقًا أو أن مفتاح التكرار لا يطابق العملية الأصلية."};
    }
    let rateAllowed: boolean;
    try {
      const ip = requestIp();
      if (!ip) return {ok:false as const,message:"تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى."};
      const rateKey = await digestKey("tahawy-compensation-approval:" + actor.id + ":" + ip);
      rateAllowed = await incrementRateLimit(db, rateKey) <= 10;
    } catch {
      return {ok:false as const,message:"تعذر تأكيد حد أمان اعتماد تعويض TAHAWY؛ لم يُعتمد الطلب."};
    }
    if (!rateAllowed) {
      return {ok:false as const,message:"تم تجاوز عدد محاولات اعتماد تعويض TAHAWY مؤقتًا. حاول بعد 15 دقيقة."};
    }
    const c=await db.prepare(
      "SELECT id,claim_entry_id,source_entitlement_type,source_entitlement_id,beneficiary_user_id,requester_user_id,source_settlement_id,enrollment_id,reserve_id,hold_id,hold_line_id,source_mechanism_minor,source_mechanism_tahawy,amount_minor,amount_tahawy,source_currency,source_minor_digits,evidence_snapshot_json,evidence_snapshot_sha256 FROM tahawy_aggregation_compensation_cases WHERE id=? LIMIT 1"
    ).bind(data.caseId).first<{
      id:string;claim_entry_id:string;source_entitlement_type:string;source_entitlement_id:string;
      beneficiary_user_id:string;requester_user_id:string;source_settlement_id:string;enrollment_id:string;
      reserve_id:string|null;hold_id:string;hold_line_id:string;source_mechanism_minor:string|null;
      source_mechanism_tahawy:string;amount_minor:number;amount_tahawy:string;source_currency:string;
      source_minor_digits:number;evidence_snapshot_json:string;evidence_snapshot_sha256:string;
    }>();
    if (!c || c.requester_user_id===actor.id) {
      return {ok:false as const,message:"طلب التعويض غير موجود أو لا يسمح النظام لصاحبه باعتماده ذاتيًا."};
    }
    const source=await loadTahawyV3CompensationSource(db,c.claim_entry_id,c.requester_user_id);
    if (!source || source.snapshotJson!==c.evidence_snapshot_json
      || source.snapshotSha256!==c.evidence_snapshot_sha256
      || source.sourceEntitlementType!==c.source_entitlement_type
      || source.sourceEntitlementId!==c.source_entitlement_id
      || source.beneficiaryUserId!==c.beneficiary_user_id
      || source.sourceSettlementId!==c.source_settlement_id
      || source.enrollmentId!==c.enrollment_id
      || source.reserveId!==c.reserve_id
      || source.holdId!==c.hold_id || source.holdLineId!==c.hold_line_id
      || source.sourceMechanismMinor!==c.source_mechanism_minor
      || source.sourceMechanismTahawy!==c.source_mechanism_tahawy
      || source.amountMinor!==c.amount_minor || source.amountTahawy!==c.amount_tahawy
      || source.sourceCurrency!==c.source_currency || source.sourceMinorDigits!==c.source_minor_digits) {
      return {ok:false as const,message:"تغيرت بيانات المصدر منذ فتح الطلب؛ أُوقف الاعتماد دون أي تعديل مالي."};
    }
    let approvalId: string;
    let reversalId: string;
    let approvedEventId: string;
    let completedEventId: string;
    let cashReturnId: string | null;
    let tahawyReturnId: string;
    try {
      approvalId=uuid();
      reversalId=uuid();
      approvedEventId=uuid();
      completedEventId=uuid();
      cashReturnId=source.amountMinor>0?uuid():null;
      tahawyReturnId=uuid();
    } catch {
      return {ok:false as const,message:"تعذر إنشاء معرفات آمنة لاعتماد تعويض TAHAWY؛ لم يُعتمد الطلب."};
    }
    const approvedAt=new Date().toISOString();
    const reversalKey="tahawy-compensation-reversal:"+c.id;
    const statements=[
      db.prepare("INSERT INTO tahawy_aggregation_compensation_approvals(id,case_id,approver_user_id,evidence_snapshot_sha256,policy_version,idempotency_key,approved_at) VALUES (?,?,?,?,?,?,?)")
        .bind(approvalId,c.id,actor.id,c.evidence_snapshot_sha256,
          "tahawy-v3-compensation-owner-approval-v1",data.idempotencyKey,approvedAt),
      db.prepare("INSERT INTO tahawy_aggregation_compensation_case_events(id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key) VALUES (?,?,2,'approved',?,?,?)")
        .bind(approvedEventId,c.id,actor.id,JSON.stringify({
          evidenceSnapshotSha256:c.evidence_snapshot_sha256,approvalReason:data.approvalReason,
        }),"tahawy-compensation-case-approved:"+c.id),
      db.prepare("INSERT INTO tahawy_aggregation_book_entries(id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id) SELECT ?,account_user_id,'reversal',route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,choice_policy_version,?,id FROM tahawy_aggregation_book_entries WHERE id=? AND entry_kind='claim' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=?)")
        .bind(reversalId,reversalKey,c.claim_entry_id,c.claim_entry_id),
    ];
    if (cashReturnId) {
      statements.push(db.prepare("INSERT INTO tahawy_aggregation_compensation_return_entries(id,case_id,approval_id,claim_entry_id,reversal_entry_id,source_entitlement_type,source_entitlement_id,beneficiary_user_id,source_settlement_id,enrollment_id,reserve_id,hold_id,hold_line_id,instrument_kind,source_mechanism,amount_minor,amount_tahawy,source_currency,source_minor_digits,destination_key,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'cash_entitlement',?,?,NULL,?,?,?,?)")
        .bind(cashReturnId,c.id,approvalId,c.claim_entry_id,reversalId,c.source_entitlement_type,
          c.source_entitlement_id,c.beneficiary_user_id,c.source_settlement_id,c.enrollment_id,
          c.reserve_id,c.hold_id,c.hold_line_id,source.sourceMechanismMinor,source.amountMinor,
          c.source_currency,c.source_minor_digits,
          "cash-entitlement:"+c.beneficiary_user_id+":"+c.source_entitlement_id,
          "tahawy-compensation-return:"+c.id+":cash"));
    }
    statements.push(db.prepare("INSERT INTO tahawy_aggregation_compensation_return_entries(id,case_id,approval_id,claim_entry_id,reversal_entry_id,source_entitlement_type,source_entitlement_id,beneficiary_user_id,source_settlement_id,enrollment_id,reserve_id,hold_id,hold_line_id,instrument_kind,source_mechanism,amount_minor,amount_tahawy,source_currency,source_minor_digits,destination_key,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'tahawy_source_pool',?,NULL,?,?,?,?,?)")
      .bind(tahawyReturnId,c.id,approvalId,c.claim_entry_id,reversalId,c.source_entitlement_type,
        c.source_entitlement_id,c.beneficiary_user_id,c.source_settlement_id,c.enrollment_id,
        c.reserve_id,c.hold_id,c.hold_line_id,source.sourceMechanismTahawy,source.amountTahawy,
        c.source_currency,c.source_minor_digits,
        "tahawy-source-pool:"+c.enrollment_id+":"+source.sourceMechanismTahawy,
        "tahawy-compensation-return:"+c.id+":tahawy"));
    statements.push(db.prepare("INSERT INTO tahawy_aggregation_compensation_case_events(id,case_id,sequence,event_type,actor_user_id,details_json,idempotency_key) VALUES (?,?,3,'completed',?,?,?)")
      .bind(completedEventId,c.id,actor.id,JSON.stringify({
        reversalEntryId:reversalId,returnEntryIds:[...(cashReturnId?[cashReturnId]:[]),tahawyReturnId],
        evidenceSnapshotSha256:c.evidence_snapshot_sha256,approvalReason:data.approvalReason,
      }),"tahawy-compensation-case-completed:"+c.id));
    try {
      const results = await db.batch(statements);
      if (!Array.isArray(results) || results.length !== statements.length
        || results.some(result => result.success !== true)
        || results.some(result => Number(result.meta?.changes ?? 0) !== 1)) {
        throw new Error("TAHAWY compensation approval batch was not fully confirmed");
      }
      return {ok:true as const,repeated:false as const,caseId:c.id,reversalEntryId:reversalId,
        returnEntryIds:[...(cashReturnId?[cashReturnId]:[]),tahawyReturnId],
        financialBoundary:{payoutEnabled:false as const,liveCurrencyMoved:false as const,swenetrIssuanceEnabled:false as const,budgetSurplusChanged:false as const}};
    } catch {
      let completed: {id:string;approval_reason:string|null;evidence_snapshot_sha256:string|null}|null;
      let approval: {id:string;approver_user_id:string;idempotency_key:string;evidence_snapshot_sha256:string}|null;
      try {
        [completed,approval]=await Promise.all([
          db.prepare("SELECT id,json_extract(details_json,'$.approvalReason') AS approval_reason,json_extract(details_json,'$.evidenceSnapshotSha256') AS evidence_snapshot_sha256 FROM tahawy_aggregation_compensation_case_events WHERE case_id=? AND event_type='completed' LIMIT 1").bind(c.id).first<{id:string;approval_reason:string|null;evidence_snapshot_sha256:string|null}>(),
          db.prepare("SELECT id,approver_user_id,idempotency_key,evidence_snapshot_sha256 FROM tahawy_aggregation_compensation_approvals WHERE case_id=? LIMIT 1").bind(c.id).first<{id:string;approver_user_id:string;idempotency_key:string;evidence_snapshot_sha256:string}>(),
        ]);
      } catch {
        return {ok:false as const,message:"تعذر تأكيد نتيجة اعتماد تعويض TAHAWY بعد تعثر الدفعة؛ لا تكرر الاعتماد قبل مراجعة سجل التعويضات."};
      }
      if (completed && approval?.approver_user_id===actor.id && approval.idempotency_key===data.idempotencyKey
        && completed.approval_reason===data.approvalReason
        && completed.evidence_snapshot_sha256===approval.evidence_snapshot_sha256) {
        const returns=await db.prepare(
          "SELECT id FROM tahawy_aggregation_compensation_return_entries WHERE case_id=? ORDER BY instrument_kind"
        ).bind(c.id).all<{id:string}>();
        if (returns.success !== true || !Array.isArray(returns.results)
          || returns.results.length !== (source.amountMinor > 0 ? 2 : 1)) {
          return {ok:false as const,message:"تعذر تأكيد اكتمال قيود الإرجاع بعد الاسترداد المتزامن؛ لم نعرض إعادة العملية كنجاح."};
        }
        let reversal: {id:string}|null;
        try {
          reversal=await db.prepare("SELECT id FROM tahawy_aggregation_book_entries WHERE entry_kind='reversal' AND compensates_entry_id=? LIMIT 1").bind(c.claim_entry_id).first<{id:string}>();
        } catch {
          return {ok:false as const,message:"تعذر تأكيد قيد عكس استحقاق TAHAWY؛ لا تكرر الاعتماد قبل مراجعة السجل."};
        }
        if (!reversal) return {ok:false as const,message:"قيد عكس الاستحقاق غير مكتمل؛ يلزم تدقيق السجل."};
        return {ok:true as const,repeated:true as const,caseId:c.id,reversalEntryId:reversal.id,
          returnEntryIds:(returns.results).map(row=>row.id),
          financialBoundary:{payoutEnabled:false as const,liveCurrencyMoved:false as const,swenetrIssuanceEnabled:false as const}};
      }
      return {ok:false as const,message:"تعذر تنفيذ التعويض؛ لم يُعتمد أي إرجاع جزئي، وتم الحفاظ على السجلات والحجوزات الأصلية."};
    }
  });

/** Authenticated merchant creates a stock-out referral with durable notifications. */
