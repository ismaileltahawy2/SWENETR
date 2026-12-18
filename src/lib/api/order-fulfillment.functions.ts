import { createServerFn } from "@tanstack/react-start";

import { z } from "zod";
import { digestHex, digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";
import { bindings } from "../bindings.server";
import { isCommissionLaunchEnabled } from "../commerce/commission-launch-gate";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { COMMISSION_RATE_RULE_VERSION, calculateCommissionMinor, calculateFixedCommissionComponents } from "../commerce/commission-allocation";
import { loadAssociationFulfillmentCandidates } from "../commerce/association-fulfillment-candidate-loader";
import { isAssociationRewardReplayDistributionValid } from "../commerce/association-reward-replay-validator";
import { loadAssociationRewardReplayRows } from "../commerce/association-reward-replay-reader";
import { loadFulfilledOrderReplayIntegrity } from "../commerce/fulfilled-order-replay-integrity-reader";
import { resolveLegacyFulfilledReplayAllocation } from "../commerce/fulfilled-order-replay-allocation-resolver";
import { loadFulfilledOrderReplayAllocation } from "../commerce/fulfilled-order-replay-allocation-reader";
import { loadReferralV3ReplayEnrollment } from "../commerce/referral-v3-replay-enrollment-reader";
import { loadReferralV3ReplayEnrollmentIds } from "../commerce/referral-v3-replay-enrollment-cardinality-reader";
import { loadReferralV3ReplayEvidenceSnapshots } from "../commerce/referral-v3-replay-evidence-reader";
import { calculateCommissionTahawy, splitCommissionTahawy, TAHAWY_COMMISSION_RULE_VERSION } from "../commerce/commission-tahawy";




import { REGISTRATION_TREE_RULE_V1, REGISTRATION_TREE_RULE_V2, type RegistrationTreeRuleVersion } from "../commerce/registration-referral-weighting";

import { REFERRAL_CHANNEL_RULE_VERSION_V1, REFERRAL_CHANNEL_RULE_VERSION_V2, REFERRAL_DISTRIBUTION_POLICY_V1, REFERRAL_DISTRIBUTION_POLICY_V2, type ReferralDistributionPolicyVersion } from "../commerce/referral-channel-allocation";

import { loadReferralV2VerticalEvidenceSnapshot } from "../commerce/referral-v2-vertical-evidence";

import { resolveAndValidateReferralV3ReplayAllocation } from "../commerce/referral-v3-replay-allocation";
import { loadOrderReferralChannelAvailability } from "../commerce/order-referral-channel-availability-loader";
import { loadReferralV3HorizontalMerchantPreflight } from "../commerce/referral-v3-horizontal-merchant-preflight";
import { cancelMerchantOrderAtomically } from "./order-cancellation.functions";
import { acceptMerchantOrderAtomically } from "./order-acceptance.functions";
import { hasValidBuyerPaidCommissionOrderSnapshot, reviseBuyerPaidCommissionOrderSnapshot, SHARED_COMMISSION_POLICY_VERSION, planCommissionEntitlements, planCommissionTahawyEntitlements, assertCommissionEntitlementConservation, snapshotCommissionOrderLine, snapshotCommissionOrderPayers, snapshotCommissionPayerTahawyOrderLine, reviseCommissionPayerTahawyOrderLine, COMMISSION_PAYER_TAHAWY_RULE_VERSION, buildCommissionPendingVaultAnchorStatement, buildCommissionPendingDestinationStatements, buildCommissionPendingTahawyStatements, buildCommissionReferralV4PendingPlan, buildCommissionReferralV4PendingTahawyPlan, COMMISSION_DESTINATION_POLICY_V2 } from "../commerce/commission-engine";
import { buildOrderVaultFulfillmentTransition } from "../commerce/order-vault-fulfillment-transition-writer";
import { buildRouteVaultFulfilledEvidence } from "../commerce/route-vault-fulfilled-evidence-writer";
import { buildRouteChainVaultFulfillment } from "../commerce/route-chain-vault-fulfillment-writer";
import { buildRouteChainVaultFulfilledEvent } from "../commerce/route-chain-vault-fulfilled-event-writer";
import { buildVaultFulfillmentGuard } from "../commerce/terminal-vault-fulfillment-guard-writer";
import { loadVerifiedReferralV3RoleAncestry } from "../commerce/referral-v3-role-ancestry-loader";
import { buildPendingReferralV4FulfillmentEvidence } from "../commerce/commission-pending-referral-v4-fulfillment-evidence";
import { buildPendingHorizontalEligibilityStatements } from "../commerce/pending-horizontal-eligibility-writer";

import { validateReferralV3OrderEvidence, digestReferralV3OrderEvidenceSnapshot } from "../commerce/referral-v3-order-evidence";

type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: string; currency: string; status: string; referral_code: string | null; commission_status: string; commission_snapshot_required?: number; referral_distribution_policy_version?: ReferralDistributionPolicyVersion; created_at: string };
type MerchantDashboardOrderRow = Omit<Order, "total_minor"> & { total_minor: number; total_minor_text: string };
const uuid = () => crypto.randomUUID();

async function hasCommittedVaultFulfillment(input: {
  db: ReturnType<typeof requireDb>;
  orderId: string;
  merchantId: string;
  vaultId: string;
  payloadSha256: string;
  fulfilledEventId: string;
  guardEventId: string;
  destinationPlanRequired: boolean;
  v4CurrencyPlanRequired: boolean;
  v4TahawyPlanRequired: boolean;
  horizontalEligibilityCount: number;
}): Promise<boolean> {
  const row = await input.db.prepare(
    `SELECT
      EXISTS(SELECT 1 FROM orders o WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled') AS order_fulfilled,
      EXISTS(SELECT 1 FROM commission_pending_vault v WHERE v.id=? AND v.order_id=? AND v.merchant_id=? AND v.payload_sha256=? AND v.state='policy_review') AS vault_persisted,
      EXISTS(SELECT 1 FROM order_events e WHERE e.id=? AND e.order_id=? AND e.event_type='fulfilled' AND e.actor_user_id=?) AS fulfilled_event_persisted,
      EXISTS(SELECT 1 FROM order_events e WHERE e.id=? AND e.order_id=? AND e.event_type='commission_vault_held' AND e.actor_user_id=?) AS guard_event_persisted,
      EXISTS(SELECT 1 FROM commission_pending_destination_plan_commits c WHERE c.id=? AND c.vault_id=? AND c.order_id=?) AS destination_plan_committed,
      EXISTS(SELECT 1 FROM commission_pending_referral_v4_plan_commits c WHERE c.id=? AND c.vault_id=? AND c.order_id=?) AS v4_currency_plan_committed,
      EXISTS(SELECT 1 FROM commission_pending_referral_v4_tahawy_plan_commits c WHERE c.id=? AND c.vault_id=? AND c.order_id=?) AS v4_tahawy_plan_committed,
      (SELECT COUNT(*) FROM commission_pending_horizontal_referral_eligibility_decisions h WHERE h.vault_id=? AND h.order_id=?) AS horizontal_eligibility_count`,
  ).bind(input.orderId,input.merchantId,input.vaultId,input.orderId,input.merchantId,input.payloadSha256,
    input.fulfilledEventId,input.orderId,input.merchantId,input.guardEventId,input.orderId,input.merchantId,
    input.vaultId+":destination-plan-commit",input.vaultId,input.orderId,
    input.vaultId+":referral-v4:currency_minor:commit",input.vaultId,input.orderId,
    input.vaultId+":referral-v4:tahawy_units:commit",input.vaultId,input.orderId,input.vaultId,input.orderId)
    .first<{order_fulfilled:number;vault_persisted:number;fulfilled_event_persisted:number;guard_event_persisted:number;destination_plan_committed:number;v4_currency_plan_committed:number;v4_tahawy_plan_committed:number;horizontal_eligibility_count:number}>();
  return row?.order_fulfilled===1 && row.vault_persisted===1
    && row.fulfilled_event_persisted===1 && row.guard_event_persisted===1
    && (!input.destinationPlanRequired || row.destination_plan_committed===1)
    && (!input.v4CurrencyPlanRequired || row.v4_currency_plan_committed===1)
    && (!input.v4TahawyPlanRequired || row.v4_tahawy_plan_committed===1)
    && row.horizontal_eligibility_count===input.horizontalEligibilityCount;
}


