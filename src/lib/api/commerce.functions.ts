import { createServerFn } from "@tanstack/react-start";

import { z } from "zod";
import { bindings } from "../bindings.server";
import { currentUser, requireDb, setSessionCookie, type PublicUser } from "../server/identity-context.server";
import { digestHex, digestKey, incrementRateLimit, passwordHash, requestIp } from "../server/request-security.server";
import { COMMISSION_RATE_RULE_VERSION, calculateCommissionMinor, calculateFixedCommissionComponents, distributeAssociationPool } from "../commerce/commission-allocation";
import { calculateCommissionTahawy, splitCommissionTahawy, TAHAWY_COMMISSION_RULE_VERSION } from "../commerce/commission-tahawy";

import { hasValidBuyerPaidCommissionOrderSnapshot } from "../commerce/buyer-paid-commission-pricing";

import { resolveOrderReferralAncestry } from "../commerce/referral-ancestry-resolver";
import { loadVerifiedReferralAncestry } from "../commerce/referral-ancestry-loader";
import { loadVerifiedReferralV3RoleAncestry, type ReferralV3RoleAncestryResult } from "../commerce/referral-v3-role-ancestry-loader";

import { type RegistrationTreeRuleVersion } from "../commerce/registration-referral-weighting";

import { REFERRAL_CHANNEL_RULE_VERSION_V1, REFERRAL_CHANNEL_RULE_VERSION_V2, REFERRAL_DISTRIBUTION_POLICY_V2, resolveReferralDistributionMinorShares, resolveReferralDistributionTahawyShares } from "../commerce/referral-channel-allocation";
import { deriveHorizontalRouteReferrers, type StockoutJourneyHopAttributionInput } from "../commerce/stockout-route-referral-attribution";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION, LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION, hasEligibleHorizontalReferralChannel, resolveEligibleHorizontalRouteReferrers, type HorizontalReferralEligibilityReason } from "../commerce/horizontal-referral-eligibility";

import { buildReferralV2VerticalEvidenceInsertPlan, loadReferralV2VerticalEvidenceSnapshot } from "../commerce/referral-v2-vertical-evidence";
import { buildReferralV3RoleAncestryBatchGuard } from "../commerce/referral-v3-ancestry-batch-guard";
import { buildStockoutRouteJourneySnapshot } from "../commerce/stockout-route-journey-snapshot";

import { buildReferralV3FulfillmentBatchPlan, isReferralV3FulfillmentEnabled, loadReferralV3FulfillmentPreflights } from "../commerce/referral-v3-fulfillment-batch-plan";
import { resolveReferralV3ReplaySourcePools } from "../commerce/referral-v3-replay-allocation";
import { cancelMerchantOrderAtomically } from "./order-cancellation.functions";
import { acceptMerchantOrderAtomically } from "./order-acceptance.functions";

