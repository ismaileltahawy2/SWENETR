import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { bindings } from "../bindings.server";
import { isCommissionLaunchEnabled } from "../commerce/commission-launch-gate";
import { digestHex, digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";
import { calculateMerchantListedOrderPrice } from "../commerce/merchant-listed-price";
import { orderPayerResponseFields } from "../commerce/order-payer-response";

import { matchesOrderPlacementRequest } from "../commerce/order-placement-idempotency";
import { buildStockoutRouteJourneySnapshot } from "../commerce/stockout-route-journey-snapshot";
import { REGISTRATION_TREE_RULE_V1 } from "../commerce/registration-referral-weighting";
import { REFERRAL_DISTRIBUTION_POLICY_V1, REFERRAL_DISTRIBUTION_POLICY_V2 } from "../commerce/referral-channel-allocation";
import { hasValidBuyerPaidCommissionOrderSnapshot, COMMISSION_DESTINATION_POLICY_V2, COMMISSION_PAYER_TAHAWY_RULE_VERSION, snapshotCommissionOrderPayers } from "../commerce/commission-engine";

type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
const uuid = () => crypto.randomUUID();



function hasNoCommissionOrderSnapshot(row: {
  commission_snapshot_required: number;
  commission_basis_minor: number | null;
  referral_tree_rule_version: string | null;
  referral_distribution_policy_version: string | null;
  commission_destination_policy_version: string | null;
  commission_policy_version: string | null;
  commission_transaction_kind: string | null;
  commission_rate_rule_version: string | null;
  commission_rate_basis_points: number | null;
  commission_payer_rule_version: string | null;
  commission_payer: string | null;
  commission_split_rule_version: string | null;
  commission_total_minor: number | null;
  buyer_commission_minor: number | null;
  seller_commission_minor: number | null;
  buyer_payable_total_minor: number | null;
  seller_net_minor: number | null;
  commission_payer_tahawy_rule_version: string | null;
  commission_total_tahawy: string | null;
  buyer_commission_tahawy: string | null;
  seller_commission_tahawy: string | null;
  budget_surplus_remainder_tahawy: string | null;
  commission_payer_tahawy_snapshot_json: string | null;
  commission_payer_tahawy_snapshot_sha256: string | null;
}): boolean {
  return row.commission_snapshot_required === 0
    && row.commission_basis_minor === 0
    && row.referral_tree_rule_version === REGISTRATION_TREE_RULE_V1
    && row.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V1
    && row.commission_destination_policy_version === null
    && row.commission_policy_version === null
    && row.commission_transaction_kind === null
    && row.commission_rate_rule_version === null
    && row.commission_rate_basis_points === null
    && row.commission_payer_rule_version === null
    && row.commission_payer === null
    && row.commission_split_rule_version === null
    && row.commission_total_minor === null
    && row.buyer_commission_minor === null
    && row.seller_commission_minor === null
    && row.buyer_payable_total_minor === null
    && row.seller_net_minor === null
    && row.commission_payer_tahawy_rule_version === null
    && row.commission_total_tahawy === null
    && row.buyer_commission_tahawy === null
    && row.seller_commission_tahawy === null
    && row.budget_surplus_remainder_tahawy === null
    && row.commission_payer_tahawy_snapshot_json === null
    && row.commission_payer_tahawy_snapshot_sha256 === null;
}

type PersistedCommissionPayerTahawySnapshot = {
  idempotency_key: string;
  merchant_id: string | null;
  unit_price_minor: number;
  quantity: number;
  currency: string;
  currency_minor_unit_precision: number;
  currency_definition_version_id: string | null;
  commission_payer_tahawy_rule_version: string | null;
  commission_total_tahawy: string | null;
  buyer_commission_tahawy: string | null;
  seller_commission_tahawy: string | null;
  budget_surplus_remainder_tahawy: string | null;
  commission_payer_tahawy_snapshot_json: string | null;
  commission_payer_tahawy_snapshot_sha256: string | null;
};

async function hasValidCommissionPayerTahawyOrderSnapshot(
  row: PersistedCommissionPayerTahawySnapshot,
): Promise<boolean> {
  if (!row.merchant_id || !row.currency_definition_version_id
    || row.commission_payer_tahawy_rule_version !== COMMISSION_PAYER_TAHAWY_RULE_VERSION) {
    return false;
  }
  try {
    const expected = snapshotCommissionOrderPayers({
      lineId: row.idempotency_key,
      merchantId: row.merchant_id,
      listedUnitMinor: row.unit_price_minor,
      merchantDiscountUnitMinor: 0,
      quantity: row.quantity,
      currency: {
        currency: row.currency,
        minorUnitPrecision: row.currency_minor_unit_precision,
        definitionVersionId: row.currency_definition_version_id,
      },
    }).tahawyPayer;
    const snapshotJson = JSON.stringify(expected);
    return row.commission_total_tahawy === expected.commissionTahawy
      && row.buyer_commission_tahawy === expected.buyerCommissionTahawy
      && row.seller_commission_tahawy === expected.sellerCommissionTahawy
      && row.budget_surplus_remainder_tahawy === expected.budgetSurplusRemainderTahawy
      && row.commission_payer_tahawy_snapshot_json === snapshotJson
      && row.commission_payer_tahawy_snapshot_sha256 === await digestHex(snapshotJson);
  } catch {
    return false;
  }
}

export const placeOrder = createServerFn({ method: "POST" }).validator(z.object({ productId: z.string().min(1), commissionLaunchEnabled: z.boolean(), customerEmail: z.preprocess((value) => typeof value === "string" && value.trim() === "" ? undefined : value, z.string().trim().email().max(254).optional()), stockoutRouteId: z.string().trim().min(1).max(120).optional(), journeyId: z.string().trim().min(1).max(120).optional(), customerName: z.string().trim().min(2).max(90), phone: z.string().trim().min(7).max(30), address: z.string().trim().min(5).max(400), quantity: z.number().int().min(1).max(100), referralCode: z.string().trim().max(80).optional().default(""), idempotencyKey: z.string().uuid() })).handler(async ({ data }) => {
    requireSameOriginRequest();
    setPrivateNoStore();
  let db: ReturnType<typeof requireDb>;
  try { db = requireDb(); } catch {
    return {ok:false as const,message:"خدمة تسجيل الطلبات غير متاحة حاليًا؛ لم يتم حجز المخزون."};
  }
  let actor: Awaited<ReturnType<typeof currentUser>>;
  try { actor = await currentUser(); } catch {
    return {ok:false as const,message:"تعذر التحقق من جلسة العميل؛ لم يتم حجز المخزون أو إنشاء الطلب."};
  }
  const customerUserId = actor?.role === "customer" ? actor.id : null;
  const customerEmail = data.customerEmail ?? null;
  // Route purchases retain ordinary guest checkout. Authenticated non-customer
  // roles cannot impersonate a buyer; a guest order must complete the verified
  // one-time contact claim before fulfillment or commission allocation (D1 0361).
  if (data.stockoutRouteId && actor && actor.role !== "customer") {
    return { ok: false as const, message: "الشراء عبر مسار الإحالة متاح لحساب العميل أو كضيف؛ لا يمكن استخدام حساب تاجر أو مورد كمشترٍ." };
  }
  // A retry reuses the client-generated key. Resolve an already committed order
  // before rate limiting or touching inventory so a lost response cannot
  // reserve stock twice.
  let priorLookupFailed = false;
  const prior = await (async () => {
    try {
      return await db.prepare("SELECT o.id,o.product_id,o.merchant_id,o.customer_name,o.customer_phone,o.customer_email,o.delivery_address,o.quantity,o.unit_price_minor,o.total_minor,o.commission_basis_minor,o.commission_snapshot_required,o.commission_policy_version,o.commission_transaction_kind,o.commission_rate_rule_version,o.commission_rate_basis_points,o.commission_payer_rule_version,o.commission_payer,o.commission_split_rule_version,o.commission_total_minor,o.buyer_commission_minor,o.seller_commission_minor,o.buyer_payable_total_minor,o.seller_net_minor,o.referral_tree_rule_version,o.referral_distribution_policy_version,o.commission_destination_policy_version,o.currency,o.currency_minor_unit_precision,o.currency_definition_version_id,o.idempotency_key,o.commission_payer_tahawy_rule_version,o.commission_total_tahawy,o.buyer_commission_tahawy,o.seller_commission_tahawy,o.budget_surplus_remainder_tahawy,o.commission_payer_tahawy_snapshot_json,o.commission_payer_tahawy_snapshot_sha256,o.referral_code,o.customer_user_id,COALESCE((SELECT s.starting_route_id FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id WHERE i.order_id=o.id),(SELECT i.route_id FROM stockout_route_order_intents i WHERE i.order_id=o.id)) AS stockout_route_id,(SELECT i.journey_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_journey_id,(SELECT i.journey_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS journey_id,(SELECT s.idempotency_key FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id WHERE i.order_id=o.id) AS journey_session_key,EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created') AS has_created_event FROM orders o WHERE o.idempotency_key=?").bind(data.idempotencyKey).first<{id:string;product_id:string;merchant_id:string|null;customer_name:string;customer_phone:string;customer_email:string|null;delivery_address:string;quantity:number;unit_price_minor:number;total_minor:number;commission_basis_minor:number|null;commission_snapshot_required:number;commission_policy_version:string|null;commission_transaction_kind:string|null;commission_rate_rule_version:string|null;commission_rate_basis_points:number|null;commission_payer_rule_version:string|null;commission_payer:string|null;commission_split_rule_version:string|null;commission_total_minor:number|null;buyer_commission_minor:number|null;seller_commission_minor:number|null;buyer_payable_total_minor:number|null;seller_net_minor:number|null;referral_tree_rule_version:string|null;referral_distribution_policy_version:string|null;commission_destination_policy_version:string|null;currency:string;currency_minor_unit_precision:number;currency_definition_version_id:string|null;idempotency_key:string;commission_payer_tahawy_rule_version:string|null;commission_total_tahawy:string|null;buyer_commission_tahawy:string|null;seller_commission_tahawy:string|null;budget_surplus_remainder_tahawy:string|null;commission_payer_tahawy_snapshot_json:string|null;commission_payer_tahawy_snapshot_sha256:string|null;referral_code:string|null;customer_user_id:string|null;stockout_route_id:string|null;stockout_journey_id:string|null;journey_id:string|null;journey_session_key:string|null;has_created_event:number}>();
    } catch {
      priorLookupFailed = true;
      return null;
    }
  })();
  if (priorLookupFailed) return {ok:false as const,message:"تعذر التحقق من مفتاح الطلب السابق؛ لم يتم إنشاء طلب أو حجز مخزون. أعد المحاولة بالمفتاح نفسه بعد استعادة الاتصال."};
  if (prior) {
    const sameRequest = matchesOrderPlacementRequest(prior, {
      productId: data.productId,
      customerName: data.customerName,
      phone: data.phone,
      customerEmail,
      address: data.address,
      quantity: data.quantity,
      referralCode: data.referralCode || null,
      customerUserId,
      stockoutRouteId: data.stockoutRouteId ?? null,
      stockoutJourneyId: data.journeyId ?? null,
    });
    if (!sameRequest || (data.journeyId !== undefined && prior.journey_id !== data.journeyId)
      || (prior.journey_session_key?.startsWith("stockout-journey-start:") && prior.journey_id !== data.journeyId)) {
      return { ok: false as const, message: "مفتاح المحاولة مرتبط بطلب أو رحلة ببيانات مختلفة؛ لم يتم إنشاء طلب جديد. راجع حالة الطلب السابق قبل بدء محاولة جديدة." };
    }
    if (!prior.merchant_id || prior.has_created_event !== 1) return { ok: false as const, message: "تعذر تأكيد سجل الطلب السابق؛ لا تعِد الإرسال بهذا المفتاح قبل مراجعة حالة الطلب." };
    if (prior.commission_snapshot_required === 1 && (prior.commission_basis_minor === null || !hasValidBuyerPaidCommissionOrderSnapshot({
      unitPriceMinor: prior.unit_price_minor,
      quantity: prior.quantity,
      currency: prior.currency,
      totalMinor: prior.total_minor,
      commissionBasisMinor: prior.commission_basis_minor,
      commissionSnapshotRequired: prior.commission_snapshot_required,
      commissionPolicyVersion: prior.commission_policy_version,
      commissionTransactionKind: prior.commission_transaction_kind,
      commissionRateRuleVersion: prior.commission_rate_rule_version,
      commissionRateBasisPoints: prior.commission_rate_basis_points,
      commissionPayerRuleVersion: prior.commission_payer_rule_version,
      commissionPayerTahawyRuleVersion: prior.commission_payer_tahawy_rule_version,
      commissionPayer: prior.commission_payer,
      commissionSplitRuleVersion: prior.commission_split_rule_version,
      commissionTotalMinor: prior.commission_total_minor,
      buyerCommissionMinor: prior.buyer_commission_minor,
      sellerCommissionMinor: prior.seller_commission_minor,
      buyerPayableTotalMinor: prior.buyer_payable_total_minor,
      sellerNetMinor: prior.seller_net_minor,
    }) || !(await hasValidCommissionPayerTahawyOrderSnapshot(prior)))) return { ok: false as const, message: "تعذر إثبات لقطتي العمولة وTAHAWY الأصليتين للطلب السابق؛ أوقفنا إعادة التأكيد دون إعادة الحساب أو إنشاء طلب جديد." };
    if (prior.commission_snapshot_required === 0 && !hasNoCommissionOrderSnapshot(prior)) {
      return { ok: false as const, message: "لقطة الطلب السابق تخالف حالة الإطلاق المغلقة؛ أوقفنا إعادة التأكيد للمراجعة." };
    }
    return { ok: true as const, orderId: prior.id, totalMinor: prior.total_minor, ...orderPayerResponseFields(prior), commissionPolicyVersion: prior.commission_policy_version, currency: prior.currency, message: prior.commission_snapshot_required === 0 ? "تم تأكيد الطلب الأصلي؛ سيُعاد تنشيطه من بياناته المحفوظة عند تنفيذ التاجر له بعد فتح البوابة، دون إنشاء طلب جديد أو حجز المخزون مرة أخرى." : "تم تأكيد الطلب المسجل سابقًا؛ لم يُخصم المخزون مرة أخرى." };
  }
  // Idempotent replays above preserve their original snapshot and are resolved
  // before this stale-page check. New orders must match the protected server gate.
  let commissionLaunchEnabled: boolean;
  try {
    commissionLaunchEnabled = isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED);
  } catch {
    return {ok:false as const,message:"تعذر التحقق من حالة بوابة العمولة المحمية؛ لم يتم إنشاء طلب جديد أو حجز المخزون."};
  }
  if (data.commissionLaunchEnabled !== commissionLaunchEnabled) {
    return { ok: false as const, message: "تغيرت حالة بوابة العمولة منذ فتح الصفحة؛ حدّث الصفحة قبل تسجيل طلب جديد." };
  }
  const commissionSnapshotRequired = commissionLaunchEnabled ? 1 : 0;
  // Existing idempotent retries can be reconciled without an IP-based rate-limit key.
  // New order attempts still fail closed when the request IP cannot be established.
  let rateCount:number;
  try {
    const ip = requestIp();
    if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
    const rateKey = await digestKey("order:" + ip);
    rateCount = await incrementRateLimit(db, rateKey);
  } catch {
    return {ok:false as const,message:"تعذر التحقق من حد الطلبات بأمان؛ لم يتم حجز المخزون أو إنشاء الطلب."};
  }
  if (rateCount > 20) return { ok: false as const, message: "تم تجاوز عدد الطلبات المسموح بها مؤقتًا. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  let productLookupFailed = false;
  const product = await (async () => {
    try {
      return await db.prepare("SELECT p.id,p.owner_id,p.title,p.price_minor,p.currency,p.stock,p.status,p.canonical_product_id,p.deleted_at,p.currency_minor_unit_precision,p.currency_definition_version_id,CASE WHEN c.registry_status='active' AND c.definition_version_id=p.currency_definition_version_id AND d.approval_status='approved' THEN 'approved' ELSE COALESCE(c.registry_status,'missing') END AS currency_definition_status FROM products p LEFT JOIN currency_definition_versions d ON d.id=p.currency_definition_version_id AND d.currency_code=p.currency LEFT JOIN currency_definition_registry_current c ON c.currency_code=p.currency WHERE p.id=?").bind(data.productId).first<Pick<Product,"id"|"owner_id"|"title"|"price_minor"|"currency"|"stock"|"status"|"canonical_product_id"> & { deleted_at: string | null; currency_minor_unit_precision:number|null; currency_definition_version_id:string|null; currency_definition_status:string|null }>();
    } catch {
      productLookupFailed = true;
      return null;
    }
  })();
  if (productLookupFailed) return {ok:false as const,message:"تعذر قراءة بيانات المنتج والعملة؛ لم يتم حجز المخزون أو إنشاء الطلب."};
  // Seed/demo products have no merchant owner; never create an orphan order for them.
  if (!product || product.status !== "active" || product.deleted_at !== null || !product.owner_id) {
    return { ok: false as const, message: "المنتج غير متاح للطلب حاليًا؛ يجب أن يكون تابعًا لتاجر مسجل." };
  }
  if (product.currency_definition_status !== "approved" || !Number.isInteger(product.currency_minor_unit_precision) || !product.currency_definition_version_id) {
    return { ok: false as const, message: "تعذر إثبات تعريف دقة عملة المنتج المعتمد؛ لم يتم حجز المخزون أو إنشاء الطلب." };
  }
  let routeIntent: { id: string; original_product_id: string; original_merchant_id: string; receiving_product_id: string; receiving_merchant_id: string; canonical_product_id: string; manufacturing_year: string; route_status: string } | null = null;
  if (data.stockoutRouteId && !data.journeyId) {
    return { ok: false as const, message: "يجب إنشاء رحلة موثقة والتحقق من جميع مراحل المسار قبل ربطه بالطلب." };
  }
  if (data.journeyId && !data.stockoutRouteId) {
    return { ok: false as const, message: "يجب تحديد المسار الأول للرحلة." };
  }
  if (data.stockoutRouteId) {
    try {
      let routeLookupId = data.stockoutRouteId;
    if (data.journeyId) {
      const journeyStart = await db.prepare(
        "SELECT starting_route_id,status,order_id FROM stockout_route_chain_sessions WHERE id=? LIMIT 1",
      ).bind(data.journeyId).first<{starting_route_id:string;status:string;order_id:string|null}>();
      const terminal = await db.prepare(
        "SELECT route_id FROM stockout_route_chain_hops WHERE journey_id=? ORDER BY hop_index DESC LIMIT 1",
      ).bind(data.journeyId).first<{route_id:string}>();
      if (!journeyStart || journeyStart.starting_route_id !== data.stockoutRouteId
        || journeyStart.status !== "resolved" || journeyStart.order_id !== null || !terminal) {
        return { ok: false as const, message: "جلسة الرحلة لا تطابق المسار الأول أو لم تعد مفتوحة؛ لم يتم حجز المخزون." };
      }
      routeLookupId = terminal.route_id;
    }
    routeIntent = await db.prepare("SELECT id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status FROM stockout_referral_routes WHERE id=?").bind(routeLookupId).first<{id:string;original_product_id:string;original_merchant_id:string;receiving_product_id:string;receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;route_status:string}>();
    if (!routeIntent || !["restock_notified","listing_hidden"].includes(routeIntent.route_status)
      || routeIntent.receiving_product_id !== product.id
      || routeIntent.receiving_merchant_id !== product.owner_id
      || !product.canonical_product_id
      || routeIntent.canonical_product_id !== product.canonical_product_id) {
      return { ok: false as const, message: "مسار الإحالة غير صالح لهذا المنتج أو لم يكتمل إشعار أطرافه؛ لم يتم حجز المخزون." };
    }
    const verifiedIdentity = await db.prepare("SELECT verification_status FROM canonical_product_identities WHERE id=?").bind(routeIntent.canonical_product_id).first<{verification_status:string}>();
      if (verifiedIdentity?.verification_status !== "verified") {
        return { ok: false as const, message: "هوية المنتج المرتبط بالمسار تحتاج إلى تحقق؛ لم يتم حجز المخزون." };
      }
    } catch {
      return {ok:false as const,message:"تعذر التحقق من مسار الإحالة والرحلة؛ لم يتم حجز المخزون أو إنشاء الطلب."};
    }
  }
  if (!Number.isSafeInteger(product.price_minor) || product.price_minor < 1) {
    return { ok: false as const, message: "تعذر التحقق من سعر المنتج بشكل آمن. تواصل مع التاجر." };
  }
  if (!Number.isSafeInteger(product.stock) || product.stock < data.quantity) {
    return { ok: false as const, message: "الكمية المطلوبة أكبر من المخزون المتاح." };
  }
  let orderPrice: ReturnType<typeof calculateMerchantListedOrderPrice>;
  try {
    orderPrice = calculateMerchantListedOrderPrice(product.price_minor, data.quantity);
  } catch {
    return { ok: false as const, message: "قيمة الطلب خارج النطاق المالي الآمن. تواصل مع التاجر." };
  }
  // Persist the merchant's listed gross unchanged. The shared buyer/seller commission
  // is a separate immutable snapshot and is never folded into these values.
  const merchantGrossUnitMinor = orderPrice.merchantUnitGrossMinor;
  const merchantGrossTotalMinor = orderPrice.merchantGrossTotalMinor;
  // Merchant gross remains in the immutable unit-price and total fields.
  // A zero basis is the schema-compatible no-commission-snapshot sentinel while the launch gate is OFF.
  // The merchant gross remains independently immutable in total_minor; activation changes zero to that gross.
  const commissionBasis = commissionLaunchEnabled ? merchantGrossTotalMinor : 0;
  let buyerCommissionPrice: ReturnType<typeof snapshotCommissionOrderPayers>["orderLine"] | null = null;
  let payerTahawyOrderSnapshot: ReturnType<typeof snapshotCommissionOrderPayers>["tahawyPayer"] | null = null;
  let payerTahawySnapshotJson: string | null = null;
  let payerTahawySnapshotSha256: string | null = null;
  if (commissionLaunchEnabled) {
    try {
      const orderPayers = snapshotCommissionOrderPayers({
        lineId: data.idempotencyKey,
        merchantId: product.owner_id,
        listedUnitMinor: merchantGrossUnitMinor,
        merchantDiscountUnitMinor: 0,
        quantity: data.quantity,
        currency: {
          currency: product.currency,
          minorUnitPrecision: product.currency_minor_unit_precision!,
          definitionVersionId: product.currency_definition_version_id!,
        },
      });
      buyerCommissionPrice = orderPayers.orderLine;
      payerTahawyOrderSnapshot = orderPayers.tahawyPayer;
    } catch {
      return { ok: false as const, message: "تعذر إنشاء لقطة العمولة الدقيقة؛ لم يتم حجز المخزون أو إنشاء الطلب." };
    }
    if (payerTahawyOrderSnapshot.grossMinor !== merchantGrossTotalMinor
      || buyerCommissionPrice.grossSaleMinor !== merchantGrossTotalMinor) {
      return { ok: false as const, message: "لقطة العمولة لا تطابق إجمالي سعر التاجر؛ أوقفنا إنشاء الطلب." };
    }
    payerTahawySnapshotJson = JSON.stringify(payerTahawyOrderSnapshot);
    try {
      payerTahawySnapshotSha256 = await digestHex(payerTahawySnapshotJson);
    } catch {
      return {ok:false as const,message:"تعذر إنشاء بصمة لقطة TAHAWY؛ لم يتم حجز المخزون أو إنشاء الطلب."};
    }
  }
  if (!Number.isSafeInteger(merchantGrossTotalMinor) || merchantGrossTotalMinor < 1
    || (commissionLaunchEnabled && (!Number.isSafeInteger(commissionBasis) || commissionBasis !== merchantGrossTotalMinor))) {
    return { ok: false as const, message: "قيمة الطلب خارج النطاق المالي الآمن. تواصل مع التاجر." };
  }
  if (data.journeyId && !routeIntent) {
    return { ok: false as const, message: "لا يمكن ربط رحلة إحالة بطلب لا يحمل مسار إحالة نهائيًا." };
  }
  type ExistingJourneyRow = { id:string; starting_route_id:string; status:string; order_id:string|null; resolution_policy_version:string };
  let existingJourney: ExistingJourneyRow | null = null;
  let journeyHopRows: Array<{
    id:string; hop_index:number; route_id:string; predecessor_hop_id:string|null;
    original_product_id:string; original_merchant_id:string; receiving_product_id:string;
    receiving_merchant_id:string; canonical_product_id:string; manufacturing_year:string;
    route_status_snapshot:string; current_route_status:string;
  }> = [];
  if (data.journeyId && routeIntent) {
    try {
      existingJourney = await db.prepare(
      "SELECT id,starting_route_id,status,order_id,resolution_policy_version FROM stockout_route_chain_sessions WHERE id=? LIMIT 1",
    ).bind(data.journeyId).first<ExistingJourneyRow>();
    const hopResult = await db.prepare(
      "SELECT h.id,h.hop_index,h.route_id,h.predecessor_hop_id,h.original_product_id,h.original_merchant_id,h.receiving_product_id,h.receiving_merchant_id,h.canonical_product_id,h.manufacturing_year,h.route_status_snapshot,r.route_status AS current_route_status FROM stockout_route_chain_hops h JOIN stockout_referral_routes r ON r.id=h.route_id WHERE h.journey_id=? ORDER BY h.hop_index",
    ).bind(data.journeyId).all<typeof journeyHopRows[number]>();
      journeyHopRows = hopResult.results ?? [];
    } catch {
      return {ok:false as const,message:"تعذر قراءة أدلة رحلة الإحالة؛ لم يتم حجز المخزون أو إنشاء الطلب."};
    }
    const lastHop = journeyHopRows[journeyHopRows.length - 1];
    const validPath = !!existingJourney && existingJourney.status === "resolved"
      && existingJourney.order_id === null && journeyHopRows.length >= 1 && journeyHopRows.length <= 4
      && journeyHopRows[0]?.route_id === existingJourney.starting_route_id
      && lastHop?.route_id === routeIntent.id
      && lastHop.receiving_product_id === product.id
      && lastHop.receiving_merchant_id === product.owner_id
      && lastHop.canonical_product_id === routeIntent.canonical_product_id
      && journeyHopRows.every((hop,index) =>
        hop.hop_index === index + 1
        && hop.route_status_snapshot === hop.current_route_status
        && ["restock_notified","listing_hidden"].includes(hop.current_route_status)
        && (index === 0
          ? hop.predecessor_hop_id === null
          : hop.predecessor_hop_id === journeyHopRows[index - 1].id
            && journeyHopRows[index - 1].receiving_product_id === hop.original_product_id
            && journeyHopRows[index - 1].receiving_merchant_id === hop.original_merchant_id
            && journeyHopRows[index - 1].canonical_product_id === hop.canonical_product_id
            && journeyHopRows[index - 1].manufacturing_year === hop.manufacturing_year));
    if (!validPath) {
      return { ok: false as const, message: "جلسة الرحلة غير مفتوحة أو أن سلسلة المراحل لا تطابق المسار النهائي والمنتج المطلوب؛ لم يتم حجز المخزون." };
    }
  }
  let orderId:string,creationEventId:string;
  let journeySessionId:string|null,journeyHopId:string|null;
  let journeySnapshotJson:string|null,journeySnapshotHash:string|null;
  let journeyResolvedEventId:string|null,routeOrderIntentId:string|null;
  let journeyOrderPendingEventId:string|null,orderCreationGuardEventId:string;
  const journeyPolicyVersion = existingJourney?.resolution_policy_version ?? "stockout-route-resolution-v1";
  try {
    // Generate every pre-batch identity and hash before any stock mutation is prepared.
    // A crypto failure must return a controlled rejection, never an unhandled RPC error.
    orderId=uuid();
    creationEventId=uuid();
    journeySessionId=routeIntent ? (data.journeyId ?? uuid()) : null;
    journeyHopId=routeIntent
      ? (data.journeyId ? journeyHopRows[journeyHopRows.length - 1]?.id ?? null : uuid())
      : null;
    journeyResolvedEventId=routeIntent && !data.journeyId ? uuid() : null;
    routeOrderIntentId=routeIntent ? uuid() : null;
    journeyOrderPendingEventId=routeIntent ? uuid() : null;
    orderCreationGuardEventId=uuid();
    journeySnapshotJson = routeIntent && journeySessionId && journeyHopId
      ? buildStockoutRouteJourneySnapshot(journeyPolicyVersion, data.journeyId
          ? journeyHopRows.map(hop => ({
              hopIndex: hop.hop_index, routeId: hop.route_id,
              originalProductId: hop.original_product_id, originalMerchantId: hop.original_merchant_id,
              receivingProductId: hop.receiving_product_id, receivingMerchantId: hop.receiving_merchant_id,
              canonicalProductId: hop.canonical_product_id, manufacturingYear: hop.manufacturing_year,
              routeStatus: hop.route_status_snapshot as "restock_notified" | "listing_hidden",
            }))
          : [{
              hopIndex: 1, routeId: routeIntent.id,
              originalProductId: routeIntent.original_product_id, originalMerchantId: routeIntent.original_merchant_id,
              receivingProductId: routeIntent.receiving_product_id, receivingMerchantId: routeIntent.receiving_merchant_id,
              canonicalProductId: routeIntent.canonical_product_id, manufacturingYear: routeIntent.manufacturing_year,
              routeStatus: routeIntent.route_status as "restock_notified" | "listing_hidden",
            }])
      : null;
    journeySnapshotHash=journeySnapshotJson ? await digestHex(journeySnapshotJson) : null;
  } catch {
    return {ok:false as const,message:"تعذر إنشاء معرفات آمنة للطلب أو بصمة رحلة الإحالة؛ لم يتم حجز المخزون."};
  }
  const journeyIdempotencyKey = routeIntent
    ? (data.journeyId ? "stockout-journey-bind:" + data.idempotencyKey : "stockout-journey:" + data.idempotencyKey)
    : null;
  try {
    const statements = [
      db.prepare("UPDATE products SET stock=stock-? WHERE id=? AND status='active' AND deleted_at IS NULL AND stock>=? AND owner_id=? AND price_minor=? AND currency=? AND canonical_product_id IS ?").bind(data.quantity,product.id,data.quantity,product.owner_id,product.price_minor,product.currency,product.canonical_product_id ?? null),
      db.prepare("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,customer_email,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,currency_minor_unit_precision,currency_definition_version_id,status,referral_code,commission_status,canonical_product_id,idempotency_key,customer_user_id,commission_snapshot_required,commission_policy_version,commission_transaction_kind,commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,commission_payer,commission_split_rule_version,commission_total_minor,buyer_commission_minor,seller_commission_minor,buyer_payable_total_minor,seller_net_minor,referral_tree_rule_version,referral_distribution_policy_version,commission_destination_policy_version,commission_payer_tahawy_rule_version,commission_total_tahawy,buyer_commission_tahawy,seller_commission_tahawy,budget_surplus_remainder_tahawy,commission_payer_tahawy_snapshot_json,commission_payer_tahawy_snapshot_sha256) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE changes()=1").bind(orderId,product.id,product.owner_id,data.customerName,data.phone,customerEmail,data.address,data.quantity,merchantGrossUnitMinor,merchantGrossTotalMinor,commissionBasis,product.currency,product.currency_minor_unit_precision,product.currency_definition_version_id,data.referralCode || null,(commissionLaunchEnabled && data.referralCode) ? "pending" : "not_applicable",product.canonical_product_id ?? null,data.idempotencyKey,customerUserId,commissionSnapshotRequired,buyerCommissionPrice?.commissionPolicyVersion ?? null,buyerCommissionPrice?.commissionTransactionKind ?? null,buyerCommissionPrice?.commissionRateRuleVersion ?? null,buyerCommissionPrice?.commissionRateBasisPoints ?? null,buyerCommissionPrice?.payerRuleVersion ?? null,(buyerCommissionPrice ? "shared" : null),buyerCommissionPrice?.commissionSplitRuleVersion ?? null,buyerCommissionPrice?.commissionMinor ?? null,buyerCommissionPrice?.buyerCommissionMinor ?? null,buyerCommissionPrice?.sellerCommissionMinor ?? null,buyerCommissionPrice?.buyerPayableTotalMinor ?? null,buyerCommissionPrice?.sellerNetMinor ?? null,REGISTRATION_TREE_RULE_V1,(commissionLaunchEnabled ? REFERRAL_DISTRIBUTION_POLICY_V2 : REFERRAL_DISTRIBUTION_POLICY_V1),(commissionLaunchEnabled ? COMMISSION_DESTINATION_POLICY_V2 : null),payerTahawyOrderSnapshot?.payerRuleVersion ?? null,payerTahawyOrderSnapshot?.commissionTahawy ?? null,payerTahawyOrderSnapshot?.buyerCommissionTahawy ?? null,payerTahawyOrderSnapshot?.sellerCommissionTahawy ?? null,payerTahawyOrderSnapshot?.budgetSurplusRemainderTahawy ?? null,payerTahawySnapshotJson,payerTahawySnapshotSha256),
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,?,'created','تم تسجيل الطلب من واجهة SWENETR' WHERE EXISTS (SELECT 1 FROM orders WHERE id=?)").bind(creationEventId,orderId,orderId),
    ];
    if (routeIntent && journeySessionId && journeyHopId && journeySnapshotHash && journeyIdempotencyKey && journeySnapshotJson) {
      if (!data.journeyId) {
        statements.push(
          db.prepare("INSERT INTO stockout_route_chain_sessions (id,starting_route_id,idempotency_key,resolution_policy_version) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='pending') AND EXISTS (SELECT 1 FROM stockout_referral_routes WHERE id=? AND route_status IN ('restock_notified','listing_hidden'))")
            .bind(journeySessionId,routeIntent.id,journeyIdempotencyKey,journeyPolicyVersion,orderId,routeIntent.id),
          db.prepare("INSERT INTO stockout_route_chain_hops (id,journey_id,hop_index,route_id,predecessor_hop_id,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,route_status_snapshot) SELECT ?,?,1,r.id,NULL,r.original_product_id,r.original_merchant_id,r.receiving_product_id,r.receiving_merchant_id,r.canonical_product_id,r.manufacturing_year,r.route_status FROM stockout_referral_routes r JOIN stockout_route_chain_sessions s ON s.id=? AND s.status='resolved' WHERE r.id=? AND r.route_status IN ('restock_notified','listing_hidden') AND r.route_status=?")
            .bind(journeyHopId,journeySessionId,journeySessionId,routeIntent.id,routeIntent.route_status),
          db.prepare("INSERT INTO stockout_route_chain_events (id,journey_id,to_status,idempotency_key,note) SELECT ?,?,'resolved',?,'Server resolved the initial stockout route edge' WHERE EXISTS (SELECT 1 FROM stockout_route_chain_hops WHERE id=? AND journey_id=?)")
            .bind(journeyResolvedEventId!,journeySessionId,journeyIdempotencyKey + ":resolved",journeyHopId,journeySessionId),
        );
      }
      statements.push(
        db.prepare("INSERT INTO stockout_route_order_intents (id,route_id,order_id,idempotency_key,original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,canonical_product_id,manufacturing_year,journey_id,terminal_hop_id,path_snapshot_sha256) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status='pending' AND product_id=? AND merchant_id=? AND canonical_product_id=?)")
          .bind(routeOrderIntentId!,routeIntent.id,orderId,data.idempotencyKey,routeIntent.original_product_id,routeIntent.original_merchant_id,routeIntent.receiving_product_id,routeIntent.receiving_merchant_id,routeIntent.canonical_product_id,routeIntent.manufacturing_year,journeySessionId,journeyHopId,journeySnapshotHash,orderId,product.id,product.owner_id,product.canonical_product_id),
        db.prepare("UPDATE stockout_route_chain_sessions SET status='order_pending',order_id=?,terminal_hop_id=?,path_snapshot_json=?,path_snapshot_sha256=? WHERE id=? AND status='resolved' AND order_id IS NULL AND EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=? AND i.journey_id=? AND i.terminal_hop_id=? AND i.path_snapshot_sha256=?)")
          .bind(orderId,journeyHopId,journeySnapshotJson,journeySnapshotHash,journeySessionId,orderId,journeySessionId,journeyHopId,journeySnapshotHash),
        db.prepare("INSERT INTO stockout_route_chain_events (id,journey_id,order_id,from_status,to_status,idempotency_key,note) SELECT ?,?,?,'resolved','order_pending',?,'Journey bound to the pending order and immutable full path snapshot' WHERE EXISTS (SELECT 1 FROM stockout_route_chain_sessions WHERE id=? AND status='order_pending' AND order_id=?)")
          .bind(journeyOrderPendingEventId!,journeySessionId,orderId,journeyIdempotencyKey + ":order_pending",journeySessionId,orderId),
      );
    } else if (routeIntent) {
      throw new Error("journey snapshot preparation failed");
    }
    // Conditional statements may affect zero rows without aborting D1 batch.
    // The NOT NULL sentinel verifies the order, route intent, session, hop and audit facts.
    statements.push(
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note) SELECT ?,NULL,'order_creation_guard','' WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=? AND o.commission_snapshot_required=? AND (?=0 OR (o.buyer_payable_total_minor IS NOT NULL AND o.commission_payer_tahawy_snapshot_sha256 IS NOT NULL)) AND (? IS NULL OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_referral_routes r ON r.id=i.route_id JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_hops h ON h.id=i.terminal_hop_id WHERE i.order_id=o.id AND i.route_id=? AND r.route_status IN ('restock_notified','listing_hidden') AND r.receiving_product_id=o.product_id AND r.receiving_merchant_id=o.merchant_id AND r.canonical_product_id IS o.canonical_product_id AND s.status='order_pending' AND s.order_id=o.id AND s.path_snapshot_sha256=i.path_snapshot_sha256 AND h.journey_id=s.id AND EXISTS (SELECT 1 FROM stockout_route_chain_events je WHERE je.journey_id=s.id AND je.to_status='resolved') AND EXISTS (SELECT 1 FROM stockout_route_chain_events je WHERE je.journey_id=s.id AND je.to_status='order_pending'))))")
        .bind(orderCreationGuardEventId,creationEventId,orderId,product.owner_id,commissionSnapshotRequired,commissionSnapshotRequired,routeIntent?.id ?? null,routeIntent?.id ?? null),
    );
    const results = await db.batch(statements);
    const expectedChanges = statements.map((_,index) => index === statements.length - 1 ? 0 : 1);
    if (!Array.isArray(results) || results.length !== statements.length
      || !results.every((result) => result.success === true)
      || expectedChanges.some((expected,index) => Number(results[index]?.meta?.changes ?? 0) !== expected)) {
      throw new Error("order placement D1 batch result envelope mismatch");
    }
  } catch {
    // Reconcile by this request’s unique order ID below instead of assuming the batch outcome.
  }
  // Do not infer success from an order row alone after a batch error. Confirm this
  // request's exact creation event and merchant-owned order before reporting success.
  let created: { id: string; total_minor:number; commission_snapshot_required:number; commission_basis_minor:number|null; referral_tree_rule_version:string|null; referral_distribution_policy_version:string|null; commission_destination_policy_version:string|null; commission_policy_version:string|null; commission_transaction_kind:string|null; commission_rate_rule_version:string|null; commission_rate_basis_points:number|null; commission_payer_rule_version:string|null; commission_payer:string|null; commission_split_rule_version:string|null; commission_total_minor:number|null; buyer_commission_minor:number|null; seller_commission_minor:number|null; buyer_payable_total_minor:number|null; seller_net_minor:number|null; idempotency_key:string; merchant_id:string; unit_price_minor:number; quantity:number; currency:string; currency_minor_unit_precision:number; currency_definition_version_id:string|null; commission_payer_tahawy_rule_version:string|null; commission_total_tahawy:string|null; buyer_commission_tahawy:string|null; seller_commission_tahawy:string|null; budget_surplus_remainder_tahawy:string|null; commission_payer_tahawy_snapshot_json:string|null; commission_payer_tahawy_snapshot_sha256:string|null } | null;
  try {
    created = await db.prepare("SELECT o.id,o.total_minor,o.commission_snapshot_required,o.commission_basis_minor,o.commission_policy_version,o.commission_transaction_kind,o.commission_rate_rule_version,o.commission_rate_basis_points,o.commission_payer_rule_version,o.commission_payer,o.commission_split_rule_version,o.commission_total_minor,o.buyer_commission_minor,o.seller_commission_minor,o.buyer_payable_total_minor,o.seller_net_minor,o.referral_tree_rule_version,o.referral_distribution_policy_version,o.commission_destination_policy_version,o.idempotency_key,o.merchant_id,o.unit_price_minor,o.quantity,o.currency,o.currency_minor_unit_precision,o.currency_definition_version_id,o.commission_payer_tahawy_rule_version,o.commission_total_tahawy,o.buyer_commission_tahawy,o.seller_commission_tahawy,o.budget_surplus_remainder_tahawy,o.commission_payer_tahawy_snapshot_json,o.commission_payer_tahawy_snapshot_sha256 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='created' WHERE o.id=? AND o.merchant_id=?").bind(creationEventId,orderId,product.owner_id).first<{id:string;total_minor:number;commission_snapshot_required:number;commission_basis_minor:number|null;commission_policy_version:string|null;commission_transaction_kind:string|null;commission_rate_rule_version:string|null;commission_rate_basis_points:number|null;commission_payer_rule_version:string|null;commission_payer:string|null;commission_split_rule_version:string|null;commission_total_minor:number|null;buyer_commission_minor:number|null;seller_commission_minor:number|null;buyer_payable_total_minor:number|null;seller_net_minor:number|null;referral_tree_rule_version:string|null;referral_distribution_policy_version:string|null;commission_destination_policy_version:string|null;idempotency_key:string;merchant_id:string;unit_price_minor:number;quantity:number;currency:string;currency_minor_unit_precision:number;currency_definition_version_id:string|null;commission_payer_tahawy_rule_version:string|null;commission_total_tahawy:string|null;buyer_commission_tahawy:string|null;seller_commission_tahawy:string|null;budget_surplus_remainder_tahawy:string|null;commission_payer_tahawy_snapshot_json:string|null;commission_payer_tahawy_snapshot_sha256:string|null}>();
  } catch {
    // If reconciliation itself is unavailable, the commit outcome is unknown.
    // Do not encourage an immediate retry that could create a duplicate order.
    return { ok: false as const, message: "تعذر التحقق من نتيجة تسجيل الطلب مؤقتًا؛ لا تعِد إرسال الطلب قبل مراجعة حالة الطلب." };
  }
  if (created) {
    if (commissionLaunchEnabled) {
      if (created.commission_snapshot_required !== 1
        || created.commission_basis_minor === null
        || !hasValidBuyerPaidCommissionOrderSnapshot({
          unitPriceMinor: created.unit_price_minor,
          quantity: created.quantity,
          currency: created.currency,
          totalMinor: created.total_minor,
          commissionBasisMinor: created.commission_basis_minor,
          commissionSnapshotRequired: created.commission_snapshot_required,
          commissionPolicyVersion: created.commission_policy_version,
          commissionTransactionKind: created.commission_transaction_kind,
          commissionRateRuleVersion: created.commission_rate_rule_version,
          commissionRateBasisPoints: created.commission_rate_basis_points,
          commissionPayerRuleVersion: created.commission_payer_rule_version,
      commissionPayerTahawyRuleVersion: created.commission_payer_tahawy_rule_version,
          commissionPayer: created.commission_payer,
          commissionSplitRuleVersion: created.commission_split_rule_version,
          commissionTotalMinor: created.commission_total_minor,
          buyerCommissionMinor: created.buyer_commission_minor,
          sellerCommissionMinor: created.seller_commission_minor,
          buyerPayableTotalMinor: created.buyer_payable_total_minor,
          sellerNetMinor: created.seller_net_minor,
        })
        || !(await hasValidCommissionPayerTahawyOrderSnapshot(created))) {
        return { ok: false as const, message: "تم العثور على سجل الطلب لكن تعذر إثبات لقطتي العمولة وTAHAWY الدقيقتين؛ أوقفنا تأكيد النجاح للمراجعة." };
      }
    } else if (!hasNoCommissionOrderSnapshot(created)) {
      return { ok: false as const, message: "تم العثور على الطلب لكن سجل العمولة ليس خاليًا كما تقتضي بوابة الإطلاق المغلقة؛ أوقفنا تأكيد النجاح للمراجعة." };
    }
    return { ok: true as const, orderId, totalMinor: merchantGrossTotalMinor, ...orderPayerResponseFields(created), commissionPolicyVersion: created.commission_policy_version, currency: product.currency, message: commissionLaunchEnabled ? "تم تسجيل الطلب وحفظ لقطة العمولة الدقيقة؛ لم يتم تحصيل أي مبلغ إلكتروني." : "تم تسجيل الطلب الأصلي دون معاينة أو لقطة عمولة. سيظل محفوظًا، وبعد فتح البوابة سيُعاد تنشيطه من بياناته نفسها عند تنفيذ التاجر له، دون إنشاء طلب بديل." };
  }
  // A concurrent retry may have won the unique-key race while this batch rolled
  // back. Reconcile by the stable client key and verify the full request payload.
  let concurrent: { id: string; product_id: string; merchant_id: string | null; customer_name: string; customer_phone: string; customer_email: string | null; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: number; commission_basis_minor: number | null; commission_snapshot_required: number; commission_policy_version: string | null; commission_transaction_kind: string | null; commission_rate_rule_version: string | null; commission_rate_basis_points: number | null; commission_payer_rule_version: string | null; commission_payer: string | null; commission_split_rule_version: string | null; commission_total_minor: number | null; buyer_commission_minor: number | null; seller_commission_minor: number | null; buyer_payable_total_minor: number | null; seller_net_minor: number | null; referral_tree_rule_version:string|null; referral_distribution_policy_version:string|null; commission_destination_policy_version:string|null; currency: string; currency_minor_unit_precision:number; currency_definition_version_id:string|null; idempotency_key:string; commission_payer_tahawy_rule_version:string|null; commission_total_tahawy:string|null; buyer_commission_tahawy:string|null; seller_commission_tahawy:string|null; budget_surplus_remainder_tahawy:string|null; commission_payer_tahawy_snapshot_json:string|null; commission_payer_tahawy_snapshot_sha256:string|null; referral_code: string | null; customer_user_id: string | null; stockout_route_id: string | null; stockout_journey_id: string | null; has_created_event: number } | null;
  try {
    concurrent = await db.prepare("SELECT o.id,o.product_id,o.merchant_id,o.customer_name,o.customer_phone,o.customer_email,o.delivery_address,o.quantity,o.unit_price_minor,o.total_minor,o.commission_basis_minor,o.commission_snapshot_required,o.commission_policy_version,o.commission_transaction_kind,o.commission_rate_rule_version,o.commission_rate_basis_points,o.commission_payer_rule_version,o.commission_payer,o.commission_split_rule_version,o.commission_total_minor,o.buyer_commission_minor,o.seller_commission_minor,o.buyer_payable_total_minor,o.seller_net_minor,o.referral_tree_rule_version,o.referral_distribution_policy_version,o.commission_destination_policy_version,o.currency,o.currency_minor_unit_precision,o.currency_definition_version_id,o.idempotency_key,o.commission_payer_tahawy_rule_version,o.commission_total_tahawy,o.buyer_commission_tahawy,o.seller_commission_tahawy,o.budget_surplus_remainder_tahawy,o.commission_payer_tahawy_snapshot_json,o.commission_payer_tahawy_snapshot_sha256,o.referral_code,o.customer_user_id,(SELECT i.route_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_route_id,(SELECT i.journey_id FROM stockout_route_order_intents i WHERE i.order_id=o.id) AS stockout_journey_id,EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created') AS has_created_event FROM orders o WHERE o.idempotency_key=?").bind(data.idempotencyKey).first<{id:string;product_id:string;merchant_id:string|null;customer_name:string;customer_phone:string;customer_email:string|null;delivery_address:string;quantity:number;unit_price_minor:number;total_minor:number;commission_basis_minor:number|null;commission_snapshot_required:number;commission_policy_version:string|null;commission_transaction_kind:string|null;commission_rate_rule_version:string|null;commission_rate_basis_points:number|null;commission_payer_rule_version:string|null;commission_payer:string|null;commission_split_rule_version:string|null;commission_total_minor:number|null;buyer_commission_minor:number|null;seller_commission_minor:number|null;buyer_payable_total_minor:number|null;seller_net_minor:number|null;referral_tree_rule_version:string|null;referral_distribution_policy_version:string|null;commission_destination_policy_version:string|null;currency:string;currency_minor_unit_precision:number;currency_definition_version_id:string|null;idempotency_key:string;commission_payer_tahawy_rule_version:string|null;commission_total_tahawy:string|null;buyer_commission_tahawy:string|null;seller_commission_tahawy:string|null;budget_surplus_remainder_tahawy:string|null;commission_payer_tahawy_snapshot_json:string|null;commission_payer_tahawy_snapshot_sha256:string|null;referral_code:string|null;customer_user_id:string|null;stockout_route_id:string|null;stockout_journey_id:string|null;has_created_event:number}>();
  } catch {
    return { ok: false as const, message: "تعذر التحقق من نتيجة تسجيل الطلب مؤقتًا؛ لا تعِد إرسال الطلب قبل مراجعة حالة الطلب." };
  }
  if (concurrent) {
    const sameRequest = matchesOrderPlacementRequest(concurrent, {
      productId: data.productId,
      customerName: data.customerName,
      phone: data.phone,
      customerEmail,
      address: data.address,
      quantity: data.quantity,
      referralCode: data.referralCode || null,
      customerUserId,
      stockoutRouteId: data.stockoutRouteId ?? null,
      stockoutJourneyId: data.journeyId ?? null,
    });
    if (sameRequest && concurrent.merchant_id && concurrent.has_created_event === 1) {
      if (concurrent.commission_snapshot_required === 1 && (concurrent.commission_basis_minor === null || !hasValidBuyerPaidCommissionOrderSnapshot({
        unitPriceMinor: concurrent.unit_price_minor,
        quantity: concurrent.quantity,
        currency: concurrent.currency,
        totalMinor: concurrent.total_minor,
        commissionBasisMinor: concurrent.commission_basis_minor,
        commissionSnapshotRequired: concurrent.commission_snapshot_required,
        commissionPolicyVersion: concurrent.commission_policy_version,
        commissionTransactionKind: concurrent.commission_transaction_kind,
        commissionRateRuleVersion: concurrent.commission_rate_rule_version,
        commissionRateBasisPoints: concurrent.commission_rate_basis_points,
        commissionPayerRuleVersion: concurrent.commission_payer_rule_version,
      commissionPayerTahawyRuleVersion: concurrent.commission_payer_tahawy_rule_version,
        commissionPayer: concurrent.commission_payer,
        commissionSplitRuleVersion: concurrent.commission_split_rule_version,
        commissionTotalMinor: concurrent.commission_total_minor,
        buyerCommissionMinor: concurrent.buyer_commission_minor,
        sellerCommissionMinor: concurrent.seller_commission_minor,
        buyerPayableTotalMinor: concurrent.buyer_payable_total_minor,
        sellerNetMinor: concurrent.seller_net_minor,
      }) || !(await hasValidCommissionPayerTahawyOrderSnapshot(concurrent)))) {
        return { ok: false as const, message: "تعذر إثبات لقطة العمولة الأصلية للطلب المتزامن؛ أوقفنا إعادة التأكيد دون إعادة إنشاء الطلب." };
      }
      if (concurrent.commission_payer_tahawy_rule_version !== null
        && !(await hasValidCommissionPayerTahawyOrderSnapshot(concurrent))) {
        return { ok: false as const, message: "تعذر إثبات لقطة TAHAWY الدقيقة للطلب المتزامن؛ أوقفنا إعادة التأكيد دون إنشاء طلب آخر." };
      }
      if (concurrent.commission_snapshot_required === 0 && !hasNoCommissionOrderSnapshot(concurrent)) {
        return { ok: false as const, message: "لقطة الطلب المتزامن تخالف حالة الإطلاق المغلقة؛ أوقفنا إعادة التأكيد للمراجعة." };
      }
      return { ok: true as const, orderId: concurrent.id, totalMinor: concurrent.total_minor, ...orderPayerResponseFields(concurrent), commissionPolicyVersion: concurrent.commission_policy_version, currency: concurrent.currency, message: concurrent.commission_snapshot_required === 0 ? "تم تأكيد الطلب المسجل سابقًا؛ لا يمكن تنفيذه لأنه سُجّل والبوابة مغلقة. لم يُخصم المخزون مرة أخرى." : "تم تأكيد الطلب المسجل سابقًا؛ لم يُخصم المخزون مرة أخرى." };
    }
    if (!sameRequest) return { ok: false as const, message: "مفتاح المحاولة مرتبط بطلب ببيانات مختلفة؛ لم يتم إنشاء طلب جديد. راجع حالة الطلب السابق قبل بدء محاولة جديدة." };
  }
  return { ok: false as const, message: "لم يتم تأكيد تسجيل الطلب وسجل التدقيق؛ لم نعتبر الطلب ناجحًا." };
});