export const updateOrderStatus = createServerFn({ method: "POST" }).validator(z.object({ orderId: z.string().trim().min(1).max(120), status: z.enum(["accepted","fulfilled","cancelled"]) })).handler(async ({ data }) => {
    setPrivateNoStore();
    requireSameOriginRequest();
  let user: Awaited<ReturnType<typeof currentUser>>;
  try { user = await currentUser(); } catch {
    return {ok:false as const,message:"تعذر التحقق من جلسة التاجر؛ لم يتم تحديث حالة الطلب."};
  }
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  let db: ReturnType<typeof requireDb>;
  try { db = requireDb(); } catch {
    return {ok:false as const,message:"خدمة الطلبات غير متاحة حاليًا؛ لم يتم تحديث حالة الطلب."};
  }
  const eventNote = data.status === "cancelled" ? "تم إلغاء الطلب وإعادة الكمية إلى المخزون" : "تم تحديث الحالة إلى " + data.status;
  if (data.status === "cancelled") {
    let clientIp:string|null;
    try { clientIp=requestIp(); } catch {
      return {ok:false as const,message:"تعذر التحقق من عنوان الاتصال لتنفيذ إلغاء الطلب؛ لم يتم تعديل الطلب أو المخزون."};
    }
    if(!clientIp) return {ok:false as const,message:"تعذر التحقق من عنوان الاتصال لتنفيذ إلغاء الطلب؛ لم يتم تعديل الطلب أو المخزون."};
    const cancelled = await cancelMerchantOrderAtomically(db,data.orderId,user.id,eventNote,clientIp);
    if (cancelled === null) return { ok: false as const, message: "تعذر إلغاء الطلب بالكامل؛ تم التراجع عن العملية للحفاظ على حالة الطلب والمخزون وسجل التدقيق." };
    if (!cancelled) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
    return { ok: true as const };
  } else {
    // Enforce the state machine on the server, not only through the UI.
    if (data.status === "fulfilled") {
      let orderLookupFailed=false;
      let order = await (async()=>{try{return await db.prepare("SELECT id,product_id,merchant_id,total_minor,unit_price_minor,quantity,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,referral_code,status,canonical_product_id,customer_user_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version,idempotency_key,commission_payer_tahawy_rule_version,commission_total_tahawy,buyer_commission_tahawy,seller_commission_tahawy,budget_surplus_remainder_tahawy,commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256 FROM orders WHERE id=? AND merchant_id=?").bind(data.orderId,user.id).first<{
        id:string;product_id:string;merchant_id:string;total_minor:number;unit_price_minor:number;quantity:number;commission_basis_minor:number|null;currency:string;currency_minor_unit_precision:number|null;currency_definition_version_id:string|null;
        referral_code:string|null;status:string;canonical_product_id:string|null;customer_user_id:string|null;
        commission_snapshot_required:number;commission_policy_version:string|null;commission_transaction_kind:string|null;
        commission_rate_rule_version:string|null;commission_rate_basis_points:number|null;commission_payer_rule_version:string|null;
        commission_payer:string|null;commission_split_rule_version:string|null;commission_total_minor:number|null;
        buyer_commission_minor:number|null;seller_commission_minor:number|null;buyer_payable_total_minor:number|null;seller_net_minor:number|null;referral_tree_rule_version:RegistrationTreeRuleVersion|null;referral_distribution_policy_version:ReferralDistributionPolicyVersion|null;commission_destination_policy_version:string|null;
        idempotency_key:string;commission_payer_tahawy_rule_version:string|null;commission_total_tahawy:string|null;
        buyer_commission_tahawy:string|null;seller_commission_tahawy:string|null;budget_surplus_remainder_tahawy:string|null;
        commission_payer_tahawy_snapshot_json:string|null;commission_payer_tahawy_snapshot_sha256:string|null;
      }>();}catch{orderLookupFailed=true;return null;}})();
      if(orderLookupFailed) return {ok:false as const,message:"تعذر قراءة لقطة الطلب؛ لم يتم تحديث حالته أو إنشاء قيود مالية."};
      if (!order) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
      const fulfilledOrderId = order.id;
      try {
      // Guest checkout is permitted, but fulfillment requires the one-time verified
      // claim to bind this order to its customer account. Never substitute a synthetic
      // principal for proof of contact ownership or buyer-side referral attribution.
      if (!order.customer_user_id) {
        return { ok: false as const, message: "لا يمكن إتمام طلب الضيف قبل ربطه بحساب العميل بعد التحقق من ملكية الهاتف أو البريد." };
      }
      const customerUserId = order.customer_user_id;
      // A completed-order replay reads multiple immutable ledgers. Apply its
      // read-only budget before quantity-adjustment, vault, route, or journal reads.
      // This budget is independent from the quota for new fulfillment writes.
      if (order.status === "fulfilled") {
        try {
          const replayIp = requestIp();
          if (!replayIp) {
            return {ok:false as const,message:"تعذر التحقق من عنوان الاتصال لمراجعة الطلب المكتمل؛ لم يتم تغيير أي بيانات."};
          }
          const replayRateKey = await digestKey("merchant-order-fulfillment-replay:" + user.id + ":" + replayIp);
          if (await incrementRateLimit(db, replayRateKey) > 300) {
            return {ok:false as const,message:"تم تجاوز عدد مراجعات الطلبات المكتملة مؤقتًا؛ أعد المحاولة لاحقًا."};
          }
        } catch {
          return {ok:false as const,message:"تعذر التحقق من حد مراجعة الطلب المكتمل؛ لم يتم تغيير أي بيانات."};
        }
      }
      if (order.status !== "accepted" && order.status !== "fulfilled") {
        return {ok:false as const,message:"لا يمكن تنفيذ الإتمام إلا لطلب مقبول أو مراجعة طلب مكتمل؛ لم تتغير أي بيانات."};
      }
      // Reconcile fulfilled-order retries above before charging the new-attempt budget.
      // Accepted orders are throttled before activation, quantity, vault, route or ledger evidence reads.
      if (order.status === "accepted") {
        try {
          const ip = requestIp();
          if (!ip) return {ok:false as const,message:"تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى."};
          const rateKey = await digestKey("merchant-order-fulfillment:" + user.id + ":" + ip);
          if (await incrementRateLimit(db, rateKey) > 20) {
            return {ok:false as const,message:"تم تجاوز عدد محاولات إتمام الطلبات مؤقتًا. حاول بعد 15 دقيقة."};
          }
        } catch {
          return {ok:false as const,message:"تعذر التحقق من حد محاولات إتمام الطلبات؛ لم تتغير حالة الطلب."};
        }
      }
      // A fulfilled snapshotless order is an inconsistent historical state. Never
      // retroactively activate commission on an already-completed order.
      if (order.status === "fulfilled" && order.commission_snapshot_required === 0) {
        return {ok:false as const,message:"الطلب المكتمل لا يحمل لقطة عمولة أصلية؛ أوقفنا إعادة التنشيط للمراجعة دون تغيير أي سجل."};
      }
      // Reactivate this exact accepted order after the protected gate opens; never create a replacement order.
      if (order.commission_snapshot_required === 0) {
        if (!isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)) {
          return { ok: false as const, message: "الطلب محفوظ كما هو، وسيُعاد تنشيط الطلب نفسه بعد فتح بوابة العمولة دون إنشاء طلب جديد." };
        }
        if (order.commission_basis_minor !== 0 || order.commission_policy_version !== null
          || order.commission_transaction_kind !== null || order.commission_rate_rule_version !== null
          || order.commission_rate_basis_points !== null || order.commission_payer_rule_version !== null
          || order.commission_payer !== null || order.commission_split_rule_version !== null
          || order.commission_total_minor !== null || order.buyer_commission_minor !== null
          || order.seller_commission_minor !== null || order.buyer_payable_total_minor !== null
          || order.seller_net_minor !== null || order.referral_tree_rule_version !== REGISTRATION_TREE_RULE_V1
          || order.referral_distribution_policy_version !== REFERRAL_DISTRIBUTION_POLICY_V1 || order.commission_destination_policy_version !== null
          || order.commission_payer_tahawy_rule_version !== null || order.commission_total_tahawy !== null
          || order.buyer_commission_tahawy !== null || order.seller_commission_tahawy !== null
          || order.budget_surplus_remainder_tahawy !== null || order.commission_payer_tahawy_snapshot_json !== null
          || order.commission_payer_tahawy_snapshot_sha256 !== null) {
          return { ok:false as const,message:"حالة لقطة العمولة للطلب غير متسقة؛ أوقفنا التنشيط للمراجعة دون استبدال الطلب." };
        }
        if (!Number.isInteger(order.currency_minor_unit_precision) || order.currency_minor_unit_precision! < 0 || order.currency_minor_unit_precision! > 4 || !order.currency_definition_version_id || !order.merchant_id || !Number.isSafeInteger(order.total_minor) || order.total_minor <= 0) {
          return { ok: false as const, message: "تعذر إثبات لقطة السعر والعملة الأصلية؛ أوقفنا تنشيط الطلب للمراجعة." };
        }
        let activatedPayers: ReturnType<typeof snapshotCommissionOrderPayers>;
        try {
          activatedPayers = snapshotCommissionOrderPayers({
            lineId:order.idempotency_key,
            merchantId:order.merchant_id,
            listedUnitMinor:order.unit_price_minor,
            merchantDiscountUnitMinor:0,
            quantity:order.quantity,
            currency:{currency:order.currency,minorUnitPrecision:order.currency_minor_unit_precision!,definitionVersionId:order.currency_definition_version_id!},
          });
        } catch { return { ok:false as const,message:"تعذر إنشاء لقطة العمولة الموحدة من بيانات الطلب الأصلية؛ لم يتغير الطلب." }; }
        const activatedPrice = activatedPayers.orderLine;
        const activatedTahawy = activatedPayers.tahawyPayer;
        if (activatedPrice.grossSaleMinor !== order.total_minor || activatedTahawy.grossMinor !== order.total_minor) return { ok:false as const,message:"لقطة العمولة الموحدة لا تطابق إجمالي الطلب الأصلي؛ أوقفنا التنشيط." };
        const tahawyJson=JSON.stringify(activatedTahawy);
        const tahawySha=await digestHex(tahawyJson);
        let eventId:string;
        try { eventId=uuid(); } catch {
          return {ok:false as const,message:"تعذر إنشاء معرف آمن لتفعيل لقطة الطلب؛ لم تتغير حالة الطلب."};
        }
        const activationResults=await db.batch([
          db.prepare("UPDATE orders SET commission_basis_minor=?,commission_snapshot_required=1,commission_status=CASE WHEN referral_code IS NOT NULL THEN 'pending' ELSE 'not_applicable' END,commission_policy_version=?,commission_transaction_kind=?,commission_rate_rule_version=?,commission_rate_basis_points=?,commission_payer_rule_version=?,commission_payer='shared',commission_split_rule_version=?,commission_total_minor=?,buyer_commission_minor=?,seller_commission_minor=?,buyer_payable_total_minor=?,seller_net_minor=?,referral_tree_rule_version=?,referral_distribution_policy_version=?,commission_destination_policy_version=?,commission_payer_tahawy_rule_version=?,commission_total_tahawy=?,buyer_commission_tahawy=?,seller_commission_tahawy=?,budget_surplus_remainder_tahawy=?,commission_payer_tahawy_snapshot_json=?,commission_payer_tahawy_snapshot_sha256=? WHERE id=? AND merchant_id=? AND status='accepted' AND commission_snapshot_required=0 AND commission_basis_minor=0 AND commission_policy_version IS NULL AND commission_transaction_kind IS NULL AND commission_rate_rule_version IS NULL AND commission_rate_basis_points IS NULL AND commission_payer_rule_version IS NULL AND commission_payer IS NULL AND commission_split_rule_version IS NULL AND commission_total_minor IS NULL AND buyer_commission_minor IS NULL AND seller_commission_minor IS NULL AND buyer_payable_total_minor IS NULL AND seller_net_minor IS NULL AND referral_tree_rule_version=? AND referral_distribution_policy_version=? AND commission_destination_policy_version IS NULL AND commission_payer_tahawy_rule_version IS NULL AND commission_total_tahawy IS NULL AND buyer_commission_tahawy IS NULL AND seller_commission_tahawy IS NULL AND budget_surplus_remainder_tahawy IS NULL AND commission_payer_tahawy_snapshot_json IS NULL AND commission_payer_tahawy_snapshot_sha256 IS NULL").bind(order.total_minor,activatedPrice.commissionPolicyVersion,activatedPrice.commissionTransactionKind,activatedPrice.commissionRateRuleVersion,activatedPrice.commissionRateBasisPoints,activatedPrice.payerRuleVersion,activatedPrice.commissionSplitRuleVersion,activatedPrice.commissionMinor,activatedPrice.buyerCommissionMinor,activatedPrice.sellerCommissionMinor,activatedPrice.buyerPayableTotalMinor,activatedPrice.sellerNetMinor,REGISTRATION_TREE_RULE_V1,REFERRAL_DISTRIBUTION_POLICY_V2,COMMISSION_DESTINATION_POLICY_V2,activatedTahawy.payerRuleVersion,activatedTahawy.commissionTahawy,activatedTahawy.buyerCommissionTahawy,activatedTahawy.sellerCommissionTahawy,activatedTahawy.budgetSurplusRemainderTahawy,tahawyJson,tahawySha,order.id,user.id,REGISTRATION_TREE_RULE_V1,REFERRAL_DISTRIBUTION_POLICY_V1),
          db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_snapshot_activated',?,? WHERE changes()=1").bind(eventId,order.id,"Activated the original order after the protected commission gate opened; commercial snapshots were preserved; TAHAWY snapshot SHA-256="+tahawySha,user.id),
        ]);
        if (!Array.isArray(activationResults) || activationResults.length !== 2
          || activationResults.some(result => result.success !== true)
          || Number(activationResults[0]?.meta?.changes ?? 0) !== 1
          || Number(activationResults[1]?.meta?.changes ?? 0) !== 1) {
          return { ok:false as const,message:"تعارضت محاولة تنشيط الطلب مع تحديث متزامن؛ أعد محاولة تنفيذ الطلب الأصلي دون إنشاء طلب بديل." };
        }
        Object.assign(order,{commission_basis_minor:order.total_minor,commission_snapshot_required:1,commission_policy_version:activatedPrice.commissionPolicyVersion,commission_transaction_kind:activatedPrice.commissionTransactionKind,commission_rate_rule_version:activatedPrice.commissionRateRuleVersion,commission_rate_basis_points:activatedPrice.commissionRateBasisPoints,commission_payer_rule_version:activatedPrice.payerRuleVersion,commission_payer:"shared",commission_split_rule_version:activatedPrice.commissionSplitRuleVersion,commission_total_minor:activatedPrice.commissionMinor,buyer_commission_minor:activatedPrice.buyerCommissionMinor,seller_commission_minor:activatedPrice.sellerCommissionMinor,buyer_payable_total_minor:activatedPrice.buyerPayableTotalMinor,seller_net_minor:activatedPrice.sellerNetMinor,referral_tree_rule_version:REGISTRATION_TREE_RULE_V1,referral_distribution_policy_version:REFERRAL_DISTRIBUTION_POLICY_V2,commission_destination_policy_version:COMMISSION_DESTINATION_POLICY_V2,commission_payer_tahawy_rule_version:activatedTahawy.payerRuleVersion,commission_total_tahawy:activatedTahawy.commissionTahawy,buyer_commission_tahawy:activatedTahawy.buyerCommissionTahawy,seller_commission_tahawy:activatedTahawy.sellerCommissionTahawy,budget_surplus_remainder_tahawy:activatedTahawy.budgetSurplusRemainderTahawy,commission_payer_tahawy_snapshot_json:tahawyJson,commission_payer_tahawy_snapshot_sha256:tahawySha});
      }
      const activationEvent = await db.prepare("SELECT COUNT(*) AS count FROM order_events WHERE order_id=? AND event_type='commission_snapshot_activated'")
        .bind(order.id).first<{count:number}>();
      const snapshotlessActivationExists = activationEvent?.count === 1;
      if ((activationEvent?.count ?? 0) > 1) {
        return {ok:false as const,message:"يوجد أكثر من حدث لتنشيط لقطة العمولة للطلب نفسه؛ أوقفنا إعادة التأكيد للمراجعة."};
      }
      if (!Number.isInteger(order.currency_minor_unit_precision) || order.currency_minor_unit_precision! < 0 || order.currency_minor_unit_precision! > 4 || !order.currency_definition_version_id) {
        return { ok: false as const, message: "الطلب لا يحتوي على لقطة دقة عملة موثقة؛ تم إبقاؤه للمراجعة دون إعادة تفسير الطلب القديم أو إنشاء قيود مالية." };
      }
      if (order.commission_basis_minor === null || !hasValidBuyerPaidCommissionOrderSnapshot({
        unitPriceMinor: order.unit_price_minor,
        quantity: order.quantity,
        currency: order.currency,
        totalMinor: order.total_minor,
        commissionBasisMinor: order.commission_basis_minor,
        commissionSnapshotRequired: order.commission_snapshot_required,
        commissionPolicyVersion: order.commission_policy_version,
        commissionTransactionKind: order.commission_transaction_kind,
        commissionRateRuleVersion: order.commission_rate_rule_version,
        commissionRateBasisPoints: order.commission_rate_basis_points,
        commissionPayerRuleVersion: order.commission_payer_rule_version,
        commissionPayerTahawyRuleVersion: order.commission_payer_tahawy_rule_version,
        commissionPayer: order.commission_payer,
        commissionSplitRuleVersion: order.commission_split_rule_version,
        commissionTotalMinor: order.commission_total_minor,
        buyerCommissionMinor: order.buyer_commission_minor,
        sellerCommissionMinor: order.seller_commission_minor,
        buyerPayableTotalMinor: order.buyer_payable_total_minor,
        sellerNetMinor: order.seller_net_minor,
      })) {
        return {
          ok: false as const,
          message: "لا يمكن إكمال الطلب ماليًا لأن لقطة العمولة المشتركة غير موجودة أو لا تطابق سعر التاجر وسياسة 2.5% المعتمدة. تم إيقاف التخصيص للمراجعة دون إنشاء قيود مالية.",
        };
      }
      const hasUnversionedTahawyPayerData = order.commission_payer_tahawy_rule_version === null
        && [order.commission_total_tahawy,order.buyer_commission_tahawy,order.seller_commission_tahawy,
          order.budget_surplus_remainder_tahawy,order.commission_payer_tahawy_snapshot_json,
          order.commission_payer_tahawy_snapshot_sha256].some(value => value !== null);
      if (hasUnversionedTahawyPayerData) {
        return {ok:false as const,message:"بيانات توزيع TAHAWY موجودة دون إصدار أو لقطة أصلية موثقة؛ أوقفنا الإتمام دون إنشاء قيود مالية."};
      }
      let originalPayerTahawySnapshot: ReturnType<typeof snapshotCommissionPayerTahawyOrderLine> | null = null;
      if (order.commission_payer_tahawy_rule_version !== null) {
        try {
          if (order.commission_payer_tahawy_rule_version !== COMMISSION_PAYER_TAHAWY_RULE_VERSION) throw new Error("unsupported payer rule");
          originalPayerTahawySnapshot = snapshotCommissionPayerTahawyOrderLine({
            lineId:order.idempotency_key,merchantId:user.id,unitPriceMinor:order.unit_price_minor,
            quantity:order.quantity,currency:order.currency,
            currencyMinorUnitPrecision:order.currency_minor_unit_precision!,
            currencyDefinitionVersionId:order.currency_definition_version_id!,
          });
          const expectedPayerJson=JSON.stringify(originalPayerTahawySnapshot);
          if (order.commission_total_tahawy!==originalPayerTahawySnapshot.commissionTahawy
            || order.buyer_commission_tahawy!==originalPayerTahawySnapshot.buyerCommissionTahawy
            || order.seller_commission_tahawy!==originalPayerTahawySnapshot.sellerCommissionTahawy
            || order.budget_surplus_remainder_tahawy!==originalPayerTahawySnapshot.budgetSurplusRemainderTahawy
            || order.commission_payer_tahawy_snapshot_json!==expectedPayerJson
            || order.commission_payer_tahawy_snapshot_sha256!==await digestHex(expectedPayerJson)) {
            throw new Error("payer snapshot mismatch");
          }
        } catch {
          return {ok:false as const,message:"لقطة توزيع TAHAWY للطلب غير مكتملة أو تغيرت؛ أوقفنا الإتمام دون إنشاء قيود مالية."};
        }
      }
      const originalOrderQuantity = order.quantity;
      const adjustmentResult = await db.prepare(
        "SELECT id,sequence_number,accepted_quantity,remaining_quantity,actor_user_id,actor_role,original_snapshot_sha256,adjustment_snapshot_sha256,created_at,payer_rule_version,original_payer_commission_total_tahawy,original_payer_buyer_commission_tahawy,original_payer_seller_commission_tahawy,previous_remaining_payer_commission_total_tahawy,previous_remaining_payer_buyer_commission_tahawy,previous_remaining_payer_seller_commission_tahawy,remaining_payer_commission_total_tahawy,remaining_payer_buyer_commission_tahawy,remaining_payer_seller_commission_tahawy,adjustment_cancelled_payer_commission_total_tahawy,adjustment_cancelled_payer_buyer_commission_tahawy,adjustment_cancelled_payer_seller_commission_tahawy,cancelled_payer_commission_total_tahawy,cancelled_payer_buyer_commission_tahawy,cancelled_payer_seller_commission_tahawy FROM order_quantity_adjustments WHERE order_id=? ORDER BY sequence_number ASC",
      ).bind(order.id).all<{
        id:string;sequence_number:number;accepted_quantity:number;remaining_quantity:number;actor_user_id:string;actor_role:"customer"|"merchant";
        original_snapshot_sha256:string;adjustment_snapshot_sha256:string;created_at:string;
        payer_rule_version:string|null;original_payer_commission_total_tahawy:string|null;
        original_payer_buyer_commission_tahawy:string|null;original_payer_seller_commission_tahawy:string|null;
        previous_remaining_payer_commission_total_tahawy:string|null;previous_remaining_payer_buyer_commission_tahawy:string|null;
        previous_remaining_payer_seller_commission_tahawy:string|null;remaining_payer_commission_total_tahawy:string|null;
        remaining_payer_buyer_commission_tahawy:string|null;remaining_payer_seller_commission_tahawy:string|null;
        adjustment_cancelled_payer_commission_total_tahawy:string|null;adjustment_cancelled_payer_buyer_commission_tahawy:string|null;
        adjustment_cancelled_payer_seller_commission_tahawy:string|null;cancelled_payer_commission_total_tahawy:string|null;
        cancelled_payer_buyer_commission_tahawy:string|null;cancelled_payer_seller_commission_tahawy:string|null;
      }>();
      if (adjustmentResult.success !== true || !Array.isArray(adjustmentResult.results)) {
        return {ok:false as const,message:"تعذر تأكيد قراءة سجل تعديلات الكمية؛ أوقفنا الإتمام دون إنشاء قيود مالية."};
      }
      const quantityAdjustments = adjustmentResult.results;
      const cancelledQuantity = quantityAdjustments.reduce((sum,row)=>sum+row.accepted_quantity,0);
      if (!Number.isSafeInteger(cancelledQuantity) || cancelledQuantity < 0 || cancelledQuantity >= originalOrderQuantity
        || quantityAdjustments.some((row,index)=>row.remaining_quantity !== originalOrderQuantity
          - quantityAdjustments.slice(0,index+1).reduce((total,item)=>total+item.accepted_quantity,0))) {
        return {ok:false as const,message:"سجل تعديلات الكمية غير متسق مع الكمية الأصلية؛ أوقفنا الإتمام للمراجعة دون إنشاء قيود مالية."};
      }
      const remainingOrderQuantity = originalOrderQuantity-cancelledQuantity;
      let effectivePayerTahawySnapshot = originalPayerTahawySnapshot;
      if (originalPayerTahawySnapshot) {
        try {
          let previousPayerSnapshot = originalPayerTahawySnapshot;
          for (const adjustment of quantityAdjustments) {
            const revisedPayer = reviseCommissionPayerTahawyOrderLine({
              original:originalPayerTahawySnapshot,
              remainingQuantity:adjustment.remaining_quantity,
            });
            const deltaTotal=BigInt(previousPayerSnapshot.commissionTahawy)-BigInt(revisedPayer.remaining.commissionTahawy);
            const deltaBuyer=BigInt(previousPayerSnapshot.buyerCommissionTahawy)-BigInt(revisedPayer.remaining.buyerCommissionTahawy);
            const deltaSeller=BigInt(previousPayerSnapshot.sellerCommissionTahawy)-BigInt(revisedPayer.remaining.sellerCommissionTahawy);
            const hasPersistedTahawyAdjustment = [
              adjustment.payer_rule_version,adjustment.original_payer_commission_total_tahawy,
              adjustment.original_payer_buyer_commission_tahawy,adjustment.original_payer_seller_commission_tahawy,
              adjustment.previous_remaining_payer_commission_total_tahawy,adjustment.previous_remaining_payer_buyer_commission_tahawy,
              adjustment.previous_remaining_payer_seller_commission_tahawy,adjustment.remaining_payer_commission_total_tahawy,
              adjustment.remaining_payer_buyer_commission_tahawy,adjustment.remaining_payer_seller_commission_tahawy,
              adjustment.adjustment_cancelled_payer_commission_total_tahawy,adjustment.adjustment_cancelled_payer_buyer_commission_tahawy,
              adjustment.adjustment_cancelled_payer_seller_commission_tahawy,adjustment.cancelled_payer_commission_total_tahawy,
              adjustment.cancelled_payer_buyer_commission_tahawy,adjustment.cancelled_payer_seller_commission_tahawy,
            ].some(value=>value!==null);
            if (deltaTotal<=0n || deltaBuyer<=0n || deltaSeller<=0n
              || deltaBuyer!==deltaSeller || deltaBuyer+deltaSeller!==deltaTotal) {
              throw new Error("TAHAWY quantity-adjustment deltas do not conserve the derived snapshot");
            }
            if (!hasPersistedTahawyAdjustment) {
              // Pre-activation snapshotless adjustments remain immutable and keep
              // NULL TAHAWY fields even after this order is activated in place.
              if (!snapshotlessActivationExists) throw new Error("TAHAWY adjustment evidence is missing without a snapshotless activation event");
            } else if (adjustment.payer_rule_version!==COMMISSION_PAYER_TAHAWY_RULE_VERSION
              || adjustment.original_payer_commission_total_tahawy!==originalPayerTahawySnapshot.commissionTahawy
              || adjustment.original_payer_buyer_commission_tahawy!==originalPayerTahawySnapshot.buyerCommissionTahawy
              || adjustment.original_payer_seller_commission_tahawy!==originalPayerTahawySnapshot.sellerCommissionTahawy
              || adjustment.previous_remaining_payer_commission_total_tahawy!==previousPayerSnapshot.commissionTahawy
              || adjustment.previous_remaining_payer_buyer_commission_tahawy!==previousPayerSnapshot.buyerCommissionTahawy
              || adjustment.previous_remaining_payer_seller_commission_tahawy!==previousPayerSnapshot.sellerCommissionTahawy
              || adjustment.remaining_payer_commission_total_tahawy!==revisedPayer.remaining.commissionTahawy
              || adjustment.remaining_payer_buyer_commission_tahawy!==revisedPayer.remaining.buyerCommissionTahawy
              || adjustment.remaining_payer_seller_commission_tahawy!==revisedPayer.remaining.sellerCommissionTahawy
              || adjustment.adjustment_cancelled_payer_commission_total_tahawy!==deltaTotal.toString()
              || adjustment.adjustment_cancelled_payer_buyer_commission_tahawy!==deltaBuyer.toString()
              || adjustment.adjustment_cancelled_payer_seller_commission_tahawy!==deltaSeller.toString()
              || adjustment.cancelled_payer_commission_total_tahawy!==revisedPayer.cancelledCommissionTahawy
              || adjustment.cancelled_payer_buyer_commission_tahawy!==revisedPayer.cancelledBuyerCommissionTahawy
              || adjustment.cancelled_payer_seller_commission_tahawy!==revisedPayer.cancelledSellerCommissionTahawy) {
              throw new Error("TAHAWY quantity-adjustment evidence does not match deterministic reconstruction");
            }
            previousPayerSnapshot=revisedPayer.remaining;
          }
          effectivePayerTahawySnapshot=previousPayerSnapshot;
        } catch {
          return {ok:false as const,message:"سجل فروق TAHAWY للإلغاء الجزئي غير مكتمل أو لا يطابق اللقطة الأصلية؛ أوقفنا الإتمام دون إنشاء قيود مالية."};
        }
      } else if (quantityAdjustments.some(row => row.payer_rule_version!==null)) {
        return {ok:false as const,message:"سجل تعديل الكمية يحمل لقطة TAHAWY دون وجود لقطة أصلية مطابقة؛ أوقفنا الإتمام للمراجعة."};
      }
      const quantityAdjustmentEvidenceSha256 = await digestHex(JSON.stringify(quantityAdjustments));
      if (cancelledQuantity > 0) {
        let revised;
        try {
          revised = reviseBuyerPaidCommissionOrderSnapshot({
            original:{
              unitPriceMinor:order.unit_price_minor,quantity:originalOrderQuantity,currency:order.currency,
              totalMinor:order.total_minor,commissionBasisMinor:order.commission_basis_minor,
              commissionSnapshotRequired:order.commission_snapshot_required,
              commissionPolicyVersion:order.commission_policy_version,
              commissionTransactionKind:order.commission_transaction_kind,
              commissionRateRuleVersion:order.commission_rate_rule_version,
              commissionRateBasisPoints:order.commission_rate_basis_points,
              commissionPayerRuleVersion:order.commission_payer_rule_version,
              commissionPayerTahawyRuleVersion:order.commission_payer_tahawy_rule_version,
              commissionPayer:order.commission_payer,commissionSplitRuleVersion:order.commission_split_rule_version,
              commissionTotalMinor:order.commission_total_minor,buyerCommissionMinor:order.buyer_commission_minor,
              sellerCommissionMinor:order.seller_commission_minor,buyerPayableTotalMinor:order.buyer_payable_total_minor,
              sellerNetMinor:order.seller_net_minor,
            },
            remainingQuantity:remainingOrderQuantity,
          });
        } catch {
          return {ok:false as const,message:"تعذر إعادة اشتقاق لقطة العمولة للكمية المتبقية مع الحفاظ على سياسة المشتري والبائع؛ أوقفنا الإتمام للمراجعة."};
        }
        order = {
          ...order,
          quantity:remainingOrderQuantity,
          total_minor:revised.remainingGrossMinor,
          commission_basis_minor:revised.remainingGrossMinor,
          commission_total_minor:revised.remainingCommissionMinor,
          buyer_commission_minor:revised.remainingBuyerCommissionMinor,
          seller_commission_minor:revised.remainingSellerCommissionMinor,
          buyer_payable_total_minor:revised.remainingBuyerPayableTotalMinor,
          seller_net_minor:revised.remainingSellerNetMinor,
        };
      }
      if (order.status === "fulfilled") {
        const heldVault = await db.prepare("SELECT id,payload_json,payload_sha256,snapshot_sha256,fulfillment_guard_event_id,destination_policy_version,destination_plan_sha256,destination_plan_status,currency,currency_minor_unit_precision,currency_definition_version_id,gross_minor,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,tahawy_rate_rule_version,tahawy_split_rule_version,tahawy_tree_weighting_rule_version,payer_commission_tahawy_rule_version,payer_commission_total_tahawy,payer_buyer_commission_tahawy,payer_seller_commission_tahawy,payer_budget_surplus_remainder_tahawy,payer_snapshot_json,payer_snapshot_sha256,effective_payer_commission_total_tahawy,effective_payer_buyer_commission_tahawy,effective_payer_seller_commission_tahawy,effective_payer_budget_surplus_remainder_tahawy,effective_payer_snapshot_json,effective_payer_snapshot_sha256 FROM commission_pending_vault WHERE order_id=?")
          .bind(order.id).first<{
            id:string;payload_json:string;payload_sha256:string;snapshot_sha256:string;fulfillment_guard_event_id:string;
            destination_policy_version:string|null;destination_plan_sha256:string|null;destination_plan_status:"not_snapshotted"|"snapshot_approved_pending";
            currency:string;currency_minor_unit_precision:number;currency_definition_version_id:string;gross_minor:number;
            commission_tahawy:string|null;project_share_tahawy:string|null;referral_tree_share_tahawy:string|null;
            transaction_referral_share_tahawy:string|null;association_share_tahawy:string|null;
            tahawy_rate_rule_version:string|null;tahawy_split_rule_version:string|null;tahawy_tree_weighting_rule_version:string|null;
            payer_commission_tahawy_rule_version:string|null;payer_commission_total_tahawy:string|null;
            payer_buyer_commission_tahawy:string|null;payer_seller_commission_tahawy:string|null;
            payer_budget_surplus_remainder_tahawy:string|null;payer_snapshot_json:string|null;payer_snapshot_sha256:string|null;
            effective_payer_commission_total_tahawy:string|null;effective_payer_buyer_commission_tahawy:string|null;
            effective_payer_seller_commission_tahawy:string|null;effective_payer_budget_surplus_remainder_tahawy:string|null;
            effective_payer_snapshot_json:string|null;effective_payer_snapshot_sha256:string|null;
          }>();
        if (heldVault) {
          let payloadValid:boolean;
          try {
            const parsed=JSON.parse(heldVault.payload_json) as {
              schemaVersion?:number;snapshot?:Record<string,unknown>;
              tahawyPolicy?:{plan?:{commissionTahawy?:string;projectTahawy?:string;associationTahawy?:string;
                referralTreeTahawy?:string;transactionReferralTahawy?:string;totalAccountedTahawy?:string;
                rateRuleVersion?:string;splitRuleVersion?:string;treeWeightingRuleVersion?:string;lines?:unknown[]};
                planSha256?:string;evidenceSha256?:string;status?:string};
            };
            const components=parsed.snapshot?.tahawyComponents as Record<string,unknown>|undefined;
            const snapshotAdjustmentIds=parsed.snapshot?.quantityAdjustmentIds;
            const adjustmentEvidenceValid=Array.isArray(snapshotAdjustmentIds)
              && JSON.stringify(snapshotAdjustmentIds)===JSON.stringify(quantityAdjustments.map(row=>row.id))
              && parsed.snapshot?.quantityAdjustmentsSha256===quantityAdjustmentEvidenceSha256
              && parsed.snapshot?.originalQuantity===originalOrderQuantity
              && parsed.snapshot?.cancelledQuantity===cancelledQuantity
              && parsed.snapshot?.quantity===order.quantity;
            const payerSnapshotValid=order.commission_payer_tahawy_rule_version===null
               ? heldVault.payer_commission_tahawy_rule_version===null
                 && heldVault.payer_commission_total_tahawy===null
                 && heldVault.payer_buyer_commission_tahawy===null
                 && heldVault.payer_seller_commission_tahawy===null
                 && heldVault.payer_budget_surplus_remainder_tahawy===null
                 && heldVault.payer_snapshot_json===null && heldVault.payer_snapshot_sha256===null
                 && heldVault.effective_payer_commission_total_tahawy===null
                 && heldVault.effective_payer_buyer_commission_tahawy===null
                 && heldVault.effective_payer_seller_commission_tahawy===null
                 && heldVault.effective_payer_budget_surplus_remainder_tahawy===null
                 && heldVault.effective_payer_snapshot_json===null && heldVault.effective_payer_snapshot_sha256===null
                 && parsed.snapshot?.commissionPayerTahawyRuleVersion===null
                 && parsed.snapshot?.effectiveCommissionPayerTahawySnapshotJson===null
               : heldVault.payer_commission_tahawy_rule_version===order.commission_payer_tahawy_rule_version
                 && heldVault.payer_commission_total_tahawy===order.commission_total_tahawy
                 && heldVault.payer_buyer_commission_tahawy===order.buyer_commission_tahawy
                 && heldVault.payer_seller_commission_tahawy===order.seller_commission_tahawy
                 && heldVault.payer_budget_surplus_remainder_tahawy===order.budget_surplus_remainder_tahawy
                 && heldVault.payer_snapshot_json===order.commission_payer_tahawy_snapshot_json
                 && heldVault.payer_snapshot_sha256===order.commission_payer_tahawy_snapshot_sha256
                 && parsed.snapshot?.commissionPayerTahawyRuleVersion===order.commission_payer_tahawy_rule_version
                 && parsed.snapshot?.commissionTotalTahawy===order.commission_total_tahawy
                 && parsed.snapshot?.buyerCommissionTahawy===order.buyer_commission_tahawy
                 && parsed.snapshot?.sellerCommissionTahawy===order.seller_commission_tahawy
                 && parsed.snapshot?.budgetSurplusRemainderTahawy===order.budget_surplus_remainder_tahawy
                 && parsed.snapshot?.commissionPayerTahawySnapshotJson===order.commission_payer_tahawy_snapshot_json
                 && parsed.snapshot?.commissionPayerTahawySnapshotSha256===order.commission_payer_tahawy_snapshot_sha256
                 && typeof heldVault.payer_snapshot_json==="string"
                 && await digestHex(heldVault.payer_snapshot_json)===heldVault.payer_snapshot_sha256
                 && heldVault.effective_payer_commission_total_tahawy===effectivePayerTahawySnapshot?.commissionTahawy
                 && heldVault.effective_payer_commission_total_tahawy===heldVault.commission_tahawy
                 && heldVault.effective_payer_buyer_commission_tahawy===effectivePayerTahawySnapshot?.buyerCommissionTahawy
                 && heldVault.effective_payer_seller_commission_tahawy===effectivePayerTahawySnapshot?.sellerCommissionTahawy
                 && heldVault.effective_payer_budget_surplus_remainder_tahawy===effectivePayerTahawySnapshot?.budgetSurplusRemainderTahawy
                 && parsed.snapshot?.effectiveCommissionTotalTahawy===effectivePayerTahawySnapshot?.commissionTahawy
                 && parsed.snapshot?.effectiveBuyerCommissionTahawy===effectivePayerTahawySnapshot?.buyerCommissionTahawy
                 && parsed.snapshot?.effectiveSellerCommissionTahawy===effectivePayerTahawySnapshot?.sellerCommissionTahawy
                 && parsed.snapshot?.effectiveBudgetSurplusRemainderTahawy===effectivePayerTahawySnapshot?.budgetSurplusRemainderTahawy
                 && heldVault.effective_payer_snapshot_json===JSON.stringify(effectivePayerTahawySnapshot)
                 && parsed.snapshot?.effectiveCommissionPayerTahawySnapshotJson===heldVault.effective_payer_snapshot_json
                 && parsed.snapshot?.effectiveCommissionPayerTahawySnapshotSha256===heldVault.effective_payer_snapshot_sha256
                 && typeof heldVault.effective_payer_snapshot_json==="string"
                 && await digestHex(heldVault.effective_payer_snapshot_json)===heldVault.effective_payer_snapshot_sha256;
             const tahawySnapshotValid=heldVault.destination_policy_version===COMMISSION_DESTINATION_POLICY_V2
              ? parsed.snapshot?.commissionTahawy===heldVault.commission_tahawy
                && parsed.snapshot?.tahawyRateRuleVersion===heldVault.tahawy_rate_rule_version
                && parsed.snapshot?.tahawySplitRuleVersion===heldVault.tahawy_split_rule_version
                && parsed.snapshot?.tahawyTreeWeightingRuleVersion===heldVault.tahawy_tree_weighting_rule_version
                && components?.project===heldVault.project_share_tahawy
                && components?.association===heldVault.association_share_tahawy
                && components?.referralTree===heldVault.referral_tree_share_tahawy
                && components?.transactionReferral===heldVault.transaction_referral_share_tahawy
                && parsed.tahawyPolicy?.plan?.commissionTahawy===heldVault.commission_tahawy
                && !!parsed.tahawyPolicy?.planSha256 && !!parsed.tahawyPolicy?.evidenceSha256
              : heldVault.commission_tahawy===null && parsed.tahawyPolicy?.status==="not_snapshotted";
            payloadValid=parsed.schemaVersion===1 && !!parsed.snapshot && adjustmentEvidenceValid && payerSnapshotValid && tahawySnapshotValid
              && await digestHex(heldVault.payload_json)===heldVault.payload_sha256
              && await digestHex(JSON.stringify(parsed.snapshot))===heldVault.snapshot_sha256
              && parsed.snapshot.orderId===order.id && parsed.snapshot.merchantId===user.id
              && parsed.snapshot.grossMinor===order.commission_basis_minor
              && parsed.snapshot.currency===order.currency
              && heldVault.gross_minor===order.commission_basis_minor
              && heldVault.currency===order.currency
              && heldVault.currency_minor_unit_precision===order.currency_minor_unit_precision
              && heldVault.currency_definition_version_id===order.currency_definition_version_id
              && parsed.snapshot.commissionTotalMinor===order.commission_total_minor
              && parsed.snapshot.buyerCommissionMinor===order.buyer_commission_minor
              && parsed.snapshot.sellerCommissionMinor===order.seller_commission_minor
              && parsed.snapshot.buyerPayableTotalMinor===order.buyer_payable_total_minor
              && parsed.snapshot.sellerNetMinor===order.seller_net_minor;
          } catch { payloadValid=false; }
          const [guard,routeEvidence,destinationCommit,tahawyCommit,v4TahawyCommit,v4TahawyLines,v4TahawySurplus,horizontalEligibilityRows,canonicalLedgerProjection]=await Promise.all([
            db.prepare("SELECT COUNT(*) AS count FROM order_events WHERE id=? AND order_id=? AND event_type='commission_vault_held'")
              .bind(heldVault.fulfillment_guard_event_id,order.id).first<{count:number}>(),
            db.prepare("SELECT (SELECT COUNT(*) FROM stockout_route_order_intents WHERE order_id=?) AS intent_count,(SELECT COUNT(*) FROM stockout_route_vault_fulfilled_evidence WHERE order_id=?) AS evidence_count,(SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE order_id=? AND status='fulfilled') AS session_count,(SELECT COUNT(*) FROM stockout_route_chain_events WHERE order_id=? AND to_status='fulfilled' AND idempotency_key='journey-fulfilled:' || ?) AS event_count")
              .bind(order.id,order.id,order.id,order.id,order.id).first<{intent_count:number;evidence_count:number;session_count:number;event_count:number}>(),
            db.prepare("SELECT c.plan_sha256,c.evidence_sha256,c.line_count,c.total_minor,c.surplus_line_count,c.surplus_total_minor,(SELECT COUNT(*) FROM commission_pending_destination_lines l WHERE l.vault_id=c.vault_id) AS actual_line_count,(SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_destination_lines l WHERE l.vault_id=c.vault_id) AS actual_total_minor,(SELECT COUNT(*) FROM commission_pending_destination_lines l WHERE l.vault_id=c.vault_id AND l.destination='budget_surplus') AS actual_surplus_line_count,(SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_destination_lines l WHERE l.vault_id=c.vault_id AND l.destination='budget_surplus') AS actual_surplus_line_total_minor,(SELECT COUNT(*) FROM commission_pending_budget_surplus_entries b WHERE b.vault_id=c.vault_id) AS actual_surplus_count,(SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_budget_surplus_entries b WHERE b.vault_id=c.vault_id) AS actual_surplus_total_minor FROM commission_pending_destination_plan_commits c WHERE c.vault_id=? AND c.order_id=? LIMIT 2")
              .bind(heldVault.id,order.id).all<{plan_sha256:string;evidence_sha256:string;line_count:number;total_minor:number;surplus_line_count:number;surplus_total_minor:number;actual_line_count:number;actual_total_minor:number;actual_surplus_line_count:number;actual_surplus_line_total_minor:number;actual_surplus_count:number;actual_surplus_total_minor:number}>(),

            db.prepare("SELECT c.plan_sha256,c.evidence_sha256,c.line_count,c.total_input_tahawy,c.total_accounted_tahawy,c.project_total_tahawy,c.association_total_tahawy,c.vertical_total_tahawy,c.horizontal_total_tahawy,(SELECT COUNT(*) FROM commission_pending_tahawy_lines l WHERE l.vault_id=c.vault_id) AS actual_line_count,(SELECT COUNT(*) FROM commission_ledger_entries e JOIN commission_pending_tahawy_lines l ON l.id=e.line_id WHERE l.vault_id=c.vault_id AND e.unit_domain='tahawy_units') AS actual_ledger_count FROM commission_pending_tahawy_plan_commits c WHERE c.vault_id=? AND c.order_id=? LIMIT 2")
              .bind(heldVault.id,order.id).all<{
                plan_sha256:string;evidence_sha256:string;line_count:number;total_input_tahawy:string;total_accounted_tahawy:string;
                project_total_tahawy:string;association_total_tahawy:string;vertical_total_tahawy:string;horizontal_total_tahawy:string;
                actual_line_count:number;actual_ledger_count:number;
              }>(),
            db.prepare(`SELECT p.source_destination_commit_id,p.source_currency,p.source_currency_minor_unit_precision,
              p.source_currency_definition_version_id,p.vertical_pool_tahawy,p.horizontal_pool_tahawy,
              p.total_input_tahawy,p.total_accounted_tahawy,p.evidence_json,p.evidence_sha256,
              p.source_fulfillment_evidence_sha256,p.plan_json,p.plan_sha256,p.line_count,
              c.plan_sha256 AS committed_plan_sha256,c.evidence_sha256 AS committed_evidence_sha256,
              c.line_count AS committed_line_count,c.total_input_tahawy AS committed_total_input_tahawy,
              c.vertical_pool_tahawy AS committed_vertical_pool_tahawy,
              c.horizontal_pool_tahawy AS committed_horizontal_pool_tahawy,
              c.surplus_line_count,
              (SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_lines l WHERE l.plan_id=p.id) AS actual_line_count,
              (SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_lines l WHERE l.plan_id=p.id AND l.disposition='budget_surplus') AS actual_surplus_line_count,
              (SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_budget_surplus_entries b WHERE b.plan_id=p.id) AS actual_surplus_count
              FROM commission_pending_referral_v4_tahawy_plans p
              JOIN commission_pending_referral_v4_tahawy_plan_commits c ON c.plan_id=p.id
              JOIN commission_pending_referral_v4_plans cp ON cp.vault_id=p.vault_id AND cp.order_id=p.order_id
              JOIN commission_pending_referral_v4_plan_commits cc ON cc.plan_id=cp.id
              JOIN commission_pending_destination_plan_commits dc ON dc.vault_id=p.vault_id AND dc.order_id=p.order_id
              WHERE p.vault_id=? AND p.order_id=? LIMIT 2`).bind(heldVault.id,order.id).all<{
                source_destination_commit_id:string;source_currency:string;source_currency_minor_unit_precision:number;
                source_currency_definition_version_id:string;vertical_pool_tahawy:string;horizontal_pool_tahawy:string;
                total_input_tahawy:string;total_accounted_tahawy:string;evidence_json:string;evidence_sha256:string;
                source_fulfillment_evidence_sha256:string;plan_json:string;plan_sha256:string;line_count:number;
                committed_plan_sha256:string;committed_evidence_sha256:string;committed_line_count:number;
                committed_total_input_tahawy:string;committed_vertical_pool_tahawy:string;committed_horizontal_pool_tahawy:string;
                surplus_line_count:number;actual_line_count:number;actual_surplus_line_count:number;actual_surplus_count:number;
              }>(),
            db.prepare(`SELECT line_index,mechanism,subpath,recipient_id,disposition,disposition_reason,
              amount_tahawy,depth_from_root FROM commission_pending_referral_v4_tahawy_lines
              WHERE vault_id=? AND order_id=? ORDER BY line_index ASC`)
              .bind(heldVault.id,order.id).all<{
                line_index:number;mechanism:string;subpath:string|null;recipient_id:string|null;
                disposition:string;disposition_reason:string;amount_tahawy:string;depth_from_root:number|null;
              }>(),
            db.prepare(`SELECT mechanism,amount_tahawy,reason,line_id
              FROM commission_pending_referral_v4_tahawy_budget_surplus_entries
              WHERE vault_id=? AND order_id=? ORDER BY line_id ASC`)
              .bind(heldVault.id,order.id).all<{
                mechanism:string;amount_tahawy:string;reason:string;line_id:string;
              }>(),
            db.prepare("SELECT COUNT(*) AS count FROM commission_pending_horizontal_referral_eligibility_decisions WHERE vault_id=? AND order_id=?")
              .bind(heldVault.id,order.id).first<{count:number}>(),
            db.prepare(`SELECT
              (SELECT COUNT(*) FROM commission_ledger_entries e
                JOIN commission_pending_vault v ON v.id=?
                WHERE e.order_id=v.order_id
                  OR e.source_id IN (
                    v.id,v.id||':buyer',v.id||':seller',v.id||':tahawy:hold',
                    v.id||':commission-total-tahawy',v.id||':buyer-payer-tahawy',v.id||':seller-payer-tahawy'
                  )
                  OR EXISTS (
                    SELECT 1 FROM commission_pending_tahawy_lines l
                    WHERE l.vault_id=v.id AND (
                      e.source_id=v.id||':tahawy:line:'||l.id OR e.line_id=l.id
                    )
                  )
                  OR EXISTS (
                    SELECT 1 FROM commission_pending_destination_lines l
                    WHERE l.vault_id=v.id AND (e.source_id=l.id OR e.line_id=l.id)
                  )
                  OR EXISTS (
                    SELECT 1 FROM commission_pending_referral_v4_lines l
                    WHERE l.vault_id=v.id AND (e.source_id=l.id OR e.line_id=l.id)
                  )
                  OR EXISTS (
                    SELECT 1 FROM commission_allocations a
                    WHERE a.order_id=v.order_id AND e.source_id=a.id
                  )) AS ledger_related_count,
              (SELECT COUNT(*) FROM commission_ledger_entries e
                JOIN commission_pending_vault v ON v.id=?
                WHERE e.source_table='commission_pending_vault'
                  AND (e.order_id=v.order_id
                    OR e.source_id IN (
                      v.id,v.id||':buyer',v.id||':seller',v.id||':tahawy:hold',
                      v.id||':commission-total-tahawy',v.id||':buyer-payer-tahawy',v.id||':seller-payer-tahawy'
                    )
                    OR EXISTS (
                      SELECT 1 FROM commission_pending_tahawy_lines l
                      WHERE l.vault_id=v.id AND (
                        e.source_id=v.id||':tahawy:line:'||l.id OR e.line_id=l.id
                      )
                    ))) AS vault_source_count,
              (SELECT
                (SELECT COUNT(*) FROM commission_ledger_entries e JOIN commission_pending_vault v ON v.id=?
                  WHERE e.order_id=v.order_id AND e.source_table='commission_pending_vault' AND e.unit_domain='currency_minor'
                    AND e.id='commission-hold:'||v.id AND e.source_id=v.id AND e.line_id IS NULL
                    AND e.idempotency_key='commission-ledger:hold:'||v.id AND e.created_at IS v.created_at
                    AND e.entry_kind='commission_hold' AND e.account_code='commission_pending'
                    AND e.component='commission_total' AND e.recipient_id IS NULL
                    AND e.disposition IS v.state AND e.reason IS NULL
                    AND e.currency IS v.currency AND e.currency_minor_unit_precision IS v.currency_minor_unit_precision
                    AND e.currency_definition_version_id IS v.currency_definition_version_id
                    AND e.amount_minor IS v.commission_total_minor AND e.amount_tahawy IS NULL
                    AND e.source_currency IS NULL AND e.source_currency_minor_unit_precision IS NULL
                    AND e.source_currency_definition_version_id IS NULL AND e.source_amount_minor IS NULL
                    AND e.direction='memo' AND e.commission_policy_version IS v.commission_policy_version
                    AND e.destination_policy_version IS v.destination_policy_version
                    AND (e.source_sha256 IS v.payload_sha256 OR e.source_sha256 IS NULL))
                +
                (SELECT COUNT(*) FROM commission_ledger_entries e JOIN commission_pending_vault v ON v.id=?
                  WHERE e.order_id=v.order_id AND e.source_table='commission_pending_vault' AND e.unit_domain='currency_minor'
                    AND e.id='commission-buyer-payer:'||v.id AND e.source_id=v.id||':buyer' AND e.line_id IS NULL
                    AND e.idempotency_key='commission-ledger:buyer-payer:'||v.id AND e.created_at IS v.created_at
                    AND e.entry_kind='entitlement' AND e.account_code='buyer_commission'
                    AND e.component='buyer_payer' AND e.recipient_id IS NULL
                    AND e.disposition IS v.state AND e.reason IS NULL
                    AND e.currency IS v.currency AND e.currency_minor_unit_precision IS v.currency_minor_unit_precision
                    AND e.currency_definition_version_id IS v.currency_definition_version_id
                    AND e.amount_minor IS v.buyer_commission_minor AND e.amount_tahawy IS NULL
                    AND e.source_currency IS NULL AND e.source_currency_minor_unit_precision IS NULL
                    AND e.source_currency_definition_version_id IS NULL AND e.source_amount_minor IS NULL
                    AND e.direction='memo' AND e.commission_policy_version IS v.commission_policy_version
                    AND e.destination_policy_version IS v.destination_policy_version
                    AND (e.source_sha256 IS v.payload_sha256 OR e.source_sha256 IS NULL))
                +
                (SELECT COUNT(*) FROM commission_ledger_entries e JOIN commission_pending_vault v ON v.id=?
                  WHERE e.order_id=v.order_id AND e.source_table='commission_pending_vault' AND e.unit_domain='currency_minor'
                    AND e.id='commission-seller-payer:'||v.id AND e.source_id=v.id||':seller' AND e.line_id IS NULL
                    AND e.idempotency_key='commission-ledger:seller-payer:'||v.id AND e.created_at IS v.created_at
                    AND e.entry_kind='entitlement' AND e.account_code='seller_commission'
                    AND e.component='seller_payer' AND e.recipient_id IS NULL
                    AND e.disposition IS v.state AND e.reason IS NULL
                    AND e.currency IS v.currency AND e.currency_minor_unit_precision IS v.currency_minor_unit_precision
                    AND e.currency_definition_version_id IS v.currency_definition_version_id
                    AND e.amount_minor IS v.seller_commission_minor AND e.amount_tahawy IS NULL
                    AND e.source_currency IS NULL AND e.source_currency_minor_unit_precision IS NULL
                    AND e.source_currency_definition_version_id IS NULL AND e.source_amount_minor IS NULL
                    AND e.direction='memo' AND e.commission_policy_version IS v.commission_policy_version
                    AND e.destination_policy_version IS v.destination_policy_version
                    AND (e.source_sha256 IS v.payload_sha256 OR e.source_sha256 IS NULL))
              ) AS exact_vault_currency_count,
              (SELECT COUNT(*) FROM commission_pending_destination_lines l
                WHERE l.vault_id=?) AS destination_line_count,
              (SELECT COUNT(*) FROM commission_ledger_entries e
                JOIN commission_pending_vault v ON v.id=?
                WHERE e.source_table='commission_pending_destination_lines'
                  AND (e.order_id=v.order_id OR e.source_id IN (
                    SELECT l.id FROM commission_pending_destination_lines l WHERE l.vault_id=v.id
                  ) OR e.line_id IN (
                    SELECT l.id FROM commission_pending_destination_lines l WHERE l.vault_id=v.id
                  ))) AS destination_ledger_count,
              (SELECT COUNT(*) FROM commission_pending_destination_lines l
                JOIN commission_pending_vault v ON v.id=l.vault_id
                JOIN commission_ledger_entries e ON e.id='commission-entry:'||l.id
                  AND e.source_table='commission_pending_destination_lines'
                  AND e.source_id=l.id AND e.line_id=l.id AND e.order_id=l.order_id
                  AND e.idempotency_key='commission-ledger:entitlement:'||l.id AND e.created_at IS l.created_at
                  AND (e.source_sha256 IS v.payload_sha256 OR e.source_sha256 IS NULL)
                  AND e.entry_kind='entitlement'
                  AND e.account_code=CASE l.destination
                    WHEN 'project' THEN 'swenetr_project'
                    WHEN 'association' THEN 'merchant_association'
                    WHEN 'vertical_merchant' THEN 'vertical_merchant'
                    WHEN 'vertical_customer' THEN 'vertical_customer'
                    WHEN 'horizontal_merchant' THEN 'horizontal_merchant'
                    ELSE 'budget_surplus' END
                  AND e.component=CASE WHEN l.destination='budget_surplus' THEN 'budget_surplus' ELSE l.source_component END
                  AND e.recipient_id IS l.recipient_id AND e.disposition IS l.disposition
                  AND e.reason IS l.reason AND e.unit_domain='currency_minor'
                  AND e.currency IS l.currency
                  AND e.currency_minor_unit_precision IS l.currency_minor_unit_precision
                  AND e.currency_definition_version_id IS l.currency_definition_version_id
                  AND e.amount_minor IS l.amount_minor AND e.amount_tahawy IS NULL
                  AND e.source_currency IS NULL AND e.source_currency_minor_unit_precision IS NULL
                  AND e.source_currency_definition_version_id IS NULL AND e.source_amount_minor IS NULL
                  AND e.direction='memo' AND e.commission_policy_version IS NULL AND e.destination_policy_version IS l.policy_version
                WHERE l.vault_id=? AND l.order_id=?) AS exact_destination_currency_count,
              (SELECT COUNT(*) FROM commission_ledger_entries e
                JOIN commission_pending_vault v ON v.id=?
                WHERE e.source_table='commission_pending_vault' AND e.unit_domain='tahawy_units'
                  AND (e.order_id=v.order_id
                    OR e.source_id IN (
                      v.id||':tahawy:hold',v.id||':commission-total-tahawy',
                      v.id||':buyer-payer-tahawy',v.id||':seller-payer-tahawy'
                    )
                    OR EXISTS (
                      SELECT 1 FROM commission_pending_tahawy_lines l
                      WHERE l.vault_id=v.id AND (
                        e.source_id=v.id||':tahawy:line:'||l.id OR e.line_id=l.id
                      )
                    ))) AS vault_tahawy_count,
              (SELECT COUNT(*) FROM commission_pending_tahawy_lines l
                WHERE l.vault_id=?) AS tahawy_line_count,
              (SELECT COUNT(*) FROM commission_pending_tahawy_lines l
                JOIN commission_pending_vault v ON v.id=l.vault_id
                JOIN commission_ledger_entries e ON e.id='commission-tahawy-entry:'||l.id
                  AND e.source_table='commission_pending_vault'
                  AND e.source_id=v.id||':tahawy:line:'||l.id
                  AND e.order_id=l.order_id AND e.line_id=l.id
                  AND e.idempotency_key IS l.idempotency_key AND e.created_at IS l.created_at
                  AND e.entry_kind='entitlement'
                  AND e.account_code=CASE
                    WHEN l.disposition='held' THEN 'commission_pending'
                    WHEN l.destination='project' THEN 'swenetr_project'
                    WHEN l.destination='association' THEN 'merchant_association'
                    WHEN l.destination='vertical_merchant' THEN 'vertical_merchant'
                    WHEN l.destination='vertical_customer' THEN 'vertical_customer'
                    WHEN l.destination='horizontal_merchant' THEN 'horizontal_merchant'
                    ELSE 'budget_surplus' END
                  AND e.component IS l.component AND e.recipient_id IS l.recipient_id
                  AND e.disposition IS l.disposition AND e.reason IS l.reason
                  AND e.unit_domain='tahawy_units' AND e.currency IS NULL
                  AND e.currency_minor_unit_precision IS NULL AND e.currency_definition_version_id IS NULL
                  AND e.amount_minor IS NULL AND e.amount_tahawy IS l.amount_tahawy
                  AND e.source_currency IS v.currency
                  AND e.source_currency_minor_unit_precision IS v.currency_minor_unit_precision
                  AND e.source_currency_definition_version_id IS v.currency_definition_version_id
                  AND e.source_amount_minor IS CAST(v.gross_minor AS TEXT)
                  AND e.direction='memo' AND e.commission_policy_version IS v.commission_policy_version
                  AND e.destination_policy_version IS v.destination_policy_version
                  AND e.source_sha256 IS v.payload_sha256
                WHERE l.vault_id=? AND l.order_id=?) AS exact_tahawy_line_count,
              (SELECT COUNT(*) FROM commission_ledger_entries e
                WHERE e.id='commission-tahawy-hold:'||? AND e.order_id=?
                  AND e.source_table='commission_pending_vault' AND e.unit_domain='tahawy_units'
                  AND e.source_id=?||':tahawy:hold' AND e.line_id IS NULL
                  AND e.idempotency_key='commission-ledger:tahawy-hold:'||? AND e.created_at=(SELECT created_at FROM commission_pending_vault WHERE id=?)
                  AND e.entry_kind='commission_hold' AND e.account_code='commission_pending'
                  AND e.component='tahawy' AND e.recipient_id IS NULL
                  AND e.disposition='policy_review' AND e.reason IS NULL
                  AND e.amount_minor IS NULL AND e.amount_tahawy=?
                  AND e.currency IS NULL AND e.currency_minor_unit_precision IS NULL AND e.currency_definition_version_id IS NULL
                  AND e.source_currency=(SELECT currency FROM commission_pending_vault WHERE id=?)
                  AND e.source_currency_minor_unit_precision=(SELECT currency_minor_unit_precision FROM commission_pending_vault WHERE id=?)
                  AND e.source_currency_definition_version_id=(SELECT currency_definition_version_id FROM commission_pending_vault WHERE id=?)
                  AND e.source_amount_minor=CAST((SELECT gross_minor FROM commission_pending_vault WHERE id=?) AS TEXT)
                  AND e.direction='memo'
                  AND e.commission_policy_version=(SELECT commission_policy_version FROM commission_pending_vault WHERE id=?)
                  AND e.destination_policy_version=(SELECT destination_policy_version FROM commission_pending_vault WHERE id=?)
                  AND e.source_sha256=?) AS tahawy_hold_count,
              (SELECT COUNT(*) FROM commission_ledger_entries e
                WHERE e.order_id=? AND e.source_table='commission_pending_vault' AND e.unit_domain='tahawy_units'
                  AND (
                    (e.id='commission-hold-tahawy:'||? AND e.source_id=(SELECT id||':commission-total-tahawy' FROM commission_pending_vault WHERE id=?)
                      AND e.idempotency_key='commission-ledger:hold-tahawy:'||(SELECT id FROM commission_pending_vault WHERE id=?)
                      AND e.entry_kind='commission_hold' AND e.account_code='commission_pending'
                      AND e.component='commission_total' AND e.amount_tahawy=(SELECT effective_payer_commission_total_tahawy FROM commission_pending_vault WHERE id=?))
                    OR (e.id='commission-buyer-payer-tahawy:'||? AND e.source_id=(SELECT id||':buyer-payer-tahawy' FROM commission_pending_vault WHERE id=?)
                      AND e.idempotency_key='commission-ledger:buyer-payer-tahawy:'||(SELECT id FROM commission_pending_vault WHERE id=?)
                      AND e.entry_kind='entitlement' AND e.account_code='buyer_commission'
                      AND e.component='buyer_payer' AND e.amount_tahawy=(SELECT effective_payer_buyer_commission_tahawy FROM commission_pending_vault WHERE id=?))
                    OR (e.id='commission-seller-payer-tahawy:'||? AND e.source_id=(SELECT id||':seller-payer-tahawy' FROM commission_pending_vault WHERE id=?)
                      AND e.idempotency_key='commission-ledger:seller-payer-tahawy:'||(SELECT id FROM commission_pending_vault WHERE id=?)
                      AND e.entry_kind='entitlement' AND e.account_code='seller_commission'
                      AND e.component='seller_payer' AND e.amount_tahawy=(SELECT effective_payer_seller_commission_tahawy FROM commission_pending_vault WHERE id=?))
                  )
                  AND e.created_at=(SELECT created_at FROM commission_pending_vault WHERE id=?)
                  AND e.disposition=(SELECT state FROM commission_pending_vault WHERE id=?)
                  AND e.line_id IS NULL
                  AND e.recipient_id IS NULL AND e.reason='exact_equal_125bp_tahawy_payer_snapshot'
                  AND e.amount_minor IS NULL AND e.currency IS NULL
                  AND e.currency_minor_unit_precision IS NULL AND e.currency_definition_version_id IS NULL
                  AND e.source_sha256=(SELECT effective_payer_snapshot_sha256 FROM commission_pending_vault WHERE id=?)
                  AND e.source_currency=(SELECT currency FROM commission_pending_vault WHERE id=?)
                  AND e.source_currency_minor_unit_precision=(SELECT currency_minor_unit_precision FROM commission_pending_vault WHERE id=?)
                  AND e.source_currency_definition_version_id=(SELECT currency_definition_version_id FROM commission_pending_vault WHERE id=?)
                  AND e.source_amount_minor=CAST((SELECT gross_minor FROM commission_pending_vault WHERE id=?) AS TEXT)
                  AND e.direction='memo'
                  AND e.commission_policy_version=(SELECT commission_policy_version FROM commission_pending_vault WHERE id=?)
                  AND e.destination_policy_version=(SELECT destination_policy_version FROM commission_pending_vault WHERE id=?)) AS payer_tahawy_count,
              (SELECT COUNT(*) FROM commission_ledger_entries e
                JOIN commission_pending_vault v ON v.id=?
                WHERE e.source_table='commission_pending_referral_v4_lines'
                  AND (e.order_id=v.order_id OR e.source_id IN (
                    SELECT l.id FROM commission_pending_referral_v4_lines l WHERE l.vault_id=v.id
                  ) OR e.line_id IN (
                    SELECT l.id FROM commission_pending_referral_v4_lines l WHERE l.vault_id=v.id
                  ))) AS referral_v4_ledger_count,
              (SELECT COUNT(*) FROM commission_allocations a
                JOIN commission_pending_vault v ON v.id=?
                WHERE a.order_id=v.order_id) AS allocation_count,
              (SELECT COUNT(*) FROM commission_ledger_entries e
                JOIN commission_pending_vault v ON v.id=?
                WHERE e.source_table='commission_allocations'
                  AND (e.order_id=v.order_id OR e.source_id IN (
                    SELECT a.id FROM commission_allocations a WHERE a.order_id=v.order_id
                  ))) AS allocation_ledger_count,
              (SELECT COUNT(*) FROM commission_pending_referral_v4_lines l
                JOIN commission_pending_vault v ON v.id=?
                WHERE l.vault_id=v.id) AS referral_v4_line_count`)
              .bind(
                heldVault.id,heldVault.id,heldVault.id,heldVault.id,heldVault.id,
                heldVault.id,heldVault.id,heldVault.id,order.id,
                heldVault.id,heldVault.id,heldVault.id,order.id,
                heldVault.id,order.id,heldVault.id,heldVault.id,
                heldVault.id,heldVault.commission_tahawy,heldVault.id,heldVault.id,
                heldVault.id,heldVault.id,heldVault.id,heldVault.id,
                heldVault.payload_sha256,order.id,heldVault.id,heldVault.id,
                heldVault.id,heldVault.id,heldVault.id,heldVault.id,
                heldVault.id,heldVault.id,heldVault.id,heldVault.id,
                heldVault.id,heldVault.id,heldVault.id,heldVault.id,
                heldVault.id,heldVault.id,heldVault.id,heldVault.id,
                heldVault.id,heldVault.id,heldVault.id,heldVault.id,
                heldVault.id,heldVault.id,heldVault.id,
              ).first<{
                ledger_related_count:number;vault_source_count:number;exact_vault_currency_count:number;
                destination_line_count:number;destination_ledger_count:number;exact_destination_currency_count:number;
                vault_tahawy_count:number;tahawy_line_count:number;exact_tahawy_line_count:number;tahawy_hold_count:number;payer_tahawy_count:number;referral_v4_ledger_count:number;allocation_count:number;allocation_ledger_count:number;referral_v4_line_count:number;
              }>(),
          ]);
          const fulfillmentReadSets = [destinationCommit,tahawyCommit,v4TahawyCommit,v4TahawyLines,v4TahawySurplus];
          if (fulfillmentReadSets.some((result) => result.success !== true || !Array.isArray(result.results))) {
            return {ok:false as const,message:"تعذر تأكيد قراءة أدلة العمولة وTAHAWY؛ أوقفنا الإتمام دون إنشاء قيود مالية."};
          }
          let routeValid=routeEvidence?.intent_count===0
            ? routeEvidence.evidence_count===0 && routeEvidence.session_count===0 && routeEvidence.event_count===0
            : routeEvidence?.intent_count===1 && routeEvidence.evidence_count===1 && routeEvidence.session_count===1 && routeEvidence.event_count===1;
          try {
            const routePayload=JSON.parse(heldVault.payload_json) as {fulfillmentEvidence?:{
              routeIntent?:{id?:string;journey_id?:string|null;terminal_hop_id?:string|null;path_snapshot_sha256?:string|null}|null;
              routeFulfilledEvidenceId?:string|null;routeFulfilledEventId?:string|null;
              referralV3RoutePreflight?:{evidence?:{state?:string};journeyId?:string|null;intentId?:string|null;
                terminalHopId?:string|null;pathSnapshotJson?:string|null;pathSnapshotSha256?:string|null;
                hops?:Array<{hopId:string;journeyId:string;predecessorHopId:string|null;routeId:string;hopIndex:number;
                  originalProductId:string;originalMerchantId:string;receivingProductId:string;receivingMerchantId:string;
                  canonicalProductId:string;manufacturingYear:string;routeStatus:string}>}|null;
            }};
            const proof=routePayload.fulfillmentEvidence;
            const intent=proof?.routeIntent;
            const preflight=proof?.referralV3RoutePreflight;
            if(routeEvidence?.intent_count===0){
              routeValid=routeValid && !intent && proof?.routeFulfilledEvidenceId===null
                && proof?.routeFulfilledEventId===null && preflight?.evidence?.state==="verified_absent";
            } else {
              const evidenceId=proof?.routeFulfilledEvidenceId;
              const eventId=proof?.routeFulfilledEventId;
              const journeyId=preflight?.journeyId;
              const intentId=preflight?.intentId;
              const terminalHopId=preflight?.terminalHopId;
              const pathSha=preflight?.pathSnapshotSha256;
              const pathJson=preflight?.pathSnapshotJson;
              const expectedHops=preflight?.hops;
              const exactIds=[evidenceId,eventId,journeyId,intentId,terminalHopId,pathSha,pathJson,intent?.id,intent?.journey_id,intent?.terminal_hop_id,intent?.path_snapshot_sha256];
              if(exactIds.some((value)=>typeof value!=="string" || value.length===0)
                || preflight?.evidence?.state!=="verified_present"
                || intent?.id!==intentId || intent?.journey_id!==journeyId
                || intent?.terminal_hop_id!==terminalHopId || intent?.path_snapshot_sha256!==pathSha){
                routeValid=false;
              } else {
                const [exactEvidence,exactIntent,exactSession,exactEvent,exactHops]=await Promise.all([
                  db.prepare("SELECT COUNT(*) AS count FROM stockout_route_vault_fulfilled_evidence WHERE id=? AND vault_id=? AND order_id=? AND journey_id=? AND terminal_hop_id=? AND path_snapshot_sha256=?")
                    .bind(evidenceId,heldVault.id,order.id,journeyId,terminalHopId,pathSha).first<{count:number}>(),
                  db.prepare("SELECT COUNT(*) AS count FROM stockout_route_order_intents WHERE id=? AND order_id=? AND journey_id=? AND terminal_hop_id=? AND path_snapshot_sha256=?")
                    .bind(intentId,order.id,journeyId,terminalHopId,pathSha).first<{count:number}>(),
                  db.prepare("SELECT COUNT(*) AS count,path_snapshot_json FROM stockout_route_chain_sessions WHERE id=? AND order_id=? AND status='fulfilled' AND terminal_hop_id=? AND path_snapshot_sha256=?")
                    .bind(journeyId,order.id,terminalHopId,pathSha).first<{count:number;path_snapshot_json:string}>(),
                  db.prepare("SELECT COUNT(*) AS count FROM stockout_route_chain_events WHERE id=? AND journey_id=? AND order_id=? AND from_status='order_pending' AND to_status='fulfilled' AND idempotency_key=?")
                    .bind(eventId,journeyId,order.id,"journey-fulfilled:"+order.id).first<{count:number}>(),
                  db.prepare("SELECT id AS hop_id,journey_id,predecessor_hop_id,route_id,hop_index,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status_snapshot FROM stockout_route_chain_hops WHERE journey_id=? ORDER BY hop_index ASC,id ASC")
                    .bind(journeyId).all<{hop_id:string;journey_id:string;predecessor_hop_id:string|null;route_id:string;hop_index:number;
                      original_product_id:string;original_merchant_id:string;receiving_product_id:string;receiving_merchant_id:string;
                      canonical_product_id:string;manufacturing_year:string;route_status_snapshot:string}>(),
                ]);
                if (exactHops.success !== true || !Array.isArray(exactHops.results)) {
                  throw new Error("route hop evidence read was not confirmed");
                }
                const persistedHops=exactHops.results;
                const expectedHopMaterial=(expectedHops ?? []).map((hop)=>[
                  hop.hopId,hop.journeyId,hop.predecessorHopId,hop.routeId,hop.hopIndex,
                  hop.originalProductId,hop.originalMerchantId,hop.receivingProductId,hop.receivingMerchantId,
                  hop.canonicalProductId,hop.manufacturingYear,hop.routeStatus,
                ]);
                const persistedHopMaterial=persistedHops.map((hop)=>[
                  hop.hop_id,hop.journey_id,hop.predecessor_hop_id,hop.route_id,hop.hop_index,
                  hop.original_product_id,hop.original_merchant_id,hop.receiving_product_id,hop.receiving_merchant_id,
                  hop.canonical_product_id,hop.manufacturing_year,hop.route_status_snapshot,
                ]);
                const recomputedPathSha=await digestHex(pathJson as string);
                routeValid=routeValid && recomputedPathSha===pathSha
                  && exactEvidence?.count===1 && exactIntent?.count===1
                  && exactSession?.count===1 && exactSession.path_snapshot_json===pathJson
                  && exactEvent?.count===1 && expectedHops?.length===persistedHops.length
                  && JSON.stringify(expectedHopMaterial)===JSON.stringify(persistedHopMaterial);
              }
            }
          } catch { routeValid=false; }
          let destinationCommitValid:boolean;
          try {
            const parsed=JSON.parse(heldVault.payload_json) as {
              destinationPolicy?:{
                status?:string;policyVersion?:string;planSha256?:string;evidenceSha256?:string;
                plan?:{lines?:unknown[];totalAccountedMinor?:number};
              };
              fulfillmentEvidence?:Record<string,unknown>;
            };
            const policy=parsed.destinationPolicy;
            const fulfillmentEvidence=parsed.fulfillmentEvidence;
            const commits=destinationCommit.results ?? [];
            if (order.commission_destination_policy_version === COMMISSION_DESTINATION_POLICY_V2) {
              const commit=commits.length===1 ? commits[0] : null;
              destinationCommitValid=!!policy && policy.status==="snapshot_approved_pending"
                && policy.policyVersion===COMMISSION_DESTINATION_POLICY_V2
                && !!policy.plan && Array.isArray(policy.plan.lines)
                && typeof policy.plan.totalAccountedMinor==="number"
                && !!policy.planSha256 && !!policy.evidenceSha256
                && await digestHex(JSON.stringify(policy.plan))===policy.planSha256
                && !!fulfillmentEvidence
                && await digestHex(JSON.stringify({
                  verticalAncestryEvidence:fulfillmentEvidence.verticalAncestryEvidence,
                  channelAvailability:fulfillmentEvidence.channelAvailability,
                  associationIdentity:fulfillmentEvidence.associationIdentity,
                  associationCandidates:fulfillmentEvidence.associationCandidates,
                }))===policy.evidenceSha256
                && !!commit
                && heldVault.destination_policy_version===policy.policyVersion
                && heldVault.destination_plan_sha256===policy.planSha256
                && heldVault.destination_plan_status==="snapshot_approved_pending"
                && commit.plan_sha256===policy.planSha256
                && commit.evidence_sha256===policy.evidenceSha256
                && commit.line_count===policy.plan.lines.length
                && commit.total_minor===policy.plan.totalAccountedMinor
                && commit.total_minor===order.commission_total_minor
                && commit.actual_line_count===commit.line_count
                && commit.actual_total_minor===commit.total_minor
                && commit.surplus_line_count===commit.actual_surplus_line_count
                && commit.surplus_total_minor===commit.actual_surplus_line_total_minor
                && commit.surplus_line_count===commit.actual_surplus_count
                && commit.surplus_total_minor===commit.actual_surplus_total_minor;
            } else {
              destinationCommitValid=order.commission_destination_policy_version===null
                && heldVault.destination_policy_version===null
                && heldVault.destination_plan_sha256===null
                && heldVault.destination_plan_status==="not_snapshotted"
                && commits.length===0 && policy?.status==="not_snapshotted";
            }
          } catch { destinationCommitValid=false; }
          let referralV4CommitValid=false;
          try {
            const commits = (await db.prepare(`SELECT p.source_destination_commit_id,p.currency,p.currency_minor_unit_precision,
              p.currency_definition_version_id,p.vertical_pool_minor,p.horizontal_pool_minor,p.total_input_minor,
              p.total_accounted_minor,p.evidence_json,p.evidence_sha256,p.source_fulfillment_evidence_sha256,p.plan_json,p.plan_sha256,p.line_count,
              c.plan_sha256 AS committed_plan_sha256,c.evidence_sha256 AS committed_evidence_sha256,
              c.line_count AS committed_line_count,c.total_input_minor AS committed_total_input_minor,
              c.vertical_pool_minor AS committed_vertical_pool_minor,c.horizontal_pool_minor AS committed_horizontal_pool_minor,
              c.surplus_line_count,c.surplus_total_minor,
              (SELECT COUNT(*) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id) AS actual_line_count,
              (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id) AS actual_total_minor,
              (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND l.mechanism='vertical') AS actual_vertical_minor,
              (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND l.mechanism='horizontal') AS actual_horizontal_minor,
              (SELECT COUNT(*) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND l.disposition='budget_surplus') AS actual_surplus_line_count,
              (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND l.disposition='budget_surplus') AS actual_surplus_total_minor,
              (SELECT COUNT(*) FROM commission_pending_referral_v4_budget_surplus_entries b WHERE b.plan_id=p.id) AS actual_surplus_count,
              (SELECT COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_budget_surplus_entries b WHERE b.plan_id=p.id) AS actual_surplus_mirror_total_minor,
              (SELECT COUNT(*) FROM commission_pending_horizontal_referral_eligibility_decisions h WHERE h.vault_id=p.vault_id) AS actual_eligibility_count
              FROM commission_pending_referral_v4_plans p
              JOIN commission_pending_referral_v4_plan_commits c ON c.plan_id=p.id
              WHERE p.vault_id=? AND p.order_id=? LIMIT 2`).bind(heldVault.id,order.id).all<{
                source_destination_commit_id:string;currency:string;currency_minor_unit_precision:number;currency_definition_version_id:string;
                vertical_pool_minor:number;horizontal_pool_minor:number;total_input_minor:number;total_accounted_minor:number;
                evidence_json:string;evidence_sha256:string;source_fulfillment_evidence_sha256:string;plan_json:string;plan_sha256:string;line_count:number;
                committed_plan_sha256:string;committed_evidence_sha256:string;committed_line_count:number;committed_total_input_minor:number;
                committed_vertical_pool_minor:number;committed_horizontal_pool_minor:number;surplus_line_count:number;surplus_total_minor:number;
                actual_line_count:number;actual_total_minor:number;actual_vertical_minor:number;actual_horizontal_minor:number;
                actual_surplus_line_count:number;actual_surplus_total_minor:number;actual_surplus_count:number;actual_surplus_mirror_total_minor:number;
                actual_eligibility_count:number;
              }>());
            if (commits.success !== true || !Array.isArray(commits.results)) {
              throw new Error("V4 referral plan read was not confirmed");
            }
            const v4Rows=commits.results;
            const payload=JSON.parse(heldVault.payload_json) as {
              snapshot?:{customerUserId?:string|null};
              fulfillmentEvidence?:{
                referralV4OrderEvidence?:unknown;
                verticalAncestryEvidence?:{merchant?:unknown;customer?:unknown};
                channelAvailability?:{
                  horizontalReferralEvidenceVerified?:boolean;
                  horizontalReferralEligibilitySnapshotJson?:string|null;
                  horizontalReferralEligibilitySnapshotSha256?:string|null;
                  horizontalReferralEligibilityDecisions?:Array<Record<string,unknown>>;
                };
                referralV3RoutePreflight?:unknown;
                routeFulfilledEvidenceId?:string|null;routeFulfilledEventId?:string|null;
              };
              destinationPolicy?:{plan?:{lines?:Array<{sourceComponent:string;amountMinor:number}>}};
            };
            if(order.commission_destination_policy_version===COMMISSION_DESTINATION_POLICY_V2){
              const row=v4Rows.length===1?v4Rows[0]:null;
              if(row && payload.fulfillmentEvidence?.referralV4OrderEvidence
                && payload.fulfillmentEvidence.verticalAncestryEvidence?.merchant
                && payload.fulfillmentEvidence.channelAvailability
                && payload.fulfillmentEvidence.referralV3RoutePreflight){
                const fulfillment=payload.fulfillmentEvidence;
                const verticalEvidence=fulfillment.verticalAncestryEvidence!;
                const availability=fulfillment.channelAvailability!;
                const originalCustomerId=payload.snapshot?.customerUserId;
                if(originalCustomerId!==null && typeof originalCustomerId!=="string")
                  throw new Error("immutable fulfillment snapshot is missing its original customer identity");
                const guestClaimEvidence=originalCustomerId===null && order.customer_user_id!==null
                  ? await db.prepare("SELECT COUNT(*) AS count FROM guest_order_claim_evidence WHERE order_id=? AND customer_user_id=?")
                    .bind(order.id,order.customer_user_id).first<{count:number}>()
                  : null;
                const customerIdentityMatches=originalCustomerId===order.customer_user_id
                  || (originalCustomerId===null && order.customer_user_id!==null && guestClaimEvidence?.count===1);
                if(!customerIdentityMatches)
                  throw new Error("current order identity is not bound to its immutable fulfillment customer snapshot");
                const rebuiltEvidence=await buildPendingReferralV4FulfillmentEvidence({
                  orderId:order.id,
                  orderProductId:order.product_id,
                  merchantId:user.id,
                  customerId:originalCustomerId,
                  merchantPath:verticalEvidence.merchant as never,
                  customerPath:originalCustomerId!==null
                    ? verticalEvidence.customer as never
                    : null,
                  routePreflight:fulfillment.referralV3RoutePreflight as never,
                  horizontalEvidenceVerified:typeof availability.horizontalReferralEvidenceVerified === "boolean"
                    ? availability.horizontalReferralEvidenceVerified
                    : typeof availability.horizontalReferralEligibilitySnapshotSha256 === "string",
                  canonicalProductId:order.canonical_product_id ?? null,
                  eligibilitySnapshotJson:availability.horizontalReferralEligibilitySnapshotJson ?? null,
                  eligibilitySnapshotSha256:availability.horizontalReferralEligibilitySnapshotSha256 ?? "",
                  eligibilityDecisions:(availability.horizontalReferralEligibilityDecisions ?? []).map((decision)=>({
                    ...decision,
                    id:"horizontal-referral-eligibility-preflight:"+fulfilledOrderId+":"+String(decision.routeHopId ?? ""),
                  })) as never,
                  fulfilledEvidenceId:fulfillment.routeFulfilledEvidenceId ?? null,
                  fulfilledEventId:fulfillment.routeFulfilledEventId ?? null,
                });
                if(JSON.stringify(rebuiltEvidence.orderEvidence)!==JSON.stringify(fulfillment.referralV4OrderEvidence))
                  throw new Error("V4 canonical evidence does not match the immutable source envelope");
                const verified=validateReferralV3OrderEvidence(fulfillment.referralV4OrderEvidence as never);
                const evidenceSha=await digestReferralV3OrderEvidenceSnapshot(verified);
                const sourceLines=payload.destinationPolicy?.plan?.lines ?? [];
                const expectedEligibilityCount=availability.horizontalReferralEligibilityDecisions?.length ?? 0;
                const sourceVertical=sourceLines.filter((line)=>line.sourceComponent==="vertical").reduce((sum,line)=>sum+line.amountMinor,0);
                const sourceHorizontal=sourceLines.filter((line)=>line.sourceComponent==="horizontal").reduce((sum,line)=>sum+line.amountMinor,0);
                const sourceCommit=destinationCommit.results?.length===1?destinationCommit.results[0]:null;
                const plan=JSON.parse(row.plan_json) as {snapshotCanonicalMaterial?:string;totalInputMinor?:number;totalAccountedMinor?:number;lines?:unknown[]};
                referralV4CommitValid= row.source_destination_commit_id===heldVault.id+":destination-plan-commit"
                  && row.currency===order.currency
                  && row.currency_minor_unit_precision===order.currency_minor_unit_precision
                  && row.currency_definition_version_id===order.currency_definition_version_id
                  && row.evidence_json===verified.snapshotCanonicalMaterial
                  && row.evidence_sha256===evidenceSha
                  && !!sourceCommit && row.source_fulfillment_evidence_sha256===sourceCommit.evidence_sha256
                  && row.vertical_pool_minor===sourceVertical && row.horizontal_pool_minor===sourceHorizontal
                  && await digestHex(row.plan_json)===row.plan_sha256
                  && plan.snapshotCanonicalMaterial===row.evidence_json
                  && plan.totalInputMinor===row.total_input_minor
                  && plan.totalAccountedMinor===row.total_accounted_minor
                  && row.total_input_minor===row.vertical_pool_minor+row.horizontal_pool_minor
                  && row.vertical_pool_minor===row.actual_vertical_minor
                  && row.horizontal_pool_minor===row.actual_horizontal_minor
                  && row.line_count===plan.lines?.length
                  && row.line_count===row.actual_line_count
                  && row.total_input_minor===row.actual_total_minor
                  && row.plan_sha256===row.committed_plan_sha256
                  && row.evidence_sha256===row.committed_evidence_sha256
                  && row.line_count===row.committed_line_count
                  && row.total_input_minor===row.committed_total_input_minor
                  && row.vertical_pool_minor===row.committed_vertical_pool_minor
                  && row.horizontal_pool_minor===row.committed_horizontal_pool_minor
                  && row.surplus_line_count===row.actual_surplus_line_count
                  && row.surplus_total_minor===row.actual_surplus_total_minor
                  && row.surplus_line_count===row.actual_surplus_count
                  && row.surplus_total_minor===row.actual_surplus_mirror_total_minor
                  && row.actual_eligibility_count===expectedEligibilityCount;
              }
            } else {
              const count=await db.prepare("SELECT COUNT(*) AS count FROM commission_pending_referral_v4_plans WHERE vault_id=?")
                .bind(heldVault.id).first<{count:number}>();
              referralV4CommitValid=(count?.count ?? 0)===0 && v4Rows.length===0;
            }
          } catch { referralV4CommitValid=false; }
          let tahawyCommitValid:boolean;
          try {
            const payload=JSON.parse(heldVault.payload_json) as {
              destinationPolicy?:{evidenceSha256?:string};
              tahawyPolicy?:{
                status?:string;planSha256?:string;evidenceSha256?:string;
                plan?:{
                  commissionTahawy?:string;totalAccountedTahawy?:string;projectTahawy?:string;
                  associationTahawy?:string;referralTreeTahawy?:string;transactionReferralTahawy?:string;
                  rateRuleVersion?:string;splitRuleVersion?:string;treeWeightingRuleVersion?:string;lines?:unknown[];
                };
              };
            };
            const commits=tahawyCommit.results ?? [];
            if(order.commission_destination_policy_version===COMMISSION_DESTINATION_POLICY_V2){
              const commit=commits.length===1?commits[0]:null;
              const policy=payload.tahawyPolicy;
              const plan=policy?.plan;
              const expectedTahawy=splitCommissionTahawy(calculateCommissionTahawy(BigInt(order.commission_basis_minor!)));
              tahawyCommitValid=!!commit && !!policy && !!plan && Array.isArray(plan.lines)
                && !!policy.planSha256 && await digestHex(JSON.stringify(plan))===policy.planSha256
                && policy.evidenceSha256===payload.destinationPolicy?.evidenceSha256
                && policy.evidenceSha256===commit.evidence_sha256
                && plan.commissionTahawy===calculateCommissionTahawy(BigInt(order.commission_basis_minor!)).toString()
                && plan.totalAccountedTahawy===plan.commissionTahawy
                && plan.projectTahawy===expectedTahawy.projectTahawy.toString()
                && plan.associationTahawy===expectedTahawy.associationTahawy.toString()
                && plan.referralTreeTahawy===expectedTahawy.referralTreeTahawy.toString()
                && plan.transactionReferralTahawy===expectedTahawy.transactionReferralTahawy.toString()
                && plan.rateRuleVersion===heldVault.tahawy_rate_rule_version
                && plan.splitRuleVersion===heldVault.tahawy_split_rule_version
                && plan.treeWeightingRuleVersion===heldVault.tahawy_tree_weighting_rule_version
                && plan.treeWeightingRuleVersion===order.referral_tree_rule_version
                && heldVault.commission_tahawy===plan.commissionTahawy
                && heldVault.project_share_tahawy===plan.projectTahawy
                && heldVault.association_share_tahawy===plan.associationTahawy
                && heldVault.referral_tree_share_tahawy===plan.referralTreeTahawy
                && heldVault.transaction_referral_share_tahawy===plan.transactionReferralTahawy
                && commit.plan_sha256===policy.planSha256
                && commit.line_count===plan.lines.length
                && commit.line_count===commit.actual_line_count
                && commit.line_count===commit.actual_ledger_count
                && commit.total_input_tahawy===plan.commissionTahawy
                && commit.total_accounted_tahawy===plan.totalAccountedTahawy
                && commit.project_total_tahawy===plan.projectTahawy
                && commit.association_total_tahawy===plan.associationTahawy
                && commit.vertical_total_tahawy===plan.referralTreeTahawy
                && commit.horizontal_total_tahawy===plan.transactionReferralTahawy;
            } else {
              const count=await db.prepare("SELECT COUNT(*) AS count FROM commission_pending_tahawy_plan_commits WHERE vault_id=?")
                .bind(heldVault.id).first<{count:number}>();
              tahawyCommitValid=(count?.count ?? 0)===0 && commits.length===0
                && heldVault.commission_tahawy===null && heldVault.project_share_tahawy===null
                && heldVault.referral_tree_share_tahawy===null && heldVault.transaction_referral_share_tahawy===null
                && heldVault.association_share_tahawy===null
                && heldVault.tahawy_rate_rule_version===null && heldVault.tahawy_split_rule_version===null
                && heldVault.tahawy_tree_weighting_rule_version===null
                && payload.tahawyPolicy?.status==="not_snapshotted";
            }
          } catch { tahawyCommitValid=false; }
          let v4TahawyCommitValid:boolean;
          try {
            if (v4TahawyCommit.success !== true || !Array.isArray(v4TahawyCommit.results)) {
              throw new Error("V4 TAHAWY plan read was not confirmed");
            }
            const rows=v4TahawyCommit.results;
            const row=rows.length===1?rows[0]:null;
            const payload=JSON.parse(heldVault.payload_json) as {
              snapshot?:{tahawyComponents?:{referralTree?:string;transactionReferral?:string}};
              destinationPolicy?:{evidenceSha256?:string};
              fulfillmentEvidence?:{referralV4OrderEvidence?:unknown};
            };
            const currencyRows=await db.prepare("SELECT evidence_json,evidence_sha256,source_fulfillment_evidence_sha256 FROM commission_pending_referral_v4_plans WHERE vault_id=? AND order_id=? LIMIT 2")
              .bind(heldVault.id,order.id).all<{evidence_json:string;evidence_sha256:string;source_fulfillment_evidence_sha256:string}>();
            if (currencyRows.success !== true || !Array.isArray(currencyRows.results)) {
                throw new Error("V4 currency plan read was not confirmed");
              }
              const currencyRow=currencyRows.results.length===1?currencyRows.results[0]:null;
            const plan=row?JSON.parse(row.plan_json) as {
              policyVersion?:string;evidenceRuleVersion?:string;treeWeightingRuleVersion?:string;
              orderId?:string;snapshotCanonicalMaterial?:string;poolTransfers?:unknown[];
              totalInputTahawy?:string;totalAccountedTahawy?:string;
              lines?:Array<{mechanism:string;subpath:string|null;recipientId:string|null;disposition:string;
                dispositionReason:string;amountTahawy:string;depthFromRoot:number|null}>;
            }:null;
            if (v4TahawyLines.success !== true || !Array.isArray(v4TahawyLines.results)) {
              throw new Error("V4 TAHAWY line read was not confirmed");
            }
            const lines=v4TahawyLines.results;
            const expectedLines=plan?.lines ?? [];
            const canonicalRows=lines.map(line=>({
              line_index:line.line_index,mechanism:line.mechanism,subpath:line.subpath,
              recipient_id:line.recipient_id,disposition:line.disposition,
              disposition_reason:line.disposition_reason,amount_tahawy:line.amount_tahawy,
              depth_from_root:line.depth_from_root,
            }));
            const expectedRows=expectedLines.map((line,index)=>({
              line_index:index,mechanism:line.mechanism,subpath:line.subpath,
              recipient_id:line.recipientId,disposition:line.disposition,
              disposition_reason:line.dispositionReason,amount_tahawy:line.amountTahawy,
              depth_from_root:line.depthFromRoot,
            }));
            const sumByMechanism=(mechanism:string)=>expectedLines
              .filter(line=>line.mechanism===mechanism)
              .reduce((sum,line)=>sum+BigInt(line.amountTahawy),0n).toString();
            const total=expectedLines.reduce((sum,line)=>sum+BigInt(line.amountTahawy),0n).toString();
            const canonicalTahawy=(value:unknown)=>typeof value==="string" && /^(0|[1-9][0-9]*)$/.test(value);
            if (v4TahawySurplus.success !== true || !Array.isArray(v4TahawySurplus.results)) {
              throw new Error("V4 TAHAWY surplus read was not confirmed");
            }
            const surplusRows=v4TahawySurplus.results;
            const expectedSurplus=expectedLines.map((line,index)=>({line,index}))
              .filter(item=>item.line.disposition==="budget_surplus")
              .map(({line,index})=>({
                line_id:heldVault.id+":referral-v4:tahawy_units:line:"+index,
                mechanism:line.mechanism,amount_tahawy:line.amountTahawy,reason:line.dispositionReason,
              }))
              .sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
            const actualSurplus=surplusRows.map(line=>({
              line_id:line.line_id,mechanism:line.mechanism,amount_tahawy:line.amount_tahawy,reason:line.reason,
            })).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
            const verified=plan?.snapshotCanonicalMaterial && currencyRow
              ? validateReferralV3OrderEvidence(payload.fulfillmentEvidence?.referralV4OrderEvidence as never)
              : null;
            const recomputedEvidenceSha=verified?await digestReferralV3OrderEvidenceSnapshot(verified):null;
            v4TahawyCommitValid=!!row && !!plan && !!currencyRow
              && row.source_destination_commit_id===heldVault.id+":destination-plan-commit"
              && row.source_currency===order.currency
              && row.source_currency_minor_unit_precision===order.currency_minor_unit_precision
              && row.source_currency_definition_version_id===order.currency_definition_version_id
              && canonicalTahawy(row.vertical_pool_tahawy) && canonicalTahawy(row.horizontal_pool_tahawy)
              && canonicalTahawy(row.total_input_tahawy) && canonicalTahawy(row.total_accounted_tahawy)
              && expectedLines.every(line=>canonicalTahawy(line.amountTahawy))
              && row.vertical_pool_tahawy===heldVault.referral_tree_share_tahawy
              && row.horizontal_pool_tahawy===heldVault.transaction_referral_share_tahawy
              && row.vertical_pool_tahawy===payload.snapshot?.tahawyComponents?.referralTree
              && row.horizontal_pool_tahawy===payload.snapshot?.tahawyComponents?.transactionReferral
              && row.source_fulfillment_evidence_sha256===destinationCommit.results?.[0]?.evidence_sha256
              && row.evidence_json===currencyRow.evidence_json
              && row.evidence_sha256===currencyRow.evidence_sha256
              && row.evidence_sha256===recomputedEvidenceSha
              && row.plan_sha256===row.committed_plan_sha256
              && await digestHex(row.plan_json)===row.plan_sha256
              && row.plan_sha256===row.committed_plan_sha256
              && row.evidence_sha256===row.committed_evidence_sha256
              && row.line_count===row.committed_line_count
              && row.line_count===row.actual_line_count
              && row.line_count===expectedLines.length
              && row.total_input_tahawy===row.total_accounted_tahawy
              && row.total_input_tahawy===row.committed_total_input_tahawy
              && row.vertical_pool_tahawy===row.committed_vertical_pool_tahawy
              && row.horizontal_pool_tahawy===row.committed_horizontal_pool_tahawy
              && row.total_input_tahawy===plan.totalInputTahawy
              && row.total_accounted_tahawy===plan.totalAccountedTahawy
              && total===row.total_input_tahawy
              && sumByMechanism("vertical")===row.vertical_pool_tahawy
              && sumByMechanism("horizontal")===row.horizontal_pool_tahawy
              && Array.isArray(plan.lines)
              && plan.policyVersion==="referral-settlement-v4-independent-vertical-horizontal-pools"
              && plan.evidenceRuleVersion==="referral-channel-v3-sole-available-mechanism-transfer"
              && (plan.treeWeightingRuleVersion===REGISTRATION_TREE_RULE_V1 || plan.treeWeightingRuleVersion===REGISTRATION_TREE_RULE_V2)
              && plan.treeWeightingRuleVersion===heldVault.tahawy_tree_weighting_rule_version
              && plan.orderId===order.id && plan.snapshotCanonicalMaterial===row.evidence_json
              && Array.isArray(plan.poolTransfers) && plan.poolTransfers.length===0
              && JSON.stringify(canonicalRows)===JSON.stringify(expectedRows)
              && row.actual_surplus_line_count===row.surplus_line_count
              && row.surplus_line_count===expectedSurplus.length
              && row.actual_surplus_count===row.surplus_line_count
              && JSON.stringify(actualSurplus)===JSON.stringify(expectedSurplus);
            if(order.commission_destination_policy_version===null){
              const count=await db.prepare("SELECT COUNT(*) AS count FROM commission_pending_referral_v4_tahawy_plans WHERE vault_id=?")
                .bind(heldVault.id).first<{count:number}>();
              v4TahawyCommitValid=(count?.count ?? 0)===0 && rows.length===0
                && (v4TahawyLines.results?.length ?? 0)===0
                && (v4TahawySurplus.results?.length ?? 0)===0;
            }
          } catch { v4TahawyCommitValid=false; }
          let horizontalEligibilityValid:boolean;
          try {
            const envelope=JSON.parse(heldVault.payload_json) as {fulfillmentEvidence?:{
              channelAvailability?:{horizontalReferralEligibilityDecisions?:unknown[]};
            }};
            const expected=envelope.fulfillmentEvidence?.channelAvailability?.horizontalReferralEligibilityDecisions;
            horizontalEligibilityValid=Array.isArray(expected)
              && expected.length===horizontalEligibilityRows?.count;
          } catch { horizontalEligibilityValid=false; }
          const hasExactPayerTahawySnapshot=heldVault.payer_commission_tahawy_rule_version==="commission-payer-v3-equal-125bp-tahawy";
          const expectedPayerTahawyLedgerCount=hasExactPayerTahawySnapshot ? 3 : 0;
          // Exact v3 payer responsibility is journaled in TAHAWY units; legacy snapshots retain three currency-domain payer memo rows.
          const expectedVaultCurrencyLedgerCount=hasExactPayerTahawySnapshot ? 0 : 3;
          // Exact payer snapshots predate destination-policy V2 in some orders; only V2 creates the separate commission TAHAWY hold.
          const hasDestinationTahawySnapshot=heldVault.destination_policy_version===COMMISSION_DESTINATION_POLICY_V2;
          const expectedTahawyHoldCount=hasDestinationTahawySnapshot ? 1 : 0;
          const canonicalLedgerValid=!!canonicalLedgerProjection
            && canonicalLedgerProjection.ledger_related_count===expectedVaultCurrencyLedgerCount+canonicalLedgerProjection.destination_line_count+canonicalLedgerProjection.tahawy_line_count+expectedTahawyHoldCount+expectedPayerTahawyLedgerCount
            && canonicalLedgerProjection.vault_source_count===expectedVaultCurrencyLedgerCount+canonicalLedgerProjection.tahawy_line_count+expectedTahawyHoldCount+expectedPayerTahawyLedgerCount
            && canonicalLedgerProjection.exact_vault_currency_count===expectedVaultCurrencyLedgerCount
            && canonicalLedgerProjection.destination_ledger_count===canonicalLedgerProjection.destination_line_count
            && canonicalLedgerProjection.exact_destination_currency_count===canonicalLedgerProjection.destination_line_count
            && canonicalLedgerProjection.exact_tahawy_line_count===canonicalLedgerProjection.tahawy_line_count
            && canonicalLedgerProjection.tahawy_hold_count===expectedTahawyHoldCount
            && canonicalLedgerProjection.payer_tahawy_count===expectedPayerTahawyLedgerCount
            && canonicalLedgerProjection.referral_v4_ledger_count===0
            && canonicalLedgerProjection.allocation_count===0
            && canonicalLedgerProjection.allocation_ledger_count===0
            && canonicalLedgerProjection.vault_tahawy_count===canonicalLedgerProjection.tahawy_line_count+expectedTahawyHoldCount+expectedPayerTahawyLedgerCount
            && (hasDestinationTahawySnapshot || (
              canonicalLedgerProjection.destination_line_count===0
              && canonicalLedgerProjection.tahawy_line_count===0
              && canonicalLedgerProjection.referral_v4_line_count===0
            ));
          if(!payloadValid || guard?.count!==1 || !horizontalEligibilityValid || !routeValid || !destinationCommitValid || !referralV4CommitValid || !tahawyCommitValid || !v4TahawyCommitValid || !canonicalLedgerValid)
            return {ok:false as const,message:"الطلب مكتمل مع مخزن عمولة معلقة، لكن تعذر إثبات سلامة بصمة المخزن أو خطة التوزيع أو أدلة المسار؛ أوقفنا إعادة التأكيد للمراجعة."};
          return {ok:true as const,message:"الطلب مكتمل بالفعل؛ تم التحقق من مخزن العمولة المعلقة دون إنشاء قيود توزيع أو تكرار أي سجل."};
        }
      }
      if (order.status === "fulfilled") {
        // Current v5 orders must replay through their pending-vault evidence above.
        // Falling through to the legacy allocation reader would accept an incomplete
        // modern fulfillment footprint when its canonical vault is missing.
        if (order.commission_policy_version === SHARED_COMMISSION_POLICY_VERSION
          || order.commission_destination_policy_version === COMMISSION_DESTINATION_POLICY_V2) {
          return { ok:false as const, message:"تعذر العثور على مخزن العمولة المعتمد لطلب حديث؛ أوقفنا إعادة التأكيد بدلاً من الرجوع إلى دفتر التخصيص التاريخي." };
        }
        // Historical orders retain their read-only legacy replay path. No new
        // allocation or ledger rows are created by this compatibility branch.
        const expectedCommissionMinor = calculateCommissionMinor(order.commission_basis_minor!);
        const baseExpected = calculateFixedCommissionComponents(expectedCommissionMinor);
        const replayAllocation = await loadFulfilledOrderReplayAllocation(db as never, order.id);
        if (!replayAllocation || ![
          REFERRAL_CHANNEL_RULE_VERSION_V1,REFERRAL_CHANNEL_RULE_VERSION_V2,
        ].includes(replayAllocation.referral_channel_rule_version)
          || replayAllocation.referral_tree_rule_version !== order.referral_tree_rule_version) {
          return { ok:false as const, message:"إصدار توزيع الإحالة غير معروف؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        const replayV3EnrollmentIds = await loadReferralV3ReplayEnrollmentIds(db as never, replayAllocation.id, order.id);
        const replayV3Enrollment = { results: replayV3EnrollmentIds };
        if (!Array.isArray(replayV3Enrollment.results) || replayV3Enrollment.results.length > 1) {
          return { ok:false as const, message:"سجل اشتراك V3 غير حاسم؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        if (replayV3Enrollment.results.length === 1
          && order.referral_distribution_policy_version !== REFERRAL_DISTRIBUTION_POLICY_V2) {
          return { ok:false as const, message:"اشتراك V3 غير متوافق مع إصدار سياسة التوزيع المحفوظ للطلب؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        const replayVerticalSnapshot = order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2
          && replayV3Enrollment.results.length === 0
          ? await loadReferralV2VerticalEvidenceSnapshot(db, {
              orderId:order.id,allocationId:replayAllocation.id,merchantId:user.id,
              customerId:customerUserId,treeRuleVersion:order.referral_tree_rule_version,
              distributionPolicyVersion:REFERRAL_DISTRIBUTION_POLICY_V2,
            })
          : null;
        if (order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2
          && replayV3Enrollment.results.length === 0 && !replayVerticalSnapshot) {
          return { ok:false as const, message:"لقطة أدلة V2 الرأسية غير موجودة أو غير صالحة؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        const channelAvailability = await loadOrderReferralChannelAvailability(
          db,{...order,referral_distribution_policy_version:order.referral_distribution_policy_version!},user.id,"fulfilled",replayAllocation.id,replayVerticalSnapshot ?? undefined,
          replayV3Enrollment.results.length === 1,
        );
        if (!channelAvailability.routeValid) {
          return { ok:false as const, message:"تعذر إثبات مسار الإحالة المحفوظ؛ أوقفنا إعادة اعتماد التسوية للمراجعة." };
        }
        const baseExpectedTahawy = splitCommissionTahawy(calculateCommissionTahawy(BigInt(order.commission_basis_minor!)));
        const v3Enrollment = replayV3Enrollment.results.length === 1
          ? await loadReferralV3ReplayEnrollment(db as never, replayAllocation.id, order.id)
          : null;
        if (replayV3Enrollment.results.length === 1 && !v3Enrollment) {
          return { ok:false as const, message:"تعذر تحميل سجل سياسة V3 المرتبط بالتخصيص؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        let expected: typeof baseExpected;
        let expectedTahawy: typeof baseExpectedTahawy;
        if (v3Enrollment) {
          const v3Pools = resolveAndValidateReferralV3ReplayAllocation(v3Enrollment, {
            currency: order.currency,
            treeWeightingRuleVersion: order.referral_tree_rule_version!,
            verticalSourcePoolMinor: baseExpected.referralTreeShareMinor,
            horizontalSourcePoolMinor: baseExpected.transactionReferralShareMinor,
            verticalSourcePoolTahawy: baseExpectedTahawy.referralTreeTahawy.toString(),
            horizontalSourcePoolTahawy: baseExpectedTahawy.transactionReferralTahawy.toString(),
            horizontalReferralRuleVersion: replayAllocation.horizontal_referral_rule_version ?? "",
            horizontalEligibilitySnapshotSha256: replayAllocation.horizontal_referral_eligibility_snapshot_sha256 ?? "",
          }, replayAllocation);
          if (!v3Pools) {
            return { ok:false as const, message:"لقطة مصادر V3 لا تطابق توزيع العمولة الأصلي؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
          }
          const evidenceRows = await loadReferralV3ReplayEvidenceSnapshots(db as never, replayAllocation.id, order.id);
          if (evidenceRows.length !== 1 || evidenceRows[0]?.id !== "referral-v3-evidence:" + replayAllocation.id) {
            return { ok:false as const, message:"دليل التسوية المحفوظ لمسار V3 غير مكتمل؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
          }
          expected = {
            ...baseExpected,
            referralTreeShareMinor: v3Pools.referralTreeShareMinor,
            transactionReferralShareMinor: v3Pools.transactionReferralShareMinor,
          };
          expectedTahawy = {
            ...baseExpectedTahawy,
            referralTreeTahawy: BigInt(v3Pools.referralTreeShareTahawy),
            transactionReferralTahawy: BigInt(v3Pools.transactionReferralShareTahawy),
          };
        } else {
          const legacyReplayAllocation = resolveLegacyFulfilledReplayAllocation({
            policyVersion: order.referral_distribution_policy_version!,
            baseExpected,
            baseExpectedTahawy,
            availability: channelAvailability,
            referralChannelRuleVersion: replayAllocation.referral_channel_rule_version,
          });
          expected = legacyReplayAllocation.expected;
          expectedTahawy = legacyReplayAllocation.expectedTahawy;
        }
        const replay = await loadFulfilledOrderReplayIntegrity(db as never, {
          orderId: order.id,
          merchantId: user.id,
          expectedCommissionMinor,
          expectedProjectShareMinor: expected.projectShareMinor,
          expectedReferralTreeShareMinor: expected.referralTreeShareMinor,
          expectedTransactionReferralShareMinor: expected.transactionReferralShareMinor,
          expectedAssociationPoolMinor: expected.associationPoolMinor,
          commissionRateRuleVersion: COMMISSION_RATE_RULE_VERSION,
          commissionRuleVersion: expected.ruleVersion,
          referralChannelRuleVersion: replayAllocation.referral_channel_rule_version,
          referralTreeRuleVersion: order.referral_tree_rule_version!,
          referralDistributionPolicyVersion: order.referral_distribution_policy_version!,
          commissionTahawy: expectedTahawy.commissionTahawy.toString(),
          projectTahawy: expectedTahawy.projectTahawy.toString(),
          referralTreeTahawy: expectedTahawy.referralTreeTahawy.toString(),
          transactionReferralTahawy: expectedTahawy.transactionReferralTahawy.toString(),
          associationTahawy: expectedTahawy.associationTahawy.toString(),
          tahawyRuleVersion: TAHAWY_COMMISSION_RULE_VERSION,
        });
        if (replay?.id === order.id) {
          const associationReplayRows = await loadAssociationRewardReplayRows(db as never, order.id);
          const associationDistributionValid = isAssociationRewardReplayDistributionValid({
            orderId: order.id,
            allocationId: replay.allocation_id,
            associationPoolMinor: expected.associationPoolMinor,
            canonicalProductId: order.canonical_product_id ?? null,
            sellerMerchantId: user.id,
            customerId: customerUserId,
            currency: order.currency,
            ruleVersion: expected.ruleVersion,
            associationTahawy: expectedTahawy.associationTahawy,
            ...associationReplayRows,
          });
          if (associationDistributionValid) {
            return { ok: true as const, message: "الطلب مكتمل بالفعل، وتم التحقق من دفتر العمولة ومكونات TAHAWY وتوزيع الجمعية وسجل التدقيق. لم تُنشأ قيود جديدة." };
          }
        }
        return { ok: false as const, message: "الطلب مكتمل، لكن تعذّر إثبات تطابق جميع القيود المالية وسجل التدقيق. أوقفنا إعادة التنفيذ وأحلنا الحالة للمراجعة." };
      }
      if (order.status !== "accepted") return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
      if (order.commission_snapshot_required !== 1) {
        return { ok: false as const, message: "لا يمكن إتمام الطلب قبل تنشيط لقطته الأصلية بعد فتح بوابة العمولة؛ يُعاد تنشيط الطلب نفسه دون إنشاء طلب بديل." };
      }
      // All new commission writes go through the pending vault and canonical journal.
      // Legacy allocation writers remain unreachable compatibility code for historical review only.
      const mustHoldCommission = true;
      if(mustHoldCommission){
        const channelAvailability=await loadOrderReferralChannelAvailability(db,{...order,referral_distribution_policy_version:order.referral_distribution_policy_version!},user.id,"order_pending");
        if(!channelAvailability.routeValid
          || (channelAvailability.horizontalReferralEvidenceVerified
            && (!channelAvailability.horizontalReferralEligibilitySnapshotJson
              || !channelAvailability.horizontalReferralEligibilitySnapshotSha256))
          || (!channelAvailability.horizontalReferralEvidenceVerified
            && (channelAvailability.horizontalReferralEligibilitySnapshotJson !== null
              || channelAvailability.horizontalReferralEligibilitySnapshotSha256 !== null
              || channelAvailability.horizontalReferralEligibilityDecisions.length !== 0)))
          return {ok:false as const,message:"تعذر تثبيت أدلة الإحالة والمسار وقت إتمام الطلب؛ لم يتم تغيير حالة الطلب أو إنشاء قيود مالية."};
        const associationCandidates=await loadAssociationFulfillmentCandidates(db as never,order.canonical_product_id ?? null,user.id,customerUserId);
        const routeIntent=await db.prepare(`SELECT i.id,i.route_id,i.journey_id,i.terminal_hop_id,i.path_snapshot_sha256,
          i.canonical_product_id,i.receiving_product_id,i.receiving_merchant_id,s.status AS session_status,s.path_snapshot_json
          FROM stockout_route_order_intents i LEFT JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
          WHERE i.order_id=?`).bind(order.id).first<{
            id:string;route_id:string;journey_id:string|null;terminal_hop_id:string|null;path_snapshot_sha256:string|null;
            canonical_product_id:string;receiving_product_id:string;receiving_merchant_id:string;session_status:string|null;path_snapshot_json:string|null;
          }>();
        if(routeIntent && (!routeIntent.journey_id || !routeIntent.terminal_hop_id || !routeIntent.path_snapshot_sha256 || routeIntent.session_status!=="order_pending"))
          return {ok:false as const,message:"مسار الإحالة لا يملك لقطة رحلة نهائية قابلة للتثبيت؛ أوقفنا الإتمام للمراجعة."};
        let referralV3RoutePreflight: Awaited<ReturnType<typeof loadReferralV3HorizontalMerchantPreflight>> | null;
        try {
          referralV3RoutePreflight = await loadReferralV3HorizontalMerchantPreflight(db as never,order.id,user.id);
        } catch {
          referralV3RoutePreflight = null;
        }
        type RoleAncestryResult = Awaited<ReturnType<typeof loadVerifiedReferralV3RoleAncestry>>;
        let merchantPath: RoleAncestryResult | null;
        let customerPath: RoleAncestryResult;
        let verticalAncestryEvidence: { merchant: unknown; customer: unknown } | null;
        try {
          merchantPath = await loadVerifiedReferralV3RoleAncestry(db as never,order.id,user.id,"merchant","accepted");
          customerPath = await loadVerifiedReferralV3RoleAncestry(db as never,order.id,customerUserId,"customer","accepted");
          if (merchantPath.evidence.orderId !== order.id
            || merchantPath.evidence.subjectId !== user.id
            || customerPath.evidence.orderId !== order.id
            || customerPath.evidence.subjectId !== customerUserId) {
            return {ok:false as const,message:"تعذر ربط أدلة الإحالة الرأسية بهوية الطلب وأطرافه؛ أوقفنا الإتمام للمراجعة دون إنشاء قيود مالية."};
          }
          verticalAncestryEvidence = {
            merchant:merchantPath,
            customer:customerPath,
          };
        } catch {
          return {ok:false as const,message:"تعذر تثبيت دليل سلسلة الإحالة الرأسية عند إتمام الطلب؛ أوقفنا العملية للمراجعة دون إنشاء قيود مالية."};
        }
        if (!merchantPath) return {ok:false as const,message:"تعذر تحميل دليل إحالة التاجر؛ أوقفنا الإتمام للمراجعة دون إنشاء قيود مالية."};
        let destinationPlan: ReturnType<typeof planCommissionEntitlements> | null = null;
        let destinationPlanSha256: string | null = null;
        let destinationEvidenceSha256: string | null = null;
        let destinationPlanStatus: "not_snapshotted" | "snapshot_approved_pending" = "not_snapshotted";
        let tahawyPlan: ReturnType<typeof planCommissionTahawyEntitlements> | null = null;
        let tahawyPlanSha256: string | null = null;
        if (order.commission_destination_policy_version === COMMISSION_DESTINATION_POLICY_V2) {
          const associationIdentityVerified = associationCandidates.identity?.verification_status === "verified"
            && typeof associationCandidates.identity.verified_at === "string"
            && associationCandidates.identity.verified_at.trim().length > 0;
          const associationState = !order.canonical_product_id
            ? "verified_absent" as const
            : !associationIdentityVerified
              ? "unverified" as const
              : associationCandidates.candidates.length > 0 ? "verified_present" as const : "verified_absent" as const;
          const horizontalRecipients = channelAvailability.horizontalReferralEvidenceVerified
            ? [...new Set(channelAvailability.horizontalReferralEligibilityDecisions
              .filter((decision) => decision.eligible)
              .map((decision) => decision.merchantId))]
            : [];
          const horizontalState = !channelAvailability.horizontalReferralEvidenceVerified
            ? "unverified" as const
            : horizontalRecipients.length > 0 ? "verified_present" as const : "verified_absent" as const;
          const verticalMerchantRecipients = merchantPath.beneficiaryIdsRootToLeaf
            .map((id, depthFromRoot) => ({ id, depthFromRoot }));
          const verticalCustomerRecipients = customerPath.beneficiaryIdsRootToLeaf
            .map((id, depthFromRoot) => ({ id, depthFromRoot }));
          try {
            const commissionEvidence = {
              sellerMerchantId: user.id,
              customerId: customerUserId,
              associationMerchantIds: associationCandidates.candidates.map((candidate) => candidate.merchant_id),
              associationState,
              verticalMerchant: { state: merchantPath.evidence.state, recipients: verticalMerchantRecipients },
              verticalCustomer: {
                state: customerPath.evidence.state,
                recipients: verticalCustomerRecipients,
              },
              horizontalMerchant: { state: horizontalState, recipients: horizontalRecipients.map((id) => ({ id })) },
              treeWeightingRuleVersion: order.referral_tree_rule_version!,
            };
            destinationPlan = planCommissionEntitlements({
              commissionMinor: order.commission_total_minor!,
              evidence: commissionEvidence,
            });
            const commissionLineSnapshot = snapshotCommissionOrderLine({
              lineId: order.id,
              merchantId: user.id,
              listedUnitMinor: order.unit_price_minor,
              merchantDiscountUnitMinor: 0,
              quantity: order.quantity,
              currency: {
                currency: order.currency,
                minorUnitPrecision: order.currency_minor_unit_precision!,
                definitionVersionId: order.currency_definition_version_id!,
              },
            });
            assertCommissionEntitlementConservation({
              lineSnapshots: [commissionLineSnapshot],
              destinationPlans: [destinationPlan],
            });
            tahawyPlan = planCommissionTahawyEntitlements({
              grossMinor: order.commission_basis_minor!,
              evidence: commissionEvidence,
            });
            if (destinationPlan.policyVersion !== order.commission_destination_policy_version) {
              throw new Error("order destination-policy snapshot does not match the planner");
            }
            destinationPlanSha256 = await digestHex(JSON.stringify(destinationPlan));
            destinationEvidenceSha256 = await digestHex(JSON.stringify({
              verticalAncestryEvidence, channelAvailability,
              associationIdentity: associationCandidates.identity,
              associationCandidates: associationCandidates.candidates,
            }));
            if (!tahawyPlan) throw new Error("TAHAWY commission plan is missing");
            tahawyPlanSha256 = await digestHex(JSON.stringify(tahawyPlan));
            destinationPlanStatus = "snapshot_approved_pending";
          } catch {
            return {ok:false as const,message:"تعذر إنشاء لقطة توزيع العمولة المعتمدة من أدلة الطلب؛ أوقفنا الإتمام للمراجعة دون إنشاء قيود مالية."};
          }
        } else if (order.commission_destination_policy_version !== null) {
          return {ok:false as const,message:"إصدار سياسة توزيع العمولة في الطلب غير مدعوم؛ أوقفنا الإتمام للمراجعة دون إنشاء قيود مالية."};
        } else if (order.commission_policy_version === SHARED_COMMISSION_POLICY_VERSION) {
          return {ok:false as const,message:"لقطة العمولة المشتركة الجديدة تتطلب إصدار توزيع V2 قبل تثبيت العمولة وTAHAWY؛ أوقفنا الإتمام للمراجعة دون إنشاء قيود مالية."};
        }
        const effectivePayerSnapshotJson=effectivePayerTahawySnapshot ? JSON.stringify(effectivePayerTahawySnapshot) : null;
        const effectivePayerSnapshotSha256=effectivePayerSnapshotJson ? await digestHex(effectivePayerSnapshotJson) : null;
        const snapshot={
          schemaVersion:1,orderId:order.id,merchantId:user.id,productId:order.product_id,
          canonicalProductId:order.canonical_product_id,customerUserId,
          originalQuantity:originalOrderQuantity,cancelledQuantity,quantityAdjustmentIds:quantityAdjustments.map(row=>row.id),
          quantityAdjustmentsSha256:quantityAdjustmentEvidenceSha256,
          currency:order.currency,currencyMinorUnitPrecision:order.currency_minor_unit_precision,currencyDefinitionVersionId:order.currency_definition_version_id,unitPriceMinor:order.unit_price_minor,quantity:order.quantity,
          grossMinor:order.commission_basis_minor!,commissionPolicyVersion:order.commission_policy_version,
          commissionTransactionKind:order.commission_transaction_kind,commissionRateRuleVersion:order.commission_rate_rule_version,
          commissionRateBasisPoints:order.commission_rate_basis_points,commissionPayerRuleVersion:order.commission_payer_rule_version,
          commissionPayer:order.commission_payer,commissionSplitRuleVersion:order.commission_split_rule_version,
          commissionDestinationPolicyVersion:order.commission_destination_policy_version,
           commissionPayerTahawyRuleVersion:order.commission_payer_tahawy_rule_version,
           commissionTotalTahawy:order.commission_total_tahawy,buyerCommissionTahawy:order.buyer_commission_tahawy,
           sellerCommissionTahawy:order.seller_commission_tahawy,budgetSurplusRemainderTahawy:order.budget_surplus_remainder_tahawy,
           commissionPayerTahawySnapshotJson:order.commission_payer_tahawy_snapshot_json,
           commissionPayerTahawySnapshotSha256:order.commission_payer_tahawy_snapshot_sha256,
          effectiveCommissionTotalTahawy:effectivePayerTahawySnapshot?.commissionTahawy ?? null,
          effectiveBuyerCommissionTahawy:effectivePayerTahawySnapshot?.buyerCommissionTahawy ?? null,
          effectiveSellerCommissionTahawy:effectivePayerTahawySnapshot?.sellerCommissionTahawy ?? null,
          effectiveBudgetSurplusRemainderTahawy:effectivePayerTahawySnapshot?.budgetSurplusRemainderTahawy ?? null,
          effectiveCommissionPayerTahawySnapshotJson:effectivePayerSnapshotJson,
          effectiveCommissionPayerTahawySnapshotSha256:effectivePayerSnapshotSha256,
          commissionTotalMinor:order.commission_total_minor,buyerCommissionMinor:order.buyer_commission_minor,
          sellerCommissionMinor:order.seller_commission_minor,buyerPayableTotalMinor:order.buyer_payable_total_minor,
          sellerNetMinor:order.seller_net_minor,
          commissionTahawy:tahawyPlan?.commissionTahawy ?? null,
          tahawyRateRuleVersion:tahawyPlan?.rateRuleVersion ?? null,
          tahawySplitRuleVersion:tahawyPlan?.splitRuleVersion ?? null,
          tahawyTreeWeightingRuleVersion:tahawyPlan?.treeWeightingRuleVersion ?? null,
          tahawyComponents:tahawyPlan ? {
            project:tahawyPlan.projectTahawy,referralTree:tahawyPlan.referralTreeTahawy,
            transactionReferral:tahawyPlan.transactionReferralTahawy,association:tahawyPlan.associationTahawy,
          } : null,
        };
        const snapshotSha256=await digestHex(JSON.stringify(snapshot));
        let routeFulfilledEvidenceId:string|null;
        let routeFulfilledEventId:string|null;
        let vaultId:string;
        try {
          routeFulfilledEvidenceId=routeIntent ? uuid() : null;
          routeFulfilledEventId=routeIntent ? uuid() : null;
          vaultId=uuid();
        } catch {
          return {ok:false as const,message:"تعذر إنشاء معرفات آمنة لأدلة إتمام الطلب؛ لم يتم تغيير حالة الطلب أو إنشاء قيود مالية."};
        }
        let referralV4Evidence: Awaited<ReturnType<typeof buildPendingReferralV4FulfillmentEvidence>> | null = null;
        if (destinationPlan && destinationEvidenceSha256) {
          if (!referralV3RoutePreflight) {
            return {ok:false as const,message:"تعذر تثبيت دليل مسار الإحالة V4؛ أوقفنا إتمام الطلب دون إنشاء قيود مالية."};
          }
          const routePreflightEvidence = referralV3RoutePreflight.evidence;
          const finalRouteHop = referralV3RoutePreflight.hops[referralV3RoutePreflight.hops.length - 1];
          const routePreflightMatchesIntent = routeIntent
            ? routePreflightEvidence.state === "verified_present"
              && referralV3RoutePreflight.intentId === routeIntent.id
              && referralV3RoutePreflight.intentRouteId === routeIntent.route_id
              && referralV3RoutePreflight.intentTerminalHopId === routeIntent.terminal_hop_id
              && referralV3RoutePreflight.orderPendingEventJourneyId === routeIntent.journey_id
              && referralV3RoutePreflight.journeyId === routeIntent.journey_id
              && referralV3RoutePreflight.terminalHopId === routeIntent.terminal_hop_id
              && referralV3RoutePreflight.pathSnapshotSha256 === routeIntent.path_snapshot_sha256
              && referralV3RoutePreflight.pathSnapshotJson === routeIntent.path_snapshot_json
              && finalRouteHop?.routeId === routeIntent.route_id
            : routePreflightEvidence.state === "verified_absent"
              && referralV3RoutePreflight.journeyId === null
              && referralV3RoutePreflight.intentId === null
              && referralV3RoutePreflight.intentRouteId === null
              && referralV3RoutePreflight.intentTerminalHopId === null
              && referralV3RoutePreflight.orderPendingEventJourneyId === null
              && referralV3RoutePreflight.terminalHopId === null
              && referralV3RoutePreflight.pathSnapshotJson === null
              && referralV3RoutePreflight.pathSnapshotSha256 === null
              && referralV3RoutePreflight.hops.length === 0
              && referralV3RoutePreflight.recipientIdsInJourneyOrder.length === 0;
          if (!routePreflightMatchesIntent) {
            return {ok:false as const,message:"دليل مسار الإحالة غير موثوق أو لا يطابق نية المسار المحفوظة؛ أوقفنا إتمام الطلب للمراجعة دون إنشاء قيود مالية."};
          }
          try {
            referralV4Evidence = await buildPendingReferralV4FulfillmentEvidence({
              orderId:order.id,
              orderProductId:order.product_id,
              merchantId:user.id,
              customerId:customerUserId,
              merchantPath:merchantPath!,
              customerPath,
              routePreflight:referralV3RoutePreflight,
              horizontalEvidenceVerified:channelAvailability.horizontalReferralEvidenceVerified,
              canonicalProductId:order.canonical_product_id ?? null,
              eligibilitySnapshotJson:channelAvailability.horizontalReferralEligibilitySnapshotJson,
              eligibilitySnapshotSha256:channelAvailability.horizontalReferralEligibilitySnapshotSha256 ?? "",
              eligibilityDecisions:channelAvailability.horizontalReferralEligibilityDecisions.map((decision) => ({
                ...decision,
                id:"horizontal-referral-eligibility-preflight:"+fulfilledOrderId+":"+decision.routeHopId,
              })),
              fulfilledEvidenceId:routeFulfilledEvidenceId,
              fulfilledEventId:routeFulfilledEventId,
            });
          } catch {
            return {ok:false as const,message:"تعذر بناء دليل V4 كامل ومربوط بالطلب؛ أوقفنا الإتمام دون إنشاء قيود مالية."};
          }
        }
        const payloadJson=JSON.stringify({
          schemaVersion:1,snapshot,
          fulfillmentEvidence:{
            referralTreeRuleVersion:order.referral_tree_rule_version,
            referralDistributionPolicyVersion:order.referral_distribution_policy_version,
            verticalAncestryEvidence,channelAvailability,routeIntent,referralV3RoutePreflight,
            routeFulfilledEvidenceId,routeFulfilledEventId,
            referralV4OrderEvidence:referralV4Evidence?.orderEvidence ?? null,
            associationIdentity:associationCandidates.identity,
            associationCandidates:associationCandidates.candidates,
          },
          destinationPolicy:destinationPlan ? {
            status:"snapshot_approved_pending",policyVersion:destinationPlan.policyVersion,plan:destinationPlan,
            planSha256:destinationPlanSha256,evidenceSha256:destinationEvidenceSha256,
          } : {status:"not_snapshotted",reason:"pre-0280 order has no immutable destination-policy version"},
          tahawyPolicy:tahawyPlan ? {
            rateRuleVersion:tahawyPlan.rateRuleVersion,splitRuleVersion:tahawyPlan.splitRuleVersion,
            treeWeightingRuleVersion:tahawyPlan.treeWeightingRuleVersion,plan:tahawyPlan,
            planSha256:tahawyPlanSha256,evidenceSha256:destinationEvidenceSha256,
          } : {status:"not_snapshotted",reason:"historical order has no canonical V2 destination evidence"},
        });
        const payloadSha256=await digestHex(payloadJson);
        let guardEventId:string,fulfilledEventId:string,fulfilledEventGuardId:string;
        try {
          guardEventId=uuid();
          fulfilledEventId=uuid();
          fulfilledEventGuardId=uuid();
        } catch {
          return {ok:false as const,message:"تعذر إنشاء معرفات آمنة لحفظ دليل الإتمام؛ لم تتغير حالة الطلب أو القيود."};
        }
        const statements:unknown[]=[];
        const vaultInput={
          id:vaultId,orderId:order.id,merchantId:user.id,currency:order.currency,
          currencyMinorUnitPrecision:order.currency_minor_unit_precision!,currencyDefinitionVersionId:order.currency_definition_version_id!,
          grossMinor:order.commission_basis_minor!,commissionTotalMinor:order.commission_total_minor!,
          buyerCommissionMinor:order.buyer_commission_minor!,sellerCommissionMinor:order.seller_commission_minor!,
          buyerPayableTotalMinor:order.buyer_payable_total_minor!,sellerNetMinor:order.seller_net_minor!,
          commissionPolicyVersion:order.commission_policy_version!,commissionRateRuleVersion:order.commission_rate_rule_version!,
          commissionRateBasisPoints:order.commission_rate_basis_points!,commissionPayerRuleVersion:order.commission_payer_rule_version!,
          commissionPayer:order.commission_payer!,commissionSplitRuleVersion:order.commission_split_rule_version!,
          commissionTahawy:tahawyPlan?.commissionTahawy ?? null,
          projectShareTahawy:tahawyPlan?.projectTahawy ?? null,
          referralTreeShareTahawy:tahawyPlan?.referralTreeTahawy ?? null,
          transactionReferralShareTahawy:tahawyPlan?.transactionReferralTahawy ?? null,
          associationShareTahawy:tahawyPlan?.associationTahawy ?? null,
          tahawyRateRuleVersion:tahawyPlan?.rateRuleVersion ?? null,
          tahawySplitRuleVersion:tahawyPlan?.splitRuleVersion ?? null,
          tahawyTreeWeightingRuleVersion:tahawyPlan?.treeWeightingRuleVersion ?? null,
          commissionDestinationPolicyVersion:destinationPlan?.policyVersion ?? null,
           payerCommissionTahawyRuleVersion:order.commission_payer_tahawy_rule_version,
           payerCommissionTotalTahawy:order.commission_total_tahawy,
           payerBuyerCommissionTahawy:order.buyer_commission_tahawy,
           payerSellerCommissionTahawy:order.seller_commission_tahawy,
           payerBudgetSurplusRemainderTahawy:order.budget_surplus_remainder_tahawy,
           payerSnapshotJson:order.commission_payer_tahawy_snapshot_json,
           payerSnapshotSha256:order.commission_payer_tahawy_snapshot_sha256,
           effectivePayerCommissionTotalTahawy:effectivePayerTahawySnapshot?.commissionTahawy ?? null,
           effectivePayerBuyerCommissionTahawy:effectivePayerTahawySnapshot?.buyerCommissionTahawy ?? null,
           effectivePayerSellerCommissionTahawy:effectivePayerTahawySnapshot?.sellerCommissionTahawy ?? null,
           effectivePayerBudgetSurplusRemainderTahawy:effectivePayerTahawySnapshot?.budgetSurplusRemainderTahawy ?? null,
           effectivePayerSnapshotJson,effectivePayerSnapshotSha256,
          snapshotSha256,payloadJson,payloadSha256,destinationPlanSha256,
          destinationEvidenceSha256:destinationEvidenceSha256!,
          destinationPlanStatus,fulfillmentGuardEventId:guardEventId,
        };
        statements.push(buildCommissionPendingVaultAnchorStatement({db,...vaultInput}));
        statements.push(buildOrderVaultFulfillmentTransition({db,orderId:order.id,merchantId:user.id,vaultId}));
        const fulfilledEventIndex=statements.length;
        statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'fulfilled',?,? WHERE changes()=1 AND EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='fulfilled')")
          .bind(fulfilledEventId,order.id,"تم إتمام الطلب وتثبيت لقطة العمولة في المخزن المعلق",user.id,order.id,user.id));
        // The post-batch result check is diagnostic only; this in-batch NOT NULL
        // sentinel makes a missing customer-visible event roll back the entire
        // vault, order transition, destination, and fulfillment evidence batch.
        statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'fulfilled_event_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='fulfilled' AND e.actor_user_id=? WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled')")
          .bind(fulfilledEventGuardId,user.id,fulfilledEventId,user.id,order.id,user.id));
        if (destinationPlan && destinationPlanSha256 && destinationEvidenceSha256) {
          statements.push(...buildCommissionPendingDestinationStatements({
            db,
            vault:vaultInput,
            destination:{
              vaultId,orderId:order.id,currency:order.currency,
              currencyMinorUnitPrecision:order.currency_minor_unit_precision!,currencyDefinitionVersionId:order.currency_definition_version_id!,
              planSha256:destinationPlanSha256,evidenceSha256:destinationEvidenceSha256,
            },
            plan:destinationPlan,
          }));
        }
        if (tahawyPlan && tahawyPlanSha256 && destinationEvidenceSha256) {
          statements.push(...buildCommissionPendingTahawyStatements({
            db,
            vault:vaultInput,
            plan:tahawyPlan,
            sellerMerchantId:user.id,
            customerId:customerUserId,
            planSha256:tahawyPlanSha256,
            evidenceSha256:destinationEvidenceSha256,
          }));
        }
        let routeEvidenceIndex=-1,routeSessionIndex=-1,routeEventIndex=-1;
        let horizontalEligibilityStartIndex=-1,horizontalEligibilityCount=0;
        if(routeIntent){
          routeEvidenceIndex=statements.length; statements.push(buildRouteVaultFulfilledEvidence({
            db,id:routeFulfilledEvidenceId!,vaultId,orderId:order.id,
            expectedIntentId:routeIntent.id,expectedRouteId:routeIntent.route_id,
            expectedJourneyId:referralV3RoutePreflight!.journeyId!,
            expectedTerminalHopId:referralV3RoutePreflight!.terminalHopId!,
            expectedPathSnapshotSha256:referralV3RoutePreflight!.pathSnapshotSha256!,
            expectedPathSnapshotJson:referralV3RoutePreflight!.pathSnapshotJson!,
          }));
          routeSessionIndex=statements.length; statements.push(buildRouteChainVaultFulfillment({db,orderId:order.id,vaultId}));
          routeEventIndex=statements.length; statements.push(buildRouteChainVaultFulfilledEvent({db,eventId:routeFulfilledEventId!,orderId:order.id,vaultId}));
          const horizontalEligibilityStatements=buildPendingHorizontalEligibilityStatements({
            db,vaultId,orderId:order.id,
            decisions:channelAvailability.horizontalReferralEligibilityDecisions.map((decision)=>({
              merchantId:decision.merchantId,hopIndex:decision.hopIndex,routeHopId:decision.routeHopId,
              canonicalProductId:decision.canonicalProductId,priorFulfilledSales:decision.priorFulfilledSales,
              stockAtDecision:decision.stockAtDecision,stockoutEpisodeId:decision.stockoutEpisodeId,
              entitlementCountBefore:decision.entitlementCountBefore,entitlementSequence:decision.entitlementSequence,
              eligible:decision.eligible,reason:decision.reason,snapshotJson:decision.snapshotJson,
            })),
          });
          horizontalEligibilityStartIndex=statements.length;
          horizontalEligibilityCount=horizontalEligibilityStatements.length;
          statements.push(...horizontalEligibilityStatements);
        }
        let v4CommitIndex=-1,v4TahawyCommitIndex=-1;
        if (destinationPlan && destinationEvidenceSha256 && referralV4Evidence) {
          try {
            if (order.referral_tree_rule_version !== REGISTRATION_TREE_RULE_V1) {
              return {ok:false as const,message:"إصدار قاعدة شجرة الإحالة المحفوظ لا يطابق سياسة V4 المعتمدة؛ أوقفنا الإتمام دون إنشاء قيود مالية."};
            }
            const v4Persistence = await buildCommissionReferralV4PendingPlan(db as never,{
              vaultId,
              orderId:order.id,
              sourceDestinationCommitId:vaultId+":destination-plan-commit",
              sourceFulfillmentEvidenceSha256:destinationEvidenceSha256,
              currency:order.currency,
              currencyMinorUnitPrecision:order.currency_minor_unit_precision!,
              currencyDefinitionVersionId:order.currency_definition_version_id!,
              verticalPoolMinor:destinationPlan.verticalPoolMinor,
              horizontalPoolMinor:destinationPlan.horizontalPoolMinor,
              orderEvidence:referralV4Evidence.orderEvidence,
              treeWeightingRuleVersion:REGISTRATION_TREE_RULE_V1,
              verticalMerchantRecipients:referralV4Evidence.verticalMerchantRecipients,
              verticalCustomerRecipients:referralV4Evidence.verticalCustomerRecipients,
              horizontalMerchantRecipients:referralV4Evidence.horizontalMerchantRecipients,
            },destinationPlan);
            v4CommitIndex=statements.length+v4Persistence.statements.length-1;
            statements.push(...v4Persistence.statements);
            if (!tahawyPlan) throw new Error("V4 TAHAWY source pools are missing from the immutable vault snapshot");
            const v4TahawyPersistence = await buildCommissionReferralV4PendingTahawyPlan(db as never,{
              vaultId,
              orderId:order.id,
              sourceDestinationCommitId:vaultId+":destination-plan-commit",
              sourceFulfillmentEvidenceSha256:destinationEvidenceSha256,
              sourceCurrency:order.currency,
              sourceCurrencyMinorUnitPrecision:order.currency_minor_unit_precision!,
              sourceCurrencyDefinitionVersionId:order.currency_definition_version_id!,
              verticalPoolTahawy:BigInt(tahawyPlan.referralTreeTahawy),
              horizontalPoolTahawy:BigInt(tahawyPlan.transactionReferralTahawy),
              orderEvidence:referralV4Evidence.orderEvidence,
              treeWeightingRuleVersion:REGISTRATION_TREE_RULE_V1,
              verticalMerchantRecipients:referralV4Evidence.verticalMerchantRecipients,
              verticalCustomerRecipients:referralV4Evidence.verticalCustomerRecipients,
              horizontalMerchantRecipients:referralV4Evidence.horizontalMerchantRecipients,
            },vaultInput);
            if (v4Persistence.evidenceJson !== v4TahawyPersistence.evidenceJson
              || v4Persistence.evidenceSha256 !== v4TahawyPersistence.evidenceSha256) {
              throw new Error("V4 currency and TAHAWY plans do not share one canonical referral evidence snapshot");
            }
            v4TahawyCommitIndex=statements.length+v4TahawyPersistence.statements.length-1;
            statements.push(...v4TahawyPersistence.statements);
          } catch {
            return {ok:false as const,message:"تعذر إنشاء خطة إحالات V4 المتطابقة مع لقطة العمولة؛ أوقفنا الإتمام دون إنشاء قيود مالية."};
          }
        }
        const guardIndex=statements.length;
        statements.push(buildVaultFulfillmentGuard({db,eventId:guardEventId,orderId:order.id,merchantId:user.id,vaultId,payloadSha256}));
        let results;
        try{results=await db.batch(statements as never);}
        catch(error){
          console.error("[order-fulfillment] pending-vault atomic batch failed",error instanceof Error ? error.message : String(error),"statementCount="+statements.length);
          try {
            if (await hasCommittedVaultFulfillment({db,orderId:order.id,merchantId:user.id,vaultId,payloadSha256,fulfilledEventId,guardEventId,destinationPlanRequired:Boolean(destinationPlan),v4CurrencyPlanRequired:v4CommitIndex>=0,v4TahawyPlanRequired:v4TahawyCommitIndex>=0,horizontalEligibilityCount})) {
              return {ok:true as const,message:"تم تأكيد إتمام الطلب من السجل الذري المحفوظ؛ لم نكرر أي قيد مالي."};
            }
          } catch {
            return {ok:false as const,message:"تعذر تأكيد نتيجة إتمام الطلب بعد انقطاع الاتصال؛ لا تبدأ طلبًا بديلًا قبل مراجعة حالة الطلب الأصلي."};
          }
          const testDiagnostic = (bindings() as unknown as Record<string, unknown>).SWENETR_HTTP_RPC_TEST_DIAGNOSTICS === "true"
            ? " [test diagnostic: " + (error instanceof Error ? error.message : String(error)) + "]"
            : "";
          return {ok:false as const,message:"تعذر إتمام الطلب وتثبيت استحقاق العمولة في المخزن المعلق ذريًا؛ لم نعتبر الطلب مكتملًا."+testDiagnostic};
        }
        const requiredChangeIndexes=[0,1,fulfilledEventIndex,guardIndex,
          ...(routeEvidenceIndex>=0?[routeEvidenceIndex,routeSessionIndex,routeEventIndex]:[]),
          ...(horizontalEligibilityStartIndex>=0?Array.from({length:horizontalEligibilityCount},(_,offset)=>horizontalEligibilityStartIndex+offset):[]),
          ...(v4CommitIndex>=0?[v4CommitIndex]:[]),
          ...(v4TahawyCommitIndex>=0?[v4TahawyCommitIndex]:[])];
        const failedBatchResults=Array.isArray(results)
          ? results.map((result,index)=>({index,success:result?.success===true,error:result?.error??null,changes:result?.meta?.changes??null}))
            .filter(result=>!result.success||result.error!==null||requiredChangeIndexes.includes(result.index)&&(result.index===0?Number(result.changes??Number.NaN)<1:Number(result.changes??Number.NaN)!==1))
          : [];
        const batchResultInvalid=!Array.isArray(results) || results.length !== statements.length
          || results.some(result => result.success !== true)
          || requiredChangeIndexes.some(index => { const changes=Number(results[index]?.meta?.changes ?? Number.NaN); return index===0 ? changes<1 : changes!==1; });
        if(batchResultInvalid){
          console.error("[order-fulfillment] pending-vault atomic batch returned incomplete results",
            JSON.stringify({statementCount:statements.length,resultCount:Array.isArray(results)?results.length:null,
              requiredChangeIndexes,failedBatchResults}));
          try {
            if (await hasCommittedVaultFulfillment({db,orderId:order.id,merchantId:user.id,vaultId,payloadSha256,fulfilledEventId,guardEventId,destinationPlanRequired:Boolean(destinationPlan),v4CurrencyPlanRequired:v4CommitIndex>=0,v4TahawyPlanRequired:v4TahawyCommitIndex>=0,horizontalEligibilityCount})) {
              return {ok:true as const,message:"تم تأكيد إتمام الطلب من السجل الذري المحفوظ؛ لم نكرر أي قيد مالي."};
            }
          } catch {
            return {ok:false as const,message:"تعذر تأكيد اكتمال أدلة الطلب بعد تنفيذ الدفعة؛ لا تبدأ طلبًا بديلًا قبل مراجعة الطلب الأصلي."};
          }
          return {ok:false as const,message:"لم تكتمل جميع أدلة إتمام الطلب ومخزن العمولة؛ أوقفنا التأكيد للمراجعة."};
        }
        return {ok:true as const,message:destinationPlan ? "تم إتمام الطلب. حُفظت لقطة العمولة النقدية وTAHAWY وخطوط الاستحقاق وفائض الميزانية في دفتر العمولة الموحد ذريًا؛ دون تحصيل نقدي أو صرف أو تسوية." : "تم إتمام الطلب مع حجز العمولة في دفتر المراجعة؛ لم تُنشأ توزيعات مستفيدين أو مدفوعات لغياب لقطة سياسة التوزيع المعتمدة."};
      }
      return {ok:false as const,message:"تم تعطيل مسار الترحيل المحاسبي القديم؛ يجب أن تمر كل استحقاقات العمولة عبر دفتر العمولة الموحد قبل أي تسوية."};
      } catch {
        return {ok:false as const,message:"تعذر التحقق من جميع أدلة إتمام الطلب أو تثبيت لقطة العمولة؛ لم نؤكد الإتمام أو أي تسوية."};
      }
    }
    let clientIp:string|null;
    try { clientIp=requestIp(); } catch {
      return {ok:false as const,message:"تعذر التحقق من عنوان الاتصال لتنفيذ قبول الطلب؛ لم يتم تحديث حالة الطلب."};
    }
    if(!clientIp) return {ok:false as const,message:"تعذر التحقق من عنوان الاتصال لتنفيذ قبول الطلب؛ لم يتم تحديث حالة الطلب."};
    const accepted = await acceptMerchantOrderAtomically(db,data.orderId,user.id,eventNote,clientIp);
    if (accepted === null) return { ok: false as const, message: "تعذر تحديث الطلب وتسجيل حدث التدقيق معًا؛ تم التراجع عن العملية." };
    if (!accepted) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
    return { ok: true as const };
  }
});
