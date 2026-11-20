import { createServerFn } from "@tanstack/react-start";

import { z } from "zod";
import { bindings } from "../bindings.server";
import { currentUser, requireDb } from "../server/identity-context.server";
import { COMMISSION_RATE_RULE_VERSION, calculateCommissionMinor, calculateFixedCommissionComponents } from "../commerce/commission-allocation";
import { buildCommissionFulfillmentPlan } from "../commerce/commission-fulfillment-plan";
import { buildAssociationFulfillmentPlan } from "../commerce/association-fulfillment-plan";
import { loadAssociationFulfillmentCandidates } from "../commerce/association-fulfillment-candidate-loader";
import { isAssociationRewardReplayDistributionValid } from "../commerce/association-reward-replay-validator";
import { loadAssociationRewardReplayRows } from "../commerce/association-reward-replay-reader";
import { loadFulfilledOrderReplayIntegrity } from "../commerce/fulfilled-order-replay-integrity-reader";
import { resolveLegacyFulfilledReplayAllocation } from "../commerce/fulfilled-order-replay-allocation-resolver";
import { loadFulfilledOrderReplayAllocation } from "../commerce/fulfilled-order-replay-allocation-reader";
import { loadReferralV3ReplayEnrollment } from "../commerce/referral-v3-replay-enrollment-reader";
import { loadReferralV3ReplayEnrollmentIds } from "../commerce/referral-v3-replay-enrollment-cardinality-reader";
import { loadReferralV3ReplayEvidenceSnapshots } from "../commerce/referral-v3-replay-evidence-reader";
import { buildCommissionComponentAccrualStatements } from "../commerce/commission-component-accrual-writer";
import { buildHorizontalEligibilityDecisionStatements } from "../commerce/horizontal-eligibility-decision-writer";
import { buildAssociationRewardStatementPlan } from "../commerce/association-reward-statement-plan";
import { buildReferralCommissionReserveStatements } from "../commerce/referral-commission-reserve-writer";
import { buildTerminalFulfillmentGuardStatement } from "../commerce/terminal-fulfillment-guard-writer";
import { buildCommissionAllocationInsertPlan } from "../commerce/commission-allocation-insert-plan";
import { buildOrderFulfillmentTransitionStatement } from "../commerce/order-fulfillment-transition-writer";
import { buildRouteFulfilledEvidenceStatement } from "../commerce/route-fulfilled-evidence-writer";
import { buildRouteChainFulfilledEventStatement } from "../commerce/route-chain-fulfilled-event-writer";
import { buildRouteChainFulfillmentStatement } from "../commerce/route-chain-fulfillment-writer";
import { buildCommissionAllocatedEventStatement } from "../commerce/commission-allocated-event-writer";
import { buildReferralV2FulfillmentSentinelStatement } from "../commerce/referral-v2-fulfillment-sentinel-writer";
import { calculateCommissionTahawy, splitCommissionTahawy, TAHAWY_COMMISSION_RULE_VERSION } from "../commerce/commission-tahawy";

import { hasValidBuyerPaidCommissionOrderSnapshot } from "../commerce/buyer-paid-commission-pricing";


import { type RegistrationTreeRuleVersion } from "../commerce/registration-referral-weighting";

import { REFERRAL_CHANNEL_RULE_VERSION_V1, REFERRAL_CHANNEL_RULE_VERSION_V2, REFERRAL_DISTRIBUTION_POLICY_V2 } from "../commerce/referral-channel-allocation";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION } from "../commerce/horizontal-referral-eligibility";

import { loadReferralV2VerticalEvidenceSnapshot } from "../commerce/referral-v2-vertical-evidence";
import { buildReferralV2FulfillmentEvidencePlan } from "../commerce/referral-v2-fulfillment-evidence-plan";

import { buildReferralV3FulfillmentBatchPlan, isReferralV3FulfillmentEnabled, loadReferralV3FulfillmentPreflights } from "../commerce/referral-v3-fulfillment-batch-plan";
import { resolveAndValidateReferralV3ReplayAllocation } from "../commerce/referral-v3-replay-allocation";
import { resolveHorizontalReferralEligibilityEvidence, type HorizontalReferralEligibilityDecision } from "../commerce/horizontal-referral-eligibility-evidence";
import { loadOrderReferralChannelAvailability } from "../commerce/order-referral-channel-availability-loader";
import { loadVerifiedReferralV3RoleAncestry } from "../commerce/referral-v3-role-ancestry-loader";
import { cancelMerchantOrderAtomically } from "./order-cancellation.functions";
import { acceptMerchantOrderAtomically } from "./order-acceptance.functions";

