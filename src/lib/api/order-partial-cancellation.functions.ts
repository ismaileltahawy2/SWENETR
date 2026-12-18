import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { digestHex, digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";
import { REGISTRATION_TREE_RULE_V1 } from "../commerce/registration-referral-weighting";
import { REFERRAL_DISTRIBUTION_POLICY_V1 } from "../commerce/referral-channel-allocation";

import {
  hasValidBuyerPaidCommissionOrderSnapshot,
  reviseBuyerPaidCommissionOrderSnapshot,
  type RevisedBuyerPaidCommissionOrderSnapshot,
  COMMISSION_PAYER_TAHAWY_RULE_VERSION,
  reviseCommissionPayerTahawyOrderLine,
  snapshotCommissionPayerTahawyOrderLine,
} from "../commerce/commission-engine";

type OrderSnapshot = {
  id:string;product_id:string;merchant_id:string;customer_user_id:string|null;status:"pending"|"accepted"|"fulfilled"|"cancelled";
  quantity:number;unit_price_minor:number;total_minor:number;commission_basis_minor:number|null;currency:string;
  currency_minor_unit_precision:number;currency_definition_version_id:string;
  commission_snapshot_required:number;referral_tree_rule_version:string|null;referral_distribution_policy_version:string|null;commission_destination_policy_version:string|null;commission_policy_version:string|null;commission_transaction_kind:string|null;
  commission_rate_rule_version:string|null;commission_rate_basis_points:number|null;commission_payer_rule_version:string|null;
  commission_payer:string|null;commission_split_rule_version:string|null;commission_total_minor:number|null;
  buyer_commission_minor:number|null;seller_commission_minor:number|null;buyer_payable_total_minor:number|null;seller_net_minor:number|null;
  idempotency_key:string;commission_payer_tahawy_rule_version:string|null;commission_total_tahawy:string|null;
  buyer_commission_tahawy:string|null;seller_commission_tahawy:string|null;budget_surplus_remainder_tahawy:string|null;
  commission_payer_tahawy_snapshot_json:string|null;commission_payer_tahawy_snapshot_sha256:string|null;
};

type AdjustmentReplay = {
  id:string;order_id:string;actor_user_id:string;actor_role:"customer"|"merchant";requested_quantity:number;
  accepted_quantity:number;reason:string;idempotency_key:string;remaining_quantity:number;
};

async function findCommittedReplay(db:ReturnType<typeof requireDb>,idempotencyKey:string):Promise<AdjustmentReplay|null>{
  return db.prepare(
    "SELECT a.id,a.order_id,a.actor_user_id,a.actor_role,a.requested_quantity,a.accepted_quantity,a.reason,a.idempotency_key,a.remaining_quantity FROM order_quantity_adjustments a JOIN order_events e ON e.quantity_adjustment_id=a.id AND e.order_id=a.order_id AND e.actor_user_id=a.actor_user_id AND e.event_type='partially_cancelled' WHERE a.idempotency_key=? LIMIT 1",
  ).bind(idempotencyKey).first<AdjustmentReplay>();
}

export const partiallyCancelOrder = createServerFn({method:"POST"})
  .validator(z.object({
    orderId:z.string().trim().min(1).max(120),
    quantity:z.number().int().min(1).max(99),
    reason:z.string().trim().min(1).max(500),
    idempotencyKey:z.string().trim().min(8).max(160),
  }))
  .handler(async({data})=>{
    setPrivateNoStore();
    requireSameOriginRequest();
    let actor: Awaited<ReturnType<typeof currentUser>>;
    try { actor=await currentUser(); } catch {
      return {ok:false as const,message:"تعذر التحقق من جلسة المستخدم؛ لم يتم تعديل الطلب أو المخزون."};
    }
    if(!actor || (actor.role!=="customer" && actor.role!=="merchant")){
      return {ok:false as const,message:"يلزم تسجيل الدخول بحساب عميل أو تاجر لتنفيذ الإلغاء الجزئي."};
    }
    let db: ReturnType<typeof requireDb>;
    try { db=requireDb(); } catch {
      return {ok:false as const,message:"خدمة الإلغاء الجزئي غير متاحة حاليًا؛ لم يتم تعديل الطلب أو المخزون."};
    }
    let prior:AdjustmentReplay|null;
    try {
      prior=await findCommittedReplay(db,data.idempotencyKey);
    } catch {
      return {ok:false as const,message:"تعذر التحقق من سجل الإلغاء السابق؛ أوقفنا العملية دون تعديل الطلب أو المخزون."};
    }
    if(prior){
      if(prior.order_id!==data.orderId || prior.actor_user_id!==actor.id || prior.actor_role!==actor.role
        || prior.requested_quantity!==data.quantity || prior.reason!==data.reason){
        return {ok:false as const,message:"مفتاح العملية مستخدم لطلب أو بيانات مختلفة؛ لم يتم تنفيذ تعديل جديد."};
      }
      return {ok:true as const,replayed:true,remainingQuantity:prior.remaining_quantity,message:"تم تأكيد نتيجة الإلغاء الجزئي السابق دون إعادة المخزون."};
    }

    let ip:string|null;
    let rateCount:number;
    try {
      ip=requestIp();
      if(!ip){
        return {ok:false as const,message:"تعذر التحقق من اتصالك بشكل آمن؛ لم يتم تعديل الطلب أو المخزون."};
      }
      const rateKey=await digestKey("partial-order-cancellation:"+actor.id+":"+ip);
      rateCount=await incrementRateLimit(db,rateKey);
    } catch {
      return {ok:false as const,message:"تعذر التحقق من حد محاولات الإلغاء الجزئي بأمان؛ لم يتم تعديل الطلب أو المخزون."};
    }
    if(rateCount>20){
      return {ok:false as const,message:"تم تجاوز عدد محاولات الإلغاء الجزئي مؤقتًا. حاول بعد 15 دقيقة."};
    }

    let order: OrderSnapshot|null;
    try {
      order=await db.prepare(
        "SELECT id,product_id,merchant_id,customer_user_id,status,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,commission_snapshot_required,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,idempotency_key,commission_payer_tahawy_rule_version,commission_total_tahawy,buyer_commission_tahawy,seller_commission_tahawy,budget_surplus_remainder_tahawy,commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256 FROM orders WHERE id=? AND ((?='customer' AND customer_user_id=?) OR (?='merchant' AND merchant_id=?)) LIMIT 1",
      ).bind(data.orderId,actor.role,actor.id,actor.role,actor.id).first<OrderSnapshot>();
    } catch {
      return {ok:false as const,message:"تعذر قراءة لقطة الطلب؛ لم يتم تعديل الطلب أو المخزون."};
    }
    if(!order) return {ok:false as const,message:"الطلب غير موجود ضمن الطلبات التي يحق لهذا الحساب إدارتها."};
    if(order.status!=="pending" && order.status!=="accepted"){
      return {ok:false as const,message:"الإلغاء الجزئي متاح قبل بدء تنفيذ الطلب فقط."};
    }
    // Match migration 0329/0338 exactly: accept only the complete legacy NULL
    // provenance tuple or the explicit zero-sentinel + V1 provenance tuple.
    // Mixed states must fail closed rather than being normalized implicitly.
    const hasLegacySnapshotlessProvenance = order.commission_basis_minor === null
      && order.referral_tree_rule_version === null
      && order.referral_distribution_policy_version === null;
    const hasCurrentSnapshotlessProvenance = order.commission_basis_minor === 0
      && order.referral_tree_rule_version === REGISTRATION_TREE_RULE_V1
      && order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V1;
    const commissionSnapshotFieldsAreEmpty = (hasLegacySnapshotlessProvenance || hasCurrentSnapshotlessProvenance)
      && order.commission_destination_policy_version === null && order.commission_policy_version === null && order.commission_transaction_kind === null
      && order.commission_rate_rule_version === null && order.commission_rate_basis_points === null
      && order.commission_payer_rule_version === null && order.commission_payer === null
      && order.commission_split_rule_version === null && order.commission_total_minor === null
      && order.buyer_commission_minor === null && order.seller_commission_minor === null
      && order.buyer_payable_total_minor === null && order.seller_net_minor === null
      && order.commission_payer_tahawy_rule_version === null && order.commission_total_tahawy === null
      && order.buyer_commission_tahawy === null && order.seller_commission_tahawy === null
      && order.budget_surplus_remainder_tahawy === null
      && order.commission_payer_tahawy_snapshot_json === null
      && order.commission_payer_tahawy_snapshot_sha256 === null;
    const snapshotlessOrder = order.commission_snapshot_required === 0 && commissionSnapshotFieldsAreEmpty;
    const validCommissionSnapshot = order.commission_snapshot_required === 1
      && hasValidBuyerPaidCommissionOrderSnapshot({
        unitPriceMinor:order.unit_price_minor,quantity:order.quantity,currency:order.currency,totalMinor:order.total_minor,
        commissionBasisMinor:order.commission_basis_minor!,commissionSnapshotRequired:order.commission_snapshot_required,
        commissionPolicyVersion:order.commission_policy_version,commissionTransactionKind:order.commission_transaction_kind,
        commissionRateRuleVersion:order.commission_rate_rule_version,commissionRateBasisPoints:order.commission_rate_basis_points,
        commissionPayerRuleVersion:order.commission_payer_rule_version,
              commissionPayerTahawyRuleVersion:order.commission_payer_tahawy_rule_version,commissionPayer:order.commission_payer,
        commissionSplitRuleVersion:order.commission_split_rule_version,commissionTotalMinor:order.commission_total_minor,
        buyerCommissionMinor:order.buyer_commission_minor,sellerCommissionMinor:order.seller_commission_minor,
        buyerPayableTotalMinor:order.buyer_payable_total_minor,sellerNetMinor:order.seller_net_minor,
      });
    if(!Number.isInteger(order.currency_minor_unit_precision) || order.currency_minor_unit_precision<0
      || order.currency_minor_unit_precision>4 || !order.currency_definition_version_id
      || (!snapshotlessOrder && !validCommissionSnapshot)){
      return {ok:false as const,message:"لقطة السعر أو العملة أو العمولة غير مكتملة؛ أوقفنا الإلغاء دون تغيير المخزون أو الحسابات."};
    }

    const hasUnversionedTahawyPayerData = order.commission_payer_tahawy_rule_version === null
      && [order.commission_total_tahawy,order.buyer_commission_tahawy,order.seller_commission_tahawy,
        order.budget_surplus_remainder_tahawy,order.commission_payer_tahawy_snapshot_json,
        order.commission_payer_tahawy_snapshot_sha256].some(value => value !== null);
    if (hasUnversionedTahawyPayerData) {
      return {ok:false as const,message:"بيانات توزيع TAHAWY موجودة دون إصدار أو لقطة أصلية موثقة؛ أوقفنا الإلغاء دون تغيير المخزون أو الحسابات."};
    }
    let originalPayerSnapshot: ReturnType<typeof snapshotCommissionPayerTahawyOrderLine> | null = null;
    if (order.commission_payer_tahawy_rule_version !== null) {
      try {
        if (order.commission_payer_tahawy_rule_version !== COMMISSION_PAYER_TAHAWY_RULE_VERSION) throw new Error("unsupported payer rule");
        originalPayerSnapshot = snapshotCommissionPayerTahawyOrderLine({
          lineId:order.idempotency_key,merchantId:order.merchant_id,unitPriceMinor:order.unit_price_minor,
          quantity:order.quantity,currency:order.currency,
          currencyMinorUnitPrecision:order.currency_minor_unit_precision,
          currencyDefinitionVersionId:order.currency_definition_version_id,
        });
        const originalPayerJson=JSON.stringify(originalPayerSnapshot);
        if (order.commission_total_tahawy!==originalPayerSnapshot.commissionTahawy
          || order.buyer_commission_tahawy!==originalPayerSnapshot.buyerCommissionTahawy
          || order.seller_commission_tahawy!==originalPayerSnapshot.sellerCommissionTahawy
          || order.budget_surplus_remainder_tahawy!==originalPayerSnapshot.budgetSurplusRemainderTahawy
          || order.commission_payer_tahawy_snapshot_json!==originalPayerJson
          || order.commission_payer_tahawy_snapshot_sha256!==await digestHex(originalPayerJson)) {
          throw new Error("stored TAHAWY payer snapshot mismatch");
        }
      } catch {
        return {ok:false as const,message:"لقطة توزيع TAHAWY الأصلية غير مكتملة أو تغيرت؛ أوقفنا الإلغاء دون تغيير المخزون أو الحسابات."};
      }
    }
    let existing: {cancelled_quantity:number}|null;
    try {
      existing=await db.prepare(
        "SELECT COALESCE(SUM(accepted_quantity),0) AS cancelled_quantity FROM order_quantity_adjustments WHERE order_id=?",
      ).bind(order.id).first<{cancelled_quantity:number}>();
    } catch {
      return {ok:false as const,message:"تعذر قراءة سجل الكميات الملغاة؛ لم يتم تعديل الطلب أو المخزون."};
    }
    const cancelledBefore=existing?.cancelled_quantity;
    if (!Number.isSafeInteger(cancelledBefore) || cancelledBefore! < 0) {
      return {ok:false as const,message:"سجل الكميات الملغاة غير موثوق؛ أوقفنا العملية دون تعديل الطلب أو المخزون."};
    }
    const cancelledQuantityBefore = cancelledBefore as number;
    const remainingBefore=order.quantity-cancelledQuantityBefore;
    if(!Number.isSafeInteger(remainingBefore) || remainingBefore<=1 || data.quantity>=remainingBefore){
      return {ok:false as const,message:"يجب أن تبقى قطعة واحدة على الأقل؛ الإلغاء الكامل له مسار منفصل."};
    }

    let revised:RevisedBuyerPaidCommissionOrderSnapshot;
    let previousRevision:Pick<RevisedBuyerPaidCommissionOrderSnapshot,"remainingGrossMinor"|"remainingCommissionMinor"|"remainingBuyerCommissionMinor"|"remainingSellerCommissionMinor">;
    try{
      if (snapshotlessOrder) {
        const originalGross=BigInt(order.unit_price_minor)*BigInt(order.quantity);
        const previousGross=BigInt(order.unit_price_minor)*BigInt(remainingBefore);
        const nextQuantity=remainingBefore-data.quantity;
        const remainingGross=BigInt(order.unit_price_minor)*BigInt(nextQuantity);
        if (originalGross!==BigInt(order.total_minor) || [originalGross,previousGross,remainingGross].some(value=>value<0n || value>BigInt(Number.MAX_SAFE_INTEGER))) {
          throw new Error("snapshotless order gross does not reconcile");
        }
        const originalGrossMinor=Number(originalGross);
        const previousGrossMinor=Number(previousGross);
        const remainingGrossMinor=Number(remainingGross);
        revised={
          originalQuantity:order.quantity,remainingQuantity:nextQuantity,cancelledQuantity:order.quantity-nextQuantity,
          originalGrossMinor,remainingGrossMinor,cancelledGrossMinor:originalGrossMinor-remainingGrossMinor,
          originalCommissionMinor:0,remainingCommissionMinor:0,cancelledCommissionMinor:0,
          originalBuyerCommissionMinor:0,remainingBuyerCommissionMinor:0,cancelledBuyerCommissionMinor:0,
          originalSellerCommissionMinor:0,remainingSellerCommissionMinor:0,cancelledSellerCommissionMinor:0,
          remainingBuyerPayableTotalMinor:remainingGrossMinor,remainingSellerNetMinor:remainingGrossMinor,
        };
        previousRevision={
          remainingGrossMinor:previousGrossMinor,remainingCommissionMinor:0,
          remainingBuyerCommissionMinor:0,remainingSellerCommissionMinor:0,
        };
      } else {
        const originalSnapshotForRevision={
          unitPriceMinor:order.unit_price_minor,quantity:order.quantity,currency:order.currency,totalMinor:order.total_minor,
          commissionBasisMinor:order.commission_basis_minor!,commissionSnapshotRequired:order.commission_snapshot_required,
          commissionPolicyVersion:order.commission_policy_version,commissionTransactionKind:order.commission_transaction_kind,
          commissionRateRuleVersion:order.commission_rate_rule_version,commissionRateBasisPoints:order.commission_rate_basis_points,
          commissionPayerRuleVersion:order.commission_payer_rule_version,commissionPayer:order.commission_payer,
          commissionPayerTahawyRuleVersion:order.commission_payer_tahawy_rule_version,
          commissionSplitRuleVersion:order.commission_split_rule_version,commissionTotalMinor:order.commission_total_minor,
          buyerCommissionMinor:order.buyer_commission_minor,sellerCommissionMinor:order.seller_commission_minor,
          buyerPayableTotalMinor:order.buyer_payable_total_minor,sellerNetMinor:order.seller_net_minor,
        };
        previousRevision=cancelledQuantityBefore>0 ? reviseBuyerPaidCommissionOrderSnapshot({original:originalSnapshotForRevision,remainingQuantity:remainingBefore}) : {
          remainingGrossMinor:order.commission_basis_minor!,remainingCommissionMinor:order.commission_total_minor!,
          remainingBuyerCommissionMinor:order.buyer_commission_minor!,remainingSellerCommissionMinor:order.seller_commission_minor!,
        };
        revised=reviseBuyerPaidCommissionOrderSnapshot({original:originalSnapshotForRevision,remainingQuantity:remainingBefore-data.quantity});
      }
    }catch{
      return {ok:false as const,message:"تعذر حساب أثر الإلغاء الجزئي بدقة؛ لم يتم تغيير الطلب أو المخزون."};
    }

    let payerAdjustmentFields: Record<string,string|null>;
    if (originalPayerSnapshot) {
      try {
        const previous = cancelledQuantityBefore > 0
          ? reviseCommissionPayerTahawyOrderLine({original:originalPayerSnapshot,remainingQuantity:remainingBefore}).remaining
          : originalPayerSnapshot;
        const next = reviseCommissionPayerTahawyOrderLine({
          original:originalPayerSnapshot,remainingQuantity:remainingBefore-data.quantity,
        });
        const deltaTotal=BigInt(previous.commissionTahawy)-BigInt(next.remaining.commissionTahawy);
        const deltaBuyer=BigInt(previous.buyerCommissionTahawy)-BigInt(next.remaining.buyerCommissionTahawy);
        const deltaSeller=BigInt(previous.sellerCommissionTahawy)-BigInt(next.remaining.sellerCommissionTahawy);
        if (deltaTotal<=0n || deltaBuyer<=0n || deltaSeller<=0n || deltaBuyer!==deltaSeller
          || deltaBuyer+deltaSeller!==deltaTotal
          || BigInt(next.remaining.commissionTahawy)+BigInt(next.cancelledCommissionTahawy)!==BigInt(originalPayerSnapshot.commissionTahawy)
          || BigInt(next.remaining.buyerCommissionTahawy)+BigInt(next.cancelledBuyerCommissionTahawy)!==BigInt(originalPayerSnapshot.buyerCommissionTahawy)
          || BigInt(next.remaining.sellerCommissionTahawy)+BigInt(next.cancelledSellerCommissionTahawy)!==BigInt(originalPayerSnapshot.sellerCommissionTahawy)) {
          throw new Error("TAHAWY cancellation delta does not conserve original payer shares");
        }
        payerAdjustmentFields={
          payerRuleVersion:originalPayerSnapshot.payerRuleVersion,
          originalPayerCommissionTotalTahawy:originalPayerSnapshot.commissionTahawy,
          originalPayerBuyerCommissionTahawy:originalPayerSnapshot.buyerCommissionTahawy,
          originalPayerSellerCommissionTahawy:originalPayerSnapshot.sellerCommissionTahawy,
          previousRemainingPayerCommissionTotalTahawy:previous.commissionTahawy,
          previousRemainingPayerBuyerCommissionTahawy:previous.buyerCommissionTahawy,
          previousRemainingPayerSellerCommissionTahawy:previous.sellerCommissionTahawy,
          remainingPayerCommissionTotalTahawy:next.remaining.commissionTahawy,
          remainingPayerBuyerCommissionTahawy:next.remaining.buyerCommissionTahawy,
          remainingPayerSellerCommissionTahawy:next.remaining.sellerCommissionTahawy,
          adjustmentCancelledPayerCommissionTotalTahawy:deltaTotal.toString(),
          adjustmentCancelledPayerBuyerCommissionTahawy:deltaBuyer.toString(),
          adjustmentCancelledPayerSellerCommissionTahawy:deltaSeller.toString(),
          cancelledPayerCommissionTotalTahawy:next.cancelledCommissionTahawy,
          cancelledPayerBuyerCommissionTahawy:next.cancelledBuyerCommissionTahawy,
          cancelledPayerSellerCommissionTahawy:next.cancelledSellerCommissionTahawy,
        };
      } catch {
        return {ok:false as const,message:"تعذر حساب فروق TAHAWY للإلغاء الجزئي؛ لم يتم تغيير المخزون أو سجل الطلب."};
      }
    } else {
      payerAdjustmentFields={
        payerRuleVersion:null,originalPayerCommissionTotalTahawy:null,originalPayerBuyerCommissionTahawy:null,
        originalPayerSellerCommissionTahawy:null,previousRemainingPayerCommissionTotalTahawy:null,
        previousRemainingPayerBuyerCommissionTahawy:null,previousRemainingPayerSellerCommissionTahawy:null,
        remainingPayerCommissionTotalTahawy:null,remainingPayerBuyerCommissionTahawy:null,
        remainingPayerSellerCommissionTahawy:null,adjustmentCancelledPayerCommissionTotalTahawy:null,
        adjustmentCancelledPayerBuyerCommissionTahawy:null,adjustmentCancelledPayerSellerCommissionTahawy:null,
        cancelledPayerCommissionTotalTahawy:null,cancelledPayerBuyerCommissionTahawy:null,
        cancelledPayerSellerCommissionTahawy:null,
      };
    }
    let adjustmentId:string,eventId:string;
    try {
      adjustmentId=crypto.randomUUID();
      eventId=crypto.randomUUID();
    } catch {
      return {ok:false as const,message:"تعذر إنشاء هوية آمنة لتعديل الكمية؛ لم يتم تعديل الطلب أو المخزون."};
    }
    const originalSnapshot={
      orderId:order.id,productId:order.product_id,merchantId:order.merchant_id,customerUserId:order.customer_user_id,
      quantity:order.quantity,unitPriceMinor:order.unit_price_minor,totalMinor:order.total_minor,
      commissionBasisMinor:order.commission_basis_minor,commissionTotalMinor:order.commission_total_minor,
      buyerCommissionMinor:order.buyer_commission_minor,sellerCommissionMinor:order.seller_commission_minor,
      buyerPayableTotalMinor:order.buyer_payable_total_minor,sellerNetMinor:order.seller_net_minor,
      commissionSnapshotRequired:order.commission_snapshot_required,commissionPolicyVersion:order.commission_policy_version,
      commissionTransactionKind:order.commission_transaction_kind,commissionRateRuleVersion:order.commission_rate_rule_version,
      commissionRateBasisPoints:order.commission_rate_basis_points,commissionPayerRuleVersion:order.commission_payer_rule_version,
      commissionPayer:order.commission_payer,commissionSplitRuleVersion:order.commission_split_rule_version,
      currency:order.currency,currencyMinorUnitPrecision:order.currency_minor_unit_precision,
      currencyDefinitionVersionId:order.currency_definition_version_id,
      commissionPayerTahawyRuleVersion:order.commission_payer_tahawy_rule_version,
      commissionTotalTahawy:order.commission_total_tahawy,buyerCommissionTahawy:order.buyer_commission_tahawy,
      sellerCommissionTahawy:order.seller_commission_tahawy,budgetSurplusRemainderTahawy:order.budget_surplus_remainder_tahawy,
      commissionPayerTahawySnapshotJson:order.commission_payer_tahawy_snapshot_json,
      commissionPayerTahawySnapshotSha256:order.commission_payer_tahawy_snapshot_sha256,
    };
    let originalSnapshotSha256:string;
    try {
      originalSnapshotSha256=await digestHex(JSON.stringify(originalSnapshot));
    } catch {
      return {ok:false as const,message:"تعذر إنشاء بصمة لقطة الطلب الأصلية؛ لم يتم تعديل الطلب أو المخزون."};
    }
    const adjustmentEvidence={
      schemaVersion:1,adjustmentId,orderId:order.id,actorUserId:actor.id,actorRole:actor.role,
      requestedQuantity:data.quantity,acceptedQuantity:data.quantity,remainingQuantity:revised.remainingQuantity,
      reason:data.reason,idempotencyKey:data.idempotencyKey,originalSnapshotSha256,
      originalQuantity:revised.originalQuantity,originalGrossMinor:revised.originalGrossMinor,
      originalCommissionMinor:revised.originalCommissionMinor,
      originalBuyerCommissionMinor:revised.originalBuyerCommissionMinor,
      originalSellerCommissionMinor:revised.originalSellerCommissionMinor,
      previousRemainingGrossMinor:previousRevision.remainingGrossMinor,previousRemainingCommissionMinor:previousRevision.remainingCommissionMinor,
      remainingGrossMinor:revised.remainingGrossMinor,remainingCommissionMinor:revised.remainingCommissionMinor,
      remainingBuyerCommissionMinor:revised.remainingBuyerCommissionMinor,
      remainingSellerCommissionMinor:revised.remainingSellerCommissionMinor,
      cancelledGrossMinor:revised.cancelledGrossMinor,cancelledCommissionMinor:revised.cancelledCommissionMinor,
      cancelledBuyerCommissionMinor:revised.cancelledBuyerCommissionMinor,
      cancelledSellerCommissionMinor:revised.cancelledSellerCommissionMinor,
      currency:order.currency,currencyMinorUnitPrecision:order.currency_minor_unit_precision,
      currencyDefinitionVersionId:order.currency_definition_version_id,
      payerAdjustmentFields,
    };
    let adjustmentSnapshotSha256:string;
    try {
      adjustmentSnapshotSha256=await digestHex(JSON.stringify(adjustmentEvidence));
    } catch {
      return {ok:false as const,message:"تعذر إنشاء بصمة إثبات الإلغاء الجزئي؛ لم يتم تعديل الطلب أو المخزون."};
    }
    const adjustmentCancelledGrossMinor=previousRevision.remainingGrossMinor-revised.remainingGrossMinor;
    const adjustmentCancelledCommissionMinor=previousRevision.remainingCommissionMinor-revised.remainingCommissionMinor;
    const legacyBuyerPaidProjection=order.commission_policy_version==="commission-policy-v4-ordinary-250bp-buyer-pays";
    const legacyAsymmetricSharedProjection=order.commission_policy_version==="commission-policy-v5-ordinary-250bp-shared-payers"
      && order.commission_payer_tahawy_rule_version===null;
    const adjustmentCancelledBuyerCommissionMinor=snapshotlessOrder?0:legacyBuyerPaidProjection
      ? adjustmentCancelledCommissionMinor
      : legacyAsymmetricSharedProjection
        ? previousRevision.remainingBuyerCommissionMinor-revised.remainingBuyerCommissionMinor
        : Math.floor(adjustmentCancelledCommissionMinor/2);
    const adjustmentCancelledSellerCommissionMinor=snapshotlessOrder||legacyBuyerPaidProjection
      ? 0
      : legacyAsymmetricSharedProjection
        ? previousRevision.remainingSellerCommissionMinor-revised.remainingSellerCommissionMinor
        : Math.floor(adjustmentCancelledCommissionMinor/2);
    const nextSequence=cancelledQuantityBefore===0?1:await (async()=>{
      try {
        const row=await db.prepare("SELECT COALESCE(MAX(sequence_number),0)+1 AS next_sequence FROM order_quantity_adjustments WHERE order_id=?").bind(order.id).first<{next_sequence:number}>();
        if (!Number.isSafeInteger(row?.next_sequence) || row!.next_sequence<1) throw new Error("invalid adjustment sequence");
        return row!.next_sequence;
      } catch {
        throw new Error("unable to resolve adjustment sequence");
      }
    })().catch(()=>null);
    if (nextSequence===null) return {ok:false as const,message:"تعذر تحديد تسلسل الإلغاء الجزئي؛ لم يتم تعديل الطلب أو المخزون."};
    const note=(actor.role==="customer"?"إلغاء جزئي تلقائي بطلب العميل: ":"إلغاء جزئي من التاجر: ")+data.reason;
    let adjustmentInsertGuardId:string;
    let stockRestoreGuardId:string;
    let partialEventGuardId:string;
    try {
      adjustmentInsertGuardId=crypto.randomUUID();
      stockRestoreGuardId=crypto.randomUUID();
      partialEventGuardId=crypto.randomUUID();
    } catch {
      return {ok:false as const,message:"تعذر إنشاء معرفات تدقيق آمنة للإلغاء الجزئي؛ لم يتم تعديل الطلب أو المخزون."};
    }

    try{
      const results = await db.batch([
        db.prepare("INSERT INTO order_quantity_adjustments (id,order_id,sequence_number,product_id,merchant_id,customer_user_id,actor_user_id,actor_role,requested_quantity,accepted_quantity,remaining_quantity,reason,idempotency_key,original_quantity,original_gross_minor,original_commission_minor,original_buyer_commission_minor,original_seller_commission_minor,remaining_gross_minor,remaining_commission_minor,remaining_buyer_commission_minor,remaining_seller_commission_minor,adjustment_cancelled_gross_minor,adjustment_cancelled_commission_minor,adjustment_cancelled_buyer_commission_minor,adjustment_cancelled_seller_commission_minor,cancelled_gross_minor,cancelled_commission_minor,cancelled_buyer_commission_minor,cancelled_seller_commission_minor,currency,currency_minor_unit_precision,currency_definition_version_id,original_snapshot_sha256,adjustment_snapshot_sha256,payer_rule_version,original_payer_commission_total_tahawy,original_payer_buyer_commission_tahawy,original_payer_seller_commission_tahawy,previous_remaining_payer_commission_total_tahawy,previous_remaining_payer_buyer_commission_tahawy,previous_remaining_payer_seller_commission_tahawy,remaining_payer_commission_total_tahawy,remaining_payer_buyer_commission_tahawy,remaining_payer_seller_commission_tahawy,adjustment_cancelled_payer_commission_total_tahawy,adjustment_cancelled_payer_buyer_commission_tahawy,adjustment_cancelled_payer_seller_commission_tahawy,cancelled_payer_commission_total_tahawy,cancelled_payer_buyer_commission_tahawy,cancelled_payer_seller_commission_tahawy) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(adjustmentId,order.id,nextSequence,order.product_id,order.merchant_id,order.customer_user_id,actor.id,actor.role,data.quantity,data.quantity,revised.remainingQuantity,data.reason,data.idempotencyKey,revised.originalQuantity,revised.originalGrossMinor,revised.originalCommissionMinor,revised.originalBuyerCommissionMinor,revised.originalSellerCommissionMinor,revised.remainingGrossMinor,revised.remainingCommissionMinor,revised.remainingBuyerCommissionMinor,revised.remainingSellerCommissionMinor,adjustmentCancelledGrossMinor,adjustmentCancelledCommissionMinor,adjustmentCancelledBuyerCommissionMinor,adjustmentCancelledSellerCommissionMinor,revised.cancelledGrossMinor,revised.cancelledCommissionMinor,revised.cancelledBuyerCommissionMinor,revised.cancelledSellerCommissionMinor,order.currency,order.currency_minor_unit_precision,order.currency_definition_version_id,originalSnapshotSha256,adjustmentSnapshotSha256,
            payerAdjustmentFields.payerRuleVersion,payerAdjustmentFields.originalPayerCommissionTotalTahawy,
            payerAdjustmentFields.originalPayerBuyerCommissionTahawy,payerAdjustmentFields.originalPayerSellerCommissionTahawy,
            payerAdjustmentFields.previousRemainingPayerCommissionTotalTahawy,payerAdjustmentFields.previousRemainingPayerBuyerCommissionTahawy,
            payerAdjustmentFields.previousRemainingPayerSellerCommissionTahawy,payerAdjustmentFields.remainingPayerCommissionTotalTahawy,
            payerAdjustmentFields.remainingPayerBuyerCommissionTahawy,payerAdjustmentFields.remainingPayerSellerCommissionTahawy,
            payerAdjustmentFields.adjustmentCancelledPayerCommissionTotalTahawy,payerAdjustmentFields.adjustmentCancelledPayerBuyerCommissionTahawy,
            payerAdjustmentFields.adjustmentCancelledPayerSellerCommissionTahawy,payerAdjustmentFields.cancelledPayerCommissionTotalTahawy,
            payerAdjustmentFields.cancelledPayerBuyerCommissionTahawy,payerAdjustmentFields.cancelledPayerSellerCommissionTahawy),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'partial_adjustment_insert_guard','',? WHERE changes()<>1")
          .bind(adjustmentInsertGuardId,actor.id),
        db.prepare("UPDATE products SET stock=stock+? WHERE id=? AND owner_id=? AND stock<=9007199254740991-? AND EXISTS(SELECT 1 FROM order_quantity_adjustments WHERE id=? AND order_id=?)")
          .bind(data.quantity,order.product_id,order.merchant_id,data.quantity,adjustmentId,order.id),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'partial_stock_restore_guard','',? WHERE changes()<>1")
          .bind(stockRestoreGuardId,actor.id),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id,quantity_adjustment_id) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM products WHERE id=? AND owner_id=? AND EXISTS(SELECT 1 FROM order_quantity_adjustments WHERE id=?))")
          .bind(eventId,order.id,"partially_cancelled",note,actor.id,adjustmentId,order.product_id,order.merchant_id,adjustmentId),
        db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'partial_event_guard','',? WHERE changes()<>1")
          .bind(partialEventGuardId,actor.id),
      ]);
      if (!Array.isArray(results) || results.length !== 6
        || results.some(result => result.success !== true)
        || Number(results[0]?.meta?.changes ?? 0) !== 1
        || Number(results[1]?.meta?.changes ?? 0) !== 0
        || Number(results[2]?.meta?.changes ?? 0) !== 1
        || Number(results[3]?.meta?.changes ?? 0) !== 0
        || Number(results[4]?.meta?.changes ?? 0) !== 1
        || Number(results[5]?.meta?.changes ?? 0) !== 0) {
        throw new Error("partial cancellation D1 batch was not fully confirmed");
      }
    }catch{
      let replay:AdjustmentReplay|null;
      try { replay=await findCommittedReplay(db,data.idempotencyKey); } catch {
        return {ok:false as const,message:"تعذر تأكيد نتيجة الإلغاء الجزئي بعد تعثر الدفعة؛ لا تبدأ محاولة جديدة بمفتاح مختلف قبل مراجعة سجل الطلب."};
      }
      if(replay && replay.order_id===data.orderId && replay.actor_user_id===actor.id
        && replay.actor_role===actor.role && replay.requested_quantity===data.quantity && replay.reason===data.reason){
        return {ok:true as const,replayed:true,remainingQuantity:replay.remaining_quantity,message:"تم تأكيد الإلغاء الجزئي السابق دون إعادة المخزون."};
      }
      return {ok:false as const,message:"تعذر تنفيذ الإلغاء الجزئي ذريًا؛ لم نعتمد التغيير وأوقفنا العملية للمراجعة."};
    }
    return {ok:true as const,replayed:false,remainingQuantity:revised.remainingQuantity,message:"تم تنفيذ الإلغاء الجزئي تلقائيًا وتحديث المخزون وسجل الطلب مرة واحدة."};
  });