type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; unit_price_minor: number; total_minor: string; currency: string; status: string; referral_code: string | null; commission_status: string; commission_snapshot_required?: number; referral_distribution_policy_version?: string; created_at: string };
type MerchantDashboardOrderRow = Omit<Order, "total_minor"> & { total_minor: number; total_minor_text: string };
const uuid = () => crypto.randomUUID();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function randomSalt() { const salt = new Uint8Array(16); crypto.getRandomValues(salt); return base64(salt); }
const authInput = z.object({ fullName: z.string().trim().min(2).max(90), email: z.string().trim().email().max(180), password: z.string().min(10).max(128), role: z.enum(["customer", "merchant"]), referralCode: z.string().trim().max(40).optional().default("") });
export const registerAccount = createServerFn({ method: "POST" }).validator(authInput).handler(async ({ data }) => {
  const ip = requestIp();
  if (!ip) return { ok: false as const, message: "تعذر التحقق من اتصالك بشكل آمن. حاول مرة أخرى بعد قليل." };
  const db = requireDb();
  const ipKey = await digestKey("register:" + ip);
  if (await incrementRateLimit(db, ipKey) > 5) return { ok: false as const, message: "تم تجاوز عدد محاولات إنشاء الحساب. انتظر 15 دقيقة ثم حاول مرة أخرى." };
  const email = data.email.toLowerCase();
  const exists = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{id:string}>();
  if (exists) return { ok: false as const, message: "البريد الإلكتروني مسجل بالفعل. سجّل الدخول بدلًا من إنشاء حساب جديد." };
  const suppliedReferralCode = data.referralCode.trim();
  let referrerUserId: string | null = null;
  if (suppliedReferralCode) {
    const referrer = await db.prepare("SELECT user_id FROM user_referral_codes WHERE upper(referral_code)=upper(?) AND status='active' LIMIT 1")
      .bind(suppliedReferralCode).first<{user_id:string}>();
    if (!referrer) return { ok: false as const, message: "كود الإحالة غير صحيح أو غير مفعّل. راجع الكود أو أنشئ الحساب دون إحالة." };
    referrerUserId = referrer.user_id;
  }
  const salt = randomSalt();
  const hash = await passwordHash(data.password, salt);
  const id = uuid();
  const token = uuid();
  // Keep account creation, its initial session, and verified registration-code ancestry atomic.
  const statements = [
    db.prepare("INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,?)").bind(id,data.fullName,email,hash,salt,data.role),
    db.prepare("INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,datetime('now','+30 days'))").bind(token,id)
  ];
  if (referrerUserId) {
    const edgeId = uuid();
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,verified_at,parent_role_at_creation,child_role_at_creation) SELECT ?,user_referral_codes.user_id,?,user_referral_codes.referral_code,'verified',json_object('method','registration_code','sessionId',?,'verifiedAt',datetime('now')),datetime('now'),parent.role,child.role FROM user_referral_codes JOIN users parent ON parent.id=user_referral_codes.user_id JOIN users child ON child.id=? WHERE user_referral_codes.user_id=? AND upper(user_referral_codes.referral_code)=upper(?) AND user_referral_codes.status='active' AND user_referral_codes.user_id<>?")
      .bind(edgeId,id,token,id,referrerUserId,suppliedReferralCode,id));
    // If the code was disabled or the edge could not be recorded during the batch,
    // force a NOT NULL failure so account, session and ancestry all roll back together.
    statements.push(db.prepare("INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence) SELECT ?,NULL,?,'invalid','verified','registration_edge_guard' WHERE NOT EXISTS (SELECT 1 FROM referral_tree_edges WHERE child_user_id=?)")
      .bind(uuid(),id,id));
  }
  await db.batch(statements);
  setSessionCookie(token, 60 * 60 * 24 * 30);
  return { ok: true as const, user: { id, full_name: data.fullName, email, role: data.role } satisfies PublicUser };
});
export { loginAccount, logoutAccount, getAccount } from "./identity.functions";
export { placeOrder } from "./order.functions";
export { listMyNotifications, markMyNotificationRead } from "./notification.functions";
export { getMyOrders, getMyOrderDetails } from "./customer-orders.functions";
export { getMyDisplayCurrencyPreference, setMyDisplayCurrencyPreference } from "./fx-display.functions";
export { listProducts, createProduct, deleteMerchantProduct, getCommissionLaunchStatus } from "./product.functions";
export { listPublicStockoutRouteOptions, createStockoutReferral, startStockoutRouteJourney, appendStockoutRouteJourneyHop, listStockoutReferralCandidates, listMyStockoutReferrals } from "./route.functions";
export { restockMerchantProduct } from "./inventory.functions";

export { listPublicMerchants } from "./product.functions";
export { reviewCanonicalProductIdentity } from "./product.functions";

export { getMerchantDashboard } from "./merchant-dashboard.functions";
export { updateOrderStatus } from "./order-fulfillment.functions";

/** Legacy compatibility endpoint: FX is display-only, not a financial reporting conversion. */
export { createOrderReportingConversion } from "./fx-display.functions";

export { submitPublicMessage } from "./public-message.functions";

export { getPublicStats } from "./public-stats.functions";

/**
 * Owner-only, read-only referral settlement evidence preview.
 * All facts are loaded from D1 by order ID; no client-supplied beneficiary IDs
 * are accepted. This endpoint never inserts rewards or changes reserve state.
 */
export {
  materializeOwnerReferralEntitlements,
  getOwnerReferralSettlementAudit,
  getOwnerReferralSettlementEvidencePreview,
} from "./referral-settlement.functions";

/**
 * Owner-only, read-only preview of a historical 1% allocation at the approved 2.5% rate.
 * This endpoint does not write a preview row, post a receivable, collect cash, or settle a balance.
 */
export { getOwnerCommissionRateRestatementPreview } from "./commission.functions";
export { createOwnerCommissionRateRestatementPreview } from "./commission.functions";

export { getOwnerCommissionRateRestatementBatchPreview } from "./commission.functions";

export { getOwnerLegacyOrderCommissionSnapshotGapPreview } from "./budget-surplus.functions";
export { getOwnerBudgetSurplusLedger } from "./budget-surplus.functions";

export { updateOwnerProjectShareException } from "./owner-policy.functions";

/**
 * Account-scoped, read-only aggregation status. This does not create a claim,
 * issue SWENETR, transfer funds, or settle a live-currency conversion.
 */
export { getMyTahawyAggregationLedgerStatus } from "./tahawy.functions";
export { recordMyTahawyAggregationChoice } from "./tahawy.functions";

export { getOwnerTahawyAggregationCompensationQueue, requestMyTahawyAggregationCompensation, approveOwnerTahawyAggregationCompensation } from "./tahawy.functions";

export { requestMyBudgetSurplusCorrection, approveOwnerBudgetSurplusCorrection } from "./budget-surplus.functions";

export { getMyBudgetSurplusCorrectionRequests } from "./budget-surplus.functions";