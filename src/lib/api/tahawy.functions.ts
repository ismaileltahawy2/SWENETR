import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { currentUser, requireDb } from "../server/identity-context.server";

const uuid = () => crypto.randomUUID();

import { createServerFn } from "@tanstack/react-start";
import { currentUser, requireDb } from "../server/identity-context.server";
import { summarizeTahawyAggregationByCurrencyContext } from "../commerce/tahawy-aggregation";

export const getMyTahawyAggregationLedgerStatus = createServerFn({ method: "GET" }).handler(async () => {
  const actor = await currentUser();
  if (!actor) {
    return { ok: false as const, message: "سجّل الدخول لعرض سجل تجميع الطحاوي الخاص بك." };
  }
  const rows = await requireDb().prepare(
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

  // Until FX-context-aware aggregation is implemented, never silently drop
  // persisted conversion provenance from the account's balance grouping.
  if ((rows.results ?? []).some((row) =>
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
    currencyContexts = summarizeTahawyAggregationByCurrencyContext(rows.results ?? []);
  } catch {
    // Fail closed if stored ledger facts are malformed or net to an impossible balance.
    return { ok: false as const, message: "تعذر التحقق من سجل الطحاوي. يلزم تدقيق السجل قبل عرض الرصيد." };
  }
  return {
    ok: true as const,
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
    sourceEntitlementType: z.enum(["association_reward_tahawy", "referral_tree_reward", "referral_v3_settlement_line", "referral_v3_tahawy_only_settlement_line"]),
    sourceEntitlementId: z.string().trim().min(1).max(512),
    routeChoice: z.enum(["swenetr_threshold", "direct_live_currency"]),
    idempotencyKey: z.string().trim().min(8).max(180).regex(/^[A-Za-z0-9:_-]+$/),
  }))
  .handler(async ({ data }) => {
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
      "SELECT id,account_user_id,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_currency,source_minor_digits,idempotency_key FROM tahawy_aggregation_book_entries b WHERE b.idempotency_key=? AND b.entry_kind='claim' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries reversal WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=b.id) LIMIT 1"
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

    type Source = { id:string; beneficiary_user_id:string; amount_tahawy:string; currency:string; status:string; amount_minor:string; order_status:string };
    let source: Source | null;
    if (data.sourceEntitlementType === "referral_tree_reward") {
      source = await db.prepare(
        "SELECT r.id,r.beneficiary_user_id,r.amount_tahawy,r.currency,r.status,CAST(r.amount_minor AS TEXT) AS amount_minor,o.status AS order_status FROM referral_tree_rewards r JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
      ).bind(data.sourceEntitlementId).first<Source>();
    } else if (data.sourceEntitlementType === "association_reward_tahawy") {
      source = await db.prepare(
        "SELECT r.id,r.merchant_id AS beneficiary_user_id,r.amount_tahawy,r.currency,r.status,CAST(p.amount_minor AS TEXT) AS amount_minor,o.status AS order_status FROM association_reward_tahawy r JOIN association_pool_rewards p ON p.order_id=r.order_id AND p.allocation_id=r.allocation_id AND p.merchant_id=r.merchant_id AND p.currency=r.currency JOIN orders o ON o.id=r.order_id WHERE r.id=? LIMIT 1"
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
        "SELECT l.id,l.recipient_id AS beneficiary_user_id,l.amount_tahawy,s.currency,CASE WHEN l.disposition='reward' AND s.status='committed' AND h.status='held' AND o.status='fulfilled' AND hl.amount_tahawy=CASE l.source_mechanism WHEN 'vertical' THEN h.vertical_source_pool_tahawy ELSE h.horizontal_source_pool_tahawy END THEN 'held' ELSE 'not_held' END AS status,'0' AS amount_minor,o.status AS order_status FROM commission_referral_v3_tahawy_only_settlement_lines l JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id JOIN commission_referral_v3_tahawy_hold_lines hl ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism JOIN orders o ON o.id=s.order_id WHERE l.id=? LIMIT 1"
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

    const entryId = uuid();
    const confirmedAt = new Date().toISOString();
    try {
      await db.prepare(
        "INSERT INTO tahawy_aggregation_book_entries (id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_amount_minor,source_currency,source_minor_digits,source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,compensates_entry_id) VALUES (?,?,'claim',?,?,?,?,?,?,?,NULL,NULL,NULL,NULL,NULL,?,'tahawy-aggregation-choice-v1',?,NULL)"
      ).bind(
        entryId, actor.id, data.routeChoice, data.sourceEntitlementType, source.id,
        source.amount_tahawy, source.amount_minor, source.currency,
        sourceMinorDigits, confirmedAt, data.idempotencyKey,
      ).run();
    } catch {
      // A concurrent request may have won either the idempotency key or source claim.
      const retry = await db.prepare(
        "SELECT id,account_user_id,route_choice,source_entitlement_type,source_entitlement_id,amount_tahawy,source_currency,source_minor_digits,idempotency_key FROM tahawy_aggregation_book_entries b WHERE b.idempotency_key=? AND b.entry_kind='claim' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries reversal WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=b.id) LIMIT 1"
      ).bind(data.idempotencyKey).first<{
        id:string; account_user_id:string; route_choice:string; source_entitlement_type:string;
        source_entitlement_id:string; amount_tahawy:string; source_currency:string;
        source_minor_digits:number; idempotency_key:string;
      }>();
      if (retry && retry.account_user_id === actor.id
        && retry.route_choice === data.routeChoice
        && retry.source_entitlement_type === data.sourceEntitlementType
        && retry.source_entitlement_id === data.sourceEntitlementId) {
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
    "SELECT b.id AS claim_id,b.account_user_id,b.route_choice,b.source_entitlement_type,b.source_entitlement_id,b.amount_tahawy AS claim_amount_tahawy,b.source_amount_minor AS claim_source_amount_minor,b.source_currency AS claim_source_currency,b.source_minor_digits AS claim_source_minor_digits,b.source_fx_snapshot_id,b.source_fx_rule_version,b.source_fx_rate_source,b.source_fx_effective_at,b.source_fx_context,b.choice_confirmed_at,b.choice_policy_version,b.idempotency_key AS claim_idempotency_key,l.id AS source_line_id,l.recipient_id AS beneficiary_user_id,l.disposition AS line_disposition,l.subpath AS line_subpath,l.amount_minor AS line_amount_minor,l.amount_tahawy AS line_amount_tahawy,l.source_mechanism_minor,l.source_mechanism_tahawy,l.effective_mechanism,s.id AS settlement_id,s.enrollment_id,s.reserve_id,s.allocation_id AS settlement_allocation_id,s.order_id AS settlement_order_id,s.evidence_snapshot_id AS settlement_evidence_snapshot_id,s.policy_version AS settlement_policy_version,s.currency AS settlement_currency,s.status AS settlement_status,s.vertical_source_pool_minor,s.horizontal_source_pool_minor,s.vertical_source_pool_tahawy,s.horizontal_source_pool_tahawy,r.status AS reserve_status,r.amount_minor AS reserve_amount_minor,r.bucket_key AS reserve_bucket_key,r.reason AS reserve_reason,h.id AS hold_id,h.status AS hold_status,h.enrollment_id AS hold_enrollment_id,h.evidence_snapshot_id AS hold_evidence_snapshot_id,h.evidence_snapshot_sha256 AS hold_evidence_snapshot_sha256,h.allocation_id AS hold_allocation_id,h.order_id AS hold_order_id,hl.id AS hold_line_id,hl.source_mechanism AS hold_line_source_mechanism,hl.amount_tahawy AS hold_line_amount_tahawy,o.status AS order_status FROM tahawy_aggregation_book_entries b JOIN commission_referral_v3_settlement_lines l ON l.id=b.source_entitlement_id JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id JOIN commission_reserves r ON r.id=s.reserve_id AND r.allocation_id=s.allocation_id JOIN commission_referral_v3_tahawy_holds h ON h.id=s.tahawy_hold_id JOIN commission_referral_v3_tahawy_hold_lines hl ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism_tahawy JOIN orders o ON o.id=s.order_id WHERE b.id=? AND b.account_user_id=? AND b.entry_kind='claim' AND b.route_choice='swenetr_threshold' AND b.source_entitlement_type='referral_v3_settlement_line' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id) LIMIT 2"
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
    settlement_currency:string; settlement_status:string;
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
    "SELECT b.id AS claim_id,b.account_user_id,b.route_choice,b.source_entitlement_type,b.source_entitlement_id,b.amount_tahawy AS claim_amount_tahawy,b.source_amount_minor AS claim_source_amount_minor,b.source_currency AS claim_source_currency,b.source_minor_digits AS claim_source_minor_digits,b.source_fx_snapshot_id,b.source_fx_rule_version,b.source_fx_rate_source,b.source_fx_effective_at,b.source_fx_context,b.choice_confirmed_at,b.choice_policy_version,b.idempotency_key AS claim_idempotency_key,l.id AS source_line_id,l.recipient_id AS beneficiary_user_id,l.disposition AS line_disposition,l.subpath AS line_subpath,l.amount_tahawy AS line_amount_tahawy,l.source_mechanism,l.effective_mechanism,s.id AS settlement_id,s.enrollment_id,s.hold_id,s.allocation_id AS settlement_allocation_id,s.order_id AS settlement_order_id,s.evidence_snapshot_id AS settlement_evidence_snapshot_id,s.policy_version AS settlement_policy_version,s.currency AS settlement_currency,s.status AS settlement_status,s.vertical_source_pool_tahawy,s.horizontal_source_pool_tahawy,h.status AS hold_status,h.enrollment_id AS hold_enrollment_id,h.evidence_snapshot_id AS hold_evidence_snapshot_id,h.evidence_snapshot_sha256 AS hold_evidence_snapshot_sha256,h.allocation_id AS hold_allocation_id,h.order_id AS hold_order_id,hl.id AS hold_line_id,hl.source_mechanism AS hold_line_source_mechanism,hl.amount_tahawy AS hold_line_amount_tahawy,o.status AS order_status FROM tahawy_aggregation_book_entries b JOIN commission_referral_v3_tahawy_only_settlement_lines l ON l.id=b.source_entitlement_id JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id JOIN commission_referral_v3_tahawy_hold_lines hl ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism JOIN orders o ON o.id=s.order_id WHERE b.id=? AND b.account_user_id=? AND b.entry_kind='claim' AND b.route_choice='swenetr_threshold' AND b.source_entitlement_type='referral_v3_tahawy_only_settlement_line' AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries rv WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id) AND NOT EXISTS (SELECT 1 FROM commission_reserves cr WHERE cr.allocation_id=s.allocation_id AND cr.bucket_key='referral') LIMIT 2"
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
    settlement_currency:string; settlement_status:string; vertical_source_pool_tahawy:string; horizontal_source_pool_tahawy:string;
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