type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: string; currency: string; status: string; referral_code: string | null; commission_status: string; commission_snapshot_required?: number; referral_distribution_policy_version?: string; created_at: string };
type MerchantDashboardOrderRow = Omit<Order, "total_minor"> & { total_minor: number; total_minor_text: string };
const uuid = () => crypto.randomUUID();


export const updateOrderStatus = createServerFn({ method: "POST" }).validator(z.object({ orderId: z.string().min(1), status: z.enum(["accepted","fulfilled","cancelled"]) })).handler(async ({ data }) => {
  const user = await currentUser();
  if (!user || user.role !== "merchant") return { ok: false as const, message: "سجّل الدخول بحساب تاجر أولًا." };
  const db = requireDb();
  const eventNote = data.status === "cancelled" ? "تم إلغاء الطلب وإعادة الكمية إلى المخزون" : "تم تحديث الحالة إلى " + data.status;
  if (data.status === "cancelled") {
    const cancelled = await cancelMerchantOrderAtomically(db,data.orderId,user.id,eventNote);
    if (cancelled === null) return { ok: false as const, message: "تعذر إلغاء الطلب بالكامل؛ تم التراجع عن العملية للحفاظ على حالة الطلب والمخزون وسجل التدقيق." };
    if (!cancelled) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
    return { ok: true as const };
  } else {
    // Enforce the state machine on the server, not only through the UI.
    if (data.status === "fulfilled") {
      const order = await db.prepare("SELECT id,product_id,total_minor,unit_price_minor,quantity,commission_basis_minor,currency,referral_code,status,canonical_product_id,customer_user_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,referral_tree_rule_version,referral_distribution_policy_version FROM orders WHERE id=? AND merchant_id=?").bind(data.orderId,user.id).first<{
        id:string;product_id:string;total_minor:number;unit_price_minor:number;quantity:number;commission_basis_minor:number;currency:string;
        referral_code:string|null;status:string;canonical_product_id:string|null;customer_user_id:string|null;
        commission_snapshot_required:number;commission_policy_version:string|null;commission_transaction_kind:string|null;
        commission_rate_rule_version:string|null;commission_rate_basis_points:number|null;commission_payer_rule_version:string|null;
        commission_payer:string|null;commission_split_rule_version:string|null;commission_total_minor:number|null;
        buyer_commission_minor:number|null;seller_commission_minor:number|null;buyer_payable_total_minor:number|null;seller_net_minor:number|null;referral_tree_rule_version:RegistrationTreeRuleVersion;referral_distribution_policy_version:string;
      }>();
      if (!order) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
      if (!hasValidBuyerPaidCommissionOrderSnapshot({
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
          message: "لا يمكن إكمال الطلب ماليًا لأن لقطة عمولة المشتري غير موجودة أو لا تطابق سعر التاجر وسياسة 2.5% المعتمدة. تم إيقاف التخصيص للمراجعة دون إنشاء قيود مالية.",
        };
      }
      if (order.status === "fulfilled") {
        // A lost response may cause the client to retry after the original atomic
        // fulfillment batch committed. Verify the persisted financial and audit
        // facts; never recreate or mutate any ledger entry on this replay path.
        const expectedCommissionMinor = calculateCommissionMinor(order.commission_basis_minor);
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
        const replayVerticalSnapshot = order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2
          && replayV3Enrollment.results.length === 0
          ? await loadReferralV2VerticalEvidenceSnapshot(db, {
              orderId:order.id,allocationId:replayAllocation.id,merchantId:user.id,
              customerId:order.customer_user_id ?? "",treeRuleVersion:order.referral_tree_rule_version,
              distributionPolicyVersion:REFERRAL_DISTRIBUTION_POLICY_V2,
            })
          : null;
        if (order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2
          && replayV3Enrollment.results.length === 0 && !replayVerticalSnapshot) {
          return { ok:false as const, message:"لقطة أدلة V2 الرأسية غير موجودة أو غير صالحة؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        const channelAvailability = await loadOrderReferralChannelAvailability(
          db,order,user.id,"fulfilled",replayAllocation.id,replayVerticalSnapshot ?? undefined,
          replayV3Enrollment.results.length === 1,
        );
        if (!channelAvailability.routeValid) {
          return { ok:false as const, message:"تعذر إثبات مسار الإحالة المحفوظ؛ أوقفنا إعادة اعتماد التسوية للمراجعة." };
        }
        const baseExpectedTahawy = splitCommissionTahawy(calculateCommissionTahawy(BigInt(order.commission_basis_minor)));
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
            treeWeightingRuleVersion: order.referral_tree_rule_version,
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
            policyVersion: order.referral_distribution_policy_version,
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
            allocationId: replay.id,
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
      const allocationId = uuid();
      // Preserve the independent vertical and horizontal commission pools.
      // Sole-present-path fallback is applied only between the two vertical role paths.
      const channelAvailability = await loadOrderReferralChannelAvailability(
        db,order,user.id,"order_pending",
      );
      if (!channelAvailability.routeValid) {
        return { ok:false as const, message:"مسار الإحالة المرتبط بالطلب غير مكتمل أو غير متطابق؛ لم يتم إنشاء أي قيد مالي." };
      }
      if (!channelAvailability.horizontalReferralEligibilitySnapshotJson
        || !channelAvailability.horizontalReferralEligibilitySnapshotSha256) {
        return { ok:false as const, message:"تعذر تثبيت دليل أهلية الإحالة الأفقية وقت إتمام الطلب؛ أوقفنا إنشاء القيود حتى تكتمل أدلة المخزون." };
      }
      const fulfillmentPlan = buildCommissionFulfillmentPlan(
        order.commission_basis_minor,
        order.referral_distribution_policy_version,
        channelAvailability,
      );
      const { baseAllocation, allocation, baseTahawyAllocation, tahawyAllocation } = fulfillmentPlan;
      const referralV3FulfillmentEnabled = isReferralV3FulfillmentEnabled(bindings().SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED);
      let fulfillmentAllocation = allocation;
      let fulfillmentTahawyAllocation = tahawyAllocation;
      let referralV3Preflights: Awaited<ReturnType<typeof loadReferralV3FulfillmentPreflights>> | null = null;
      let referralV2FulfillmentEvidence: Awaited<ReturnType<typeof buildReferralV2FulfillmentEvidencePlan>> | null = null;
      if (!referralV3FulfillmentEnabled
        && order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2) {
        if (!order.customer_user_id) {
          return { ok:false as const, message:"لا يمكن تثبيت لقطة الإحالة الرأسية لهذا الطلب دون هوية عميل موثقة؛ لم تُنشأ قيود مالية." };
        }
        const [merchantPath, customerPath] = await Promise.all([
          loadVerifiedReferralV3RoleAncestry(db, order.id, user.id, "merchant", "accepted"),
          loadVerifiedReferralV3RoleAncestry(db, order.id, order.customer_user_id, "customer", "accepted"),
        ]);
        referralV2FulfillmentEvidence = await buildReferralV2FulfillmentEvidencePlan({
          db: db as never,
          orderId: order.id,
          allocationId,
          merchantId: user.id,
          customerId: order.customer_user_id,
          actorId: user.id,
          treeRuleVersion: order.referral_tree_rule_version,
          distributionPolicyVersion: REFERRAL_DISTRIBUTION_POLICY_V2,
          merchantPath,
          customerPath,
        });
        if (!referralV2FulfillmentEvidence) {
          return { ok:false as const, message:"تعذر تثبيت أدلة مساري الإحالة الرأسية وحارس ثباتها وقت إتمام الطلب؛ أوقفنا العملية دون إنشاء قيود مالية." };
        }
      }
      if (referralV3FulfillmentEnabled && (allocation.referralTreeShareMinor + allocation.transactionReferralShareMinor > 0
        || tahawyAllocation.referralTreeTahawy + tahawyAllocation.transactionReferralTahawy > 0n)) {
        if (!order.customer_user_id) {
          return { ok:false as const, message:"لا يمكن تشغيل مسار V3 لهذا الطلب دون هوية عميل موثقة؛ لم تُنشأ قيود مالية." };
        }
        try {
          referralV3Preflights = await loadReferralV3FulfillmentPreflights(
            db as never, order.id, user.id, order.customer_user_id,
          );
        } catch {
          return { ok:false as const, message:"تعذر قراءة أدلة الإحالة اللازمة لمسار V3؛ أوقفنا إتمام الطلب دون إنشاء قيود مالية." };
        }
        const { merchantAncestry, customerAncestry, routePreflight } = referralV3Preflights;
        if (!merchantAncestry.evidence.authoritativeComplete
          || !customerAncestry.evidence.authoritativeComplete
          || !routePreflight.evidence.authoritativeComplete) {
          return { ok:false as const, message:"تعذر التحقق الكامل من مسارات الإحالة الرأسية والأفقية؛ أوقفنا إتمام الطلب دون إنشاء قيود مالية." };
        }
        // Keep the original broad-mechanism source pools immutable at fulfillment.
        // V3 evidence-driven transfers are calculated and ledgered only by settlement.
        fulfillmentAllocation = {
          ...allocation,
          referralTreeShareMinor: baseAllocation.referralTreeShareMinor,
          transactionReferralShareMinor: baseAllocation.transactionReferralShareMinor,
        };
        fulfillmentTahawyAllocation = {
          ...tahawyAllocation,
          referralTreeTahawy: baseTahawyAllocation.referralTreeTahawy,
          transactionReferralTahawy: baseTahawyAllocation.transactionReferralTahawy,
        };
      }
      const referralShareMinor = fulfillmentAllocation.referralTreeShareMinor + fulfillmentAllocation.transactionReferralShareMinor;
      // Verified registration ancestry is resolved independently from the order's free-text referral code.
      const associationCandidates = await loadAssociationFulfillmentCandidates(
        db as never,
        order.canonical_product_id ?? null,
        user.id,
      );
      const identity = associationCandidates.identity;
      const candidates = { results: associationCandidates.candidates };
      const associationFulfillmentPlan = buildAssociationFulfillmentPlan(
        allocation.associationPoolMinor,
        user.id,
        candidates.results ?? [],
      );
      const { distribution, matchedProductByMerchant } = associationFulfillmentPlan;
      // Hoist immutable row identities once so later evidence snapshots can bind
      // to the exact rows inserted by this same fulfillment statement plan.
      const routeFulfilledEvidenceId = uuid();
      const routeFulfilledEventId = uuid();
      const horizontalEligibilityDecisionRows = channelAvailability.horizontalReferralEligibilityDecisions.map((decision) => ({
        id: uuid(),
        decision,
      }));
      const allocationInsertPlan = buildCommissionAllocationInsertPlan({
        allocationId,
        orderId: order.id,
        currency: order.currency,
        grossMinor: order.commission_basis_minor,
        commissionMinor: fulfillmentAllocation.commissionMinor,
        commissionRateRuleVersion: COMMISSION_RATE_RULE_VERSION,
        projectShareMinor: fulfillmentAllocation.projectShareMinor,
        referralShareMinor,
        associationPoolMinor: fulfillmentAllocation.associationPoolMinor,
        referralTreeShareMinor: fulfillmentAllocation.referralTreeShareMinor,
        transactionReferralShareMinor: fulfillmentAllocation.transactionReferralShareMinor,
        commissionTahawy: fulfillmentTahawyAllocation.commissionTahawy.toString(),
        projectTahawy: fulfillmentTahawyAllocation.projectTahawy.toString(),
        referralTreeTahawy: fulfillmentTahawyAllocation.referralTreeTahawy.toString(),
        transactionReferralTahawy: fulfillmentTahawyAllocation.transactionReferralTahawy.toString(),
        associationTahawy: fulfillmentTahawyAllocation.associationTahawy.toString(),
        tahawyRuleVersion: TAHAWY_COMMISSION_RULE_VERSION,
        ruleVersion: allocation.ruleVersion,
        referralTreeRuleVersion: order.referral_tree_rule_version,
        referralDistributionPolicyVersion: order.referral_distribution_policy_version,
        referralChannelRuleVersion: REFERRAL_CHANNEL_RULE_VERSION_V2,
        horizontalReferralRuleVersion: channelAvailability.horizontalReferralRuleVersion,
        horizontalReferralEligibilitySnapshotJson: channelAvailability.horizontalReferralEligibilitySnapshotJson,
        horizontalReferralEligibilitySnapshotSha256: channelAvailability.horizontalReferralEligibilitySnapshotSha256,
        merchantId: user.id,
        canonicalProductId: order.canonical_product_id ?? null,
        referralCode: order.referral_code,
      });
      const allocationInsertSql = allocationInsertPlan.sql;
      const allocationInsertValues = allocationInsertPlan.values;
      const statements = [
        // Create the unique ledger entry while the order is still accepted.
        // The database trigger then prevents fulfillment unless this entry exists.
        db.prepare(allocationInsertSql).bind(...allocationInsertValues),
        buildOrderFulfillmentTransitionStatement({ db, orderId: data.orderId, merchantId: user.id, allocationId }),
        buildRouteFulfilledEvidenceStatement({ db, evidenceId: routeFulfilledEvidenceId, allocationId, orderId: order.id }),
        buildRouteChainFulfillmentStatement({ db, orderId: order.id, allocationId }),
        buildRouteChainFulfilledEventStatement({ db, eventId: routeFulfilledEventId, orderId: order.id, allocationId }),
      ];
      const horizontalEligibilityDecisionStatements = buildHorizontalEligibilityDecisionStatements({
        db: db as never,
        orderId: order.id,
        allocationId,
        policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        rows: horizontalEligibilityDecisionRows,
      });
      const componentAccrualStatements = buildCommissionComponentAccrualStatements({
        db: db as never,
        allocationId,
        orderId: order.id,
        currency: order.currency,
        ruleVersion: allocation.ruleVersion,
        createId: uuid,
        components: [
          { componentKey: "project", amountTahawy: fulfillmentTahawyAllocation.projectTahawy },
          { componentKey: "referral_tree", amountTahawy: fulfillmentTahawyAllocation.referralTreeTahawy },
          { componentKey: "transaction_referral", amountTahawy: fulfillmentTahawyAllocation.transactionReferralTahawy },
          { componentKey: "association", amountTahawy: fulfillmentTahawyAllocation.associationTahawy },
        ],
      });
      // Persist per-merchant eligibility decisions before the fulfillment transition.
      // The database rechecks sales, aggregate stock, open episode and remaining allowance.
      statements.splice(1, 0, ...horizontalEligibilityDecisionStatements);
      // Preserve exact TAHAWY pools in the same atomic transaction as the order and allocation.
      statements.splice(1 + horizontalEligibilityDecisionStatements.length, 0, ...componentAccrualStatements);
      // Keep both referral mechanisms held until their attribution paths are
      // independently verified and reconciled; the writer only prepares SQL.
      statements.push(...buildReferralCommissionReserveStatements({
        db: db as never,
        allocationId,
        referralShareMinor,
        createId: uuid,
      }));
      const associationRewardStatementPlan = buildAssociationRewardStatementPlan({
        db: db as never,
        allocationId,
        orderId: order.id,
        sellerMerchantId: user.id,
        canonicalProductId: order.canonical_product_id,
        currency: order.currency,
        ruleVersion: allocation.ruleVersion,
        associationPoolMinor: allocation.associationPoolMinor,
        associationPoolTahawy: tahawyAllocation.associationTahawy,
        eligibleMerchantIds: distribution.eligibleMerchantIds,
        rewards: distribution.rewards,
        matchedProductByMerchant,
        identityNeedsReview: identity?.verification_status !== "verified",
        createId: uuid,
      });
      const {
        associationBaseTahawy,
        associationRemainderTahawy,
        expectedTahawyRewardCount,
      } = associationRewardStatementPlan;
      statements.push(...associationRewardStatementPlan.statements);
      const commissionEventId = uuid();
      statements.push(buildCommissionAllocatedEventStatement({ db, eventId: commissionEventId, orderId: order.id, actorUserId: user.id, allocationId }));
      // Component accrual statements are inserted before the fulfillment transition.
      // Keep the result index explicit so we verify the order update, not the first accrual.
      const fulfillmentTransitionResultIndex = 1 + horizontalEligibilityDecisionStatements.length + componentAccrualStatements.length;
      // D1 batch is atomic on SQL errors, but a conditional statement may affect zero rows without throwing.
      // Require the exact commission event as well as the allocation and fulfilled transition;
      // otherwise a suppressed audit insert could silently commit a financially incomplete batch.
statements.push(buildTerminalFulfillmentGuardStatement({
  db,
  createId: uuid,
  actorUserId: user.id,
  commissionEventId,
  orderId: order.id,
  merchantId: user.id,
  allocationId,
  expectedTahawyRewardCount,
  associationBaseTahawy,
  associationRemainderTahawy,
}));
      if (referralV2FulfillmentEvidence) {
        statements.splice(fulfillmentTransitionResultIndex + 1, 0,
          db.prepare(referralV2FulfillmentEvidence.evidenceInsert.sql).bind(...referralV2FulfillmentEvidence.evidenceInsert.values));
        statements.push(referralV2FulfillmentEvidence.ancestryGuard as never);
        statements.push(buildReferralV2FulfillmentSentinelStatement({
            db,
            sentinelId: uuid(),
            actorUserId: user.id,
            evidenceId: referralV2FulfillmentEvidence.evidenceInsert.expected.id,
            allocationId,
            orderId: order.id,
            merchantId: user.id,
            customerId: order.customer_user_id,
            snapshotSha256: referralV2FulfillmentEvidence.evidenceInsert.expected.snapshot_sha256,
          }));
      }
      let batchStatements: unknown[] = statements;
      let actualFulfillmentTransitionResultIndex = fulfillmentTransitionResultIndex;
      if (referralV3FulfillmentEnabled && (referralShareMinor > 0
        || fulfillmentTahawyAllocation.referralTreeTahawy + fulfillmentTahawyAllocation.transactionReferralTahawy > 0n)) {
        if (!order.customer_user_id) {
          return { ok:false as const, message:"لا يمكن تشغيل مسار V3 لهذا الطلب دون هوية عميل موثقة؛ لم تُنشأ قيود مالية." };
        }
        const v3Batch = await buildReferralV3FulfillmentBatchPlan(db as never, {
          orderId: order.id,
          merchantId: user.id,
          customerId: order.customer_user_id,
          productId: order.product_id,
          canonicalProductId: order.canonical_product_id,
          allocationId,
          currency: order.currency,
          treeWeightingRuleVersion: order.referral_tree_rule_version,
          verticalSourcePoolMinor: fulfillmentAllocation.referralTreeShareMinor,
          horizontalSourcePoolMinor: fulfillmentAllocation.transactionReferralShareMinor,
          verticalSourcePoolTahawy: fulfillmentTahawyAllocation.referralTreeTahawy.toString(),
          horizontalSourcePoolTahawy: fulfillmentTahawyAllocation.transactionReferralTahawy.toString(),
          horizontalReferralRuleVersion: channelAvailability.horizontalReferralRuleVersion,
          horizontalEligibilitySnapshotJson: channelAvailability.horizontalReferralEligibilitySnapshotJson!,
          horizontalEligibilitySnapshotSha256: channelAvailability.horizontalReferralEligibilitySnapshotSha256!,
          eligibilityDecisions: horizontalEligibilityDecisionRows,
          allocationInsert: {
            sql: allocationInsertSql,
            values: allocationInsertValues,
            expected: { id: allocationId, order_id: order.id },
          },
          preTransitionStatements: statements.slice(1, fulfillmentTransitionResultIndex) as never,
          fulfillmentTransition: statements[fulfillmentTransitionResultIndex] as never,
          postTransitionStatements: statements.slice(fulfillmentTransitionResultIndex + 1) as never,
          fulfilledEventId: routeFulfilledEventId,
          fulfilledEvidenceId: routeFulfilledEvidenceId,
          actorId: user.id,
          preflights: referralV3Preflights!,
        });
        if (!v3Batch) {
          return { ok:false as const, message:"تعذر استكمال فحوص V3 المسبقة أو بناء أدلة التسوية الذرية؛ أوقفنا إتمام الطلب دون إنشاء قيود." };
        }
        batchStatements = v3Batch;
        actualFulfillmentTransitionResultIndex = fulfillmentTransitionResultIndex + 1;
      }
      let results;
      try {
        results = await db.batch(batchStatements as never);
      } catch {
        return { ok: false as const, message: "لم تكتمل عملية البيع ودفتر العمولة معًا؛ تم رفض العملية. راجع حالة الطلب قبل إعادة المحاولة." };
      }
      if (!results[0]?.meta?.changes) return { ok: false as const, message: "تعذر تسجيل دفتر العمولة بشكل فريد؛ يلزم مراجعة سجل الطلب قبل أي تسوية." };
      if (!results[actualFulfillmentTransitionResultIndex]?.meta?.changes) return { ok: false as const, message: "لم يتم تحديث الطلب. ربما تغيّرت حالته في طلب متزامن." };
      return { ok: true as const, message: "تم إتمام الطلب وتسجيل تقسيم العمولة الثابت 50% للمشروع و20% لشجرة الإحالات و20% لإحالة الصفقة و10% للجمعية. حصص الإحالة والجمعية تظل محجوزة حتى التحقق والتسوية." };
    }
    const accepted = await acceptMerchantOrderAtomically(db,data.orderId,user.id,eventNote);
    if (accepted === null) return { ok: false as const, message: "تعذر تحديث الطلب وتسجيل حدث التدقيق معًا؛ تم التراجع عن العملية." };
    if (!accepted) return { ok: false as const, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
    return { ok: true as const };
  }
});
