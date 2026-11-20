import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { currentUser, requireDb, setSessionCookie, type PublicUser } from "../server/identity-context.server";
import { digestHex, digestKey, incrementRateLimit, passwordHash, requestIp } from "../server/request-security.server";
import { COMMISSION_RATE_RULE_VERSION, calculateCommissionMinor, calculateFixedCommissionComponents, distributeAssociationPool } from "../commerce/commission-allocation";
import { calculateCommissionTahawy, splitCommissionTahawy, TAHAWY_COMMISSION_RULE_VERSION } from "../commerce/commission-tahawy";
import { distributeReferralTreePool, distributeReferralTreePoolTahawy } from "../commerce/referral-distribution";
import { canReadBudgetSurplus } from "../commerce/budget-surplus-access";
import { createCanonicalProductKey } from "../commerce/canonical-product-identity";
import { calculateMerchantListedOrderPrice } from "../commerce/merchant-listed-price";
import { calculateBuyerPaidCommissionOrderPrice, hasValidBuyerPaidCommissionOrderSnapshot } from "../commerce/buyer-paid-commission-pricing";
import { matchesOrderPlacementRequest } from "../commerce/order-placement-idempotency";
import { majorToMinorUnits } from "../commerce/major-to-minor-units";
import { summarizeTahawyAggregationByCurrencyContext } from "../commerce/tahawy-aggregation";
import { resolveOrderReferralAncestry } from "../commerce/referral-ancestry-resolver";
import { loadVerifiedReferralAncestry } from "../commerce/referral-ancestry-loader";
import { loadVerifiedReferralV3RoleAncestry, type ReferralV3RoleAncestryResult } from "../commerce/referral-v3-role-ancestry-loader";
import { buildVersionedVerifiedReferralAttributionPlan } from "../commerce/verified-referral-attribution-plan";
import { type RegistrationTreeRuleVersion } from "../commerce/registration-referral-weighting";
import { buildReferralSettlementDestinations } from "../commerce/referral-settlement-destinations";
import {
  REFERRAL_CHANNEL_RULE_VERSION_V1,REFERRAL_CHANNEL_RULE_VERSION_V2,
  REFERRAL_DISTRIBUTION_POLICY_V1,REFERRAL_DISTRIBUTION_POLICY_V2,
  resolveReferralDistributionMinorShares,resolveReferralDistributionTahawyShares,
} from "../commerce/referral-channel-allocation";
import { deriveHorizontalRouteReferrers, type StockoutJourneyHopAttributionInput } from "../commerce/stockout-route-referral-attribution";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION, LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION, hasEligibleHorizontalReferralChannel, resolveEligibleHorizontalRouteReferrers, type HorizontalReferralEligibilityReason } from "../commerce/horizontal-referral-eligibility";
import { validateReferralSettlementEvidence } from "../commerce/referral-settlement-evidence";
import { writeReferralSettlementMaterialization, type ReferralSettlementMaterialization } from "../commerce/referral-settlement-writer";
import { reconcileHeldReferralSettlement } from "../commerce/referral-settlement-audit";
import { verifyReferralSettlementMaterialization } from "../commerce/referral-settlement-materialization-verifier";
import { buildReferralV2VerticalEvidenceInsertPlan, loadReferralV2VerticalEvidenceSnapshot } from "../commerce/referral-v2-vertical-evidence";
import { buildReferralV3RoleAncestryBatchGuard } from "../commerce/referral-v3-ancestry-batch-guard";
import { buildStockoutRouteJourneySnapshot } from "../commerce/stockout-route-journey-snapshot";
import { isCustomerDisplayCurrency } from "../commerce/customer-display-currency";
import { fetchCbeOfficialRates } from "../commerce/cbe-official-rates-provider";
import { addCbeIndicativeDisplayPrices } from "../commerce/customer-product-display-price";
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
const authInput = z.object({ fullName: z.string().trim().min(2).max(90), email: z.string().trim().email().max(180), password: z.string().min(10).max(128), role: z.enum(["customer", "merchant", "supplier"]), referralCode: z.string().trim().max(40).optional().default("") });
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
export { getMyDisplayCurrencyPreference, setMyDisplayCurrencyPreference } from "./fx-display.functions";
export { listProducts, createProduct, deleteMerchantProduct } from "./product.functions";
export { listPublicStockoutRouteOptions, createStockoutReferral, startStockoutRouteJourney, appendStockoutRouteJourneyHop, listStockoutReferralCandidates, listMyStockoutReferrals } from "./route.functions";
export { restockMerchantProduct } from "./inventory.functions";

export { listPublicMerchants } from "./product.functions";
export { reviewCanonicalProductIdentity } from "./product.functions";

export { getMerchantDashboard } from "./merchant-dashboard.functions";
type HorizontalReferralEligibilityDecision = {
  merchantId: string;
  hopIndex: number;
  routeHopId: string;
  canonicalProductId: string;
  priorFulfilledSales: number;
  stockAtDecision: number;
  stockoutEpisodeId: string | null;
  entitlementCountBefore: number;
  entitlementSequence: number | null;
  eligible: boolean;
  reason: HorizontalReferralEligibilityReason;
  snapshotJson: string;
};
function toVerifiedRoleAncestry(
  result: ReferralV3RoleAncestryResult,
): ReturnType<typeof resolveOrderReferralAncestry> {
  if (result.evidence.state === "unverified") {
    return {
      ok: false, reason: "unverified_ancestry",
      rootToLeafUserIds: [], edgeIdsRootToLeaf: [], ruleVersions: [],
    };
  }
  if (result.evidence.state === "verified_absent") {
    return resolveOrderReferralAncestry(result.evidence.subjectId, []);
  }
  return {
    ok: true,
    rootToLeafUserIds: result.beneficiaryIdsRootToLeaf,
    edgeIdsRootToLeaf: result.edgeIdsRootToLeaf,
    ruleVersions: result.ruleVersions,
  };
}

type ReferralChannelAvailabilityEvidence = {
  treeAvailable: boolean;
  transactionAvailable: boolean;
  evidenceVerified: boolean;
  routeValid: boolean;
  horizontalReferralRuleVersion: string;
  horizontalReferralEligibilitySnapshotJson: string | null;
  horizontalReferralEligibilitySnapshotSha256: string | null;
  horizontalReferralEligibilityDecisions: HorizontalReferralEligibilityDecision[];
};

type HorizontalReferralEligibilitySnapshot = {
  policyVersion: string;
  canonicalProductId: string | null;
  executingMerchantId: string;
  decisions: Array<Omit<HorizontalReferralEligibilityDecision, "snapshotJson">>;
};

async function resolveHorizontalReferralEligibilityEvidence(input: {
  db: ReturnType<typeof requireDb>;
  order: { id:string; canonical_product_id:string|null };
  executingMerchantId: string;
  expectedJourneyStatus: "order_pending" | "fulfilled";
  allocationId?: string;
  journeyHops: Array<StockoutJourneyHopAttributionInput & { id: string }>;
  referrers: ReturnType<typeof deriveHorizontalRouteReferrers>;
}): Promise<{
  transactionAvailable: boolean;
  evidenceVerified: boolean;
  horizontalReferralRuleVersion: string;
  horizontalReferralEligibilitySnapshotJson: string | null;
  horizontalReferralEligibilitySnapshotSha256: string | null;
  horizontalReferralEligibilityDecisions: HorizontalReferralEligibilityDecision[];
}> {
  if (input.expectedJourneyStatus === "fulfilled") {
    if (!input.allocationId) {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    const allocation = await input.db.prepare(
      "SELECT horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256 FROM commission_allocations WHERE id=? AND order_id=? LIMIT 1",
    ).bind(input.allocationId,input.order.id).first<{
      horizontal_referral_rule_version:string;
      horizontal_referral_eligibility_snapshot:string|null;
      horizontal_referral_eligibility_snapshot_sha256:string|null;
    }>();
    if (!allocation) {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: LEGACY_HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    if (allocation.horizontal_referral_rule_version === "horizontal-referral-eligibility-legacy") {
      const unexpectedRows = await input.db.prepare(
        "SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE order_id=? AND allocation_id=?",
      ).bind(input.order.id,input.allocationId).first<{count:number}>();
      return {
        transactionAvailable: hasEligibleHorizontalReferralChannel({
          ruleVersion: allocation.horizontal_referral_rule_version,
          routeParticipantCount: input.referrers.length,
          decisions: [],
        }),
        evidenceVerified: (unexpectedRows?.count ?? 0) === 0,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    if (allocation.horizontal_referral_rule_version !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
      || !allocation.horizontal_referral_eligibility_snapshot
      || !allocation.horizontal_referral_eligibility_snapshot_sha256) {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
    try {
      const parsed = JSON.parse(allocation.horizontal_referral_eligibility_snapshot) as HorizontalReferralEligibilitySnapshot;
      const digest = await digestHex(allocation.horizontal_referral_eligibility_snapshot);
      if (digest !== allocation.horizontal_referral_eligibility_snapshot_sha256
        || parsed.policyVersion !== HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION
        || parsed.canonicalProductId !== (input.order.canonical_product_id ?? null)
        || parsed.executingMerchantId !== input.executingMerchantId
        || !Array.isArray(parsed.decisions)
        || parsed.decisions.length !== input.referrers.length) {
        throw new Error("horizontal eligibility snapshot header mismatch");
      }
      const rows = await input.db.prepare(
        `SELECT decision.*,hop.hop_index
         FROM horizontal_referral_eligibility_decisions decision
         JOIN stockout_route_chain_hops hop ON hop.id=decision.route_hop_id
         WHERE decision.order_id=? AND decision.allocation_id=?
         ORDER BY hop.hop_index ASC`,
      ).bind(input.order.id,input.allocationId).all<{
        id:string;order_id:string;allocation_id:string;merchant_id:string;canonical_product_id:string;
        route_hop_id:string;policy_version:string;prior_fulfilled_sales:number;stock_at_decision:number;
        stockout_episode_id:string|null;entitlement_count_before:number;entitlement_sequence:number|null;
        eligible:number;reason:HorizontalReferralEligibilityReason;snapshot_json:string;idempotency_key:string;
        hop_index:number;
      }>();
      if (rows.results.length !== parsed.decisions.length) throw new Error("horizontal eligibility decision row count mismatch");
      const decisions: HorizontalReferralEligibilityDecision[] = [];
      for (let index=0; index<rows.results.length; index+=1) {
        const row=rows.results[index];
        const snapshotDecision=parsed.decisions[index];
        const referrer=input.referrers[index];
        if (row.merchant_id!==referrer.merchantId || row.hop_index!==referrer.hopIndex
          || row.route_hop_id!==snapshotDecision.routeHopId
          || row.snapshot_json!==JSON.stringify(snapshotDecision)
          || snapshotDecision.merchantId!==row.merchant_id
          || snapshotDecision.hopIndex!==row.hop_index
          || snapshotDecision.canonicalProductId!==row.canonical_product_id
          || snapshotDecision.priorFulfilledSales!==row.prior_fulfilled_sales
          || snapshotDecision.stockAtDecision!==row.stock_at_decision
          || snapshotDecision.stockoutEpisodeId!==row.stockout_episode_id
          || snapshotDecision.entitlementCountBefore!==row.entitlement_count_before
          || snapshotDecision.entitlementSequence!==row.entitlement_sequence
          || snapshotDecision.eligible!==(row.eligible===1)
          || snapshotDecision.reason!==row.reason) {
          throw new Error("horizontal eligibility decision does not match immutable snapshot");
        }
        decisions.push({
          merchantId:row.merchant_id,hopIndex:row.hop_index,routeHopId:row.route_hop_id,
          canonicalProductId:row.canonical_product_id,priorFulfilledSales:row.prior_fulfilled_sales,
          stockAtDecision:row.stock_at_decision,stockoutEpisodeId:row.stockout_episode_id,
          entitlementCountBefore:row.entitlement_count_before,entitlementSequence:row.entitlement_sequence,
          eligible:row.eligible===1,reason:row.reason,snapshotJson:row.snapshot_json,
        });
      }
      return {
        transactionAvailable: hasEligibleHorizontalReferralChannel({
          ruleVersion: allocation.horizontal_referral_rule_version,
          routeParticipantCount: input.referrers.length,
          decisions,
        }),
        evidenceVerified: true,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: allocation.horizontal_referral_eligibility_snapshot,
        horizontalReferralEligibilitySnapshotSha256: allocation.horizontal_referral_eligibility_snapshot_sha256,
        horizontalReferralEligibilityDecisions: decisions,
      };
    } catch {
      return {
        transactionAvailable: false, evidenceVerified: false,
        horizontalReferralRuleVersion: allocation.horizontal_referral_rule_version,
        horizontalReferralEligibilitySnapshotJson: null,
        horizontalReferralEligibilitySnapshotSha256: null,
        horizontalReferralEligibilityDecisions: [],
      };
    }
  }

  const canonicalProductId=input.order.canonical_product_id ?? null;
  const emptySnapshot: HorizontalReferralEligibilitySnapshot = {
    policyVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    canonicalProductId,
    executingMerchantId:input.executingMerchantId,
    decisions:[],
  };
  if (input.referrers.length===0) {
    const snapshotJson=JSON.stringify(emptySnapshot);
    return {
      transactionAvailable:false,evidenceVerified:true,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:snapshotJson,
      horizontalReferralEligibilitySnapshotSha256:await digestHex(snapshotJson),
      horizontalReferralEligibilityDecisions:[],
    };
  }
  if (!canonicalProductId || !input.executingMerchantId
    || input.journeyHops.some((hop)=>hop.canonicalProductId!==canonicalProductId)) {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const identity=await input.db.prepare(
    "SELECT verification_status FROM canonical_product_identities WHERE id=? LIMIT 1",
  ).bind(canonicalProductId).first<{verification_status:string}>();
  if (identity?.verification_status!=="verified") {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }

  let evidence: Array<{
    merchantId:string;
    eligibility:{
      stock:number;confirmedFulfilledSalesForExactProduct:number;stockoutEpisodeActive:boolean;
      postStockoutEntitlementsInCurrentEpisode:number;productIdentityVerified:boolean;exactCanonicalProductMatch:boolean;
    };
    priorFulfilledSales:number;stockAtDecision:number;stockoutEpisodeId:string|null;entitlementCountBefore:number;
  }>;
  try {
    evidence=await Promise.all(input.referrers.map(async(referrer)=>{
    const state=await input.db.prepare(
      `SELECT
        (SELECT COUNT(*) FROM orders completed
         WHERE completed.merchant_id=? AND completed.canonical_product_id=? AND completed.status='fulfilled') AS prior_fulfilled_sales,
        (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
         WHERE inventory.owner_id=? AND inventory.canonical_product_id=? AND inventory.deleted_at IS NULL) AS stock_at_decision,
        (SELECT episode.id FROM merchant_product_stockout_episodes episode
         WHERE episode.merchant_id=? AND episode.canonical_product_id=? AND episode.status='open' LIMIT 1) AS stockout_episode_id`,
    ).bind(referrer.merchantId,canonicalProductId,referrer.merchantId,canonicalProductId,referrer.merchantId,canonicalProductId)
      .first<{prior_fulfilled_sales:number;stock_at_decision:number;stockout_episode_id:string|null}>();
    const stockoutEpisodeId=state?.stockout_episode_id ?? null;
    const entitlementCount=stockoutEpisodeId
      ? await input.db.prepare(
          "SELECT COUNT(*) AS count FROM horizontal_referral_eligibility_decisions WHERE stockout_episode_id=? AND eligible=1 AND entitlement_sequence IS NOT NULL",
        ).bind(stockoutEpisodeId).first<{count:number}>()
      : {count:0};
    if (!state || !Number.isSafeInteger(state.prior_fulfilled_sales) || state.prior_fulfilled_sales < 0
      || !Number.isSafeInteger(state.stock_at_decision) || state.stock_at_decision < 0
      || !Number.isSafeInteger(entitlementCount?.count ?? 0)
      || (entitlementCount?.count ?? 0) < 0 || (entitlementCount?.count ?? 0) > 3) {
      throw new Error("horizontal eligibility source state is incomplete or outside safe bounds");
    }
    return {
      merchantId:referrer.merchantId,
      eligibility:{
        stock:state.stock_at_decision,
        confirmedFulfilledSalesForExactProduct:state.prior_fulfilled_sales,
        stockoutEpisodeActive:stockoutEpisodeId!==null,
        postStockoutEntitlementsInCurrentEpisode:entitlementCount?.count ?? 0,
        productIdentityVerified:true,
        exactCanonicalProductMatch:true,
      },
      priorFulfilledSales:state.prior_fulfilled_sales,
      stockAtDecision:state.stock_at_decision,
      stockoutEpisodeId,
      entitlementCountBefore:entitlementCount?.count ?? 0,
    };
    }));
  } catch {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  let resolved;
  try {
    resolved=resolveEligibleHorizontalRouteReferrers({
      executingMerchantId:input.executingMerchantId,
      routeParticipants:input.referrers,
      participantEvidence:evidence.map((item)=>({merchantId:item.merchantId,eligibility:item.eligibility})),
    });
  } catch {
    return {
      transactionAvailable:false,evidenceVerified:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const decisions:HorizontalReferralEligibilityDecision[]=resolved.decisions.map((decision)=>{
    const source=evidence.find((item)=>item.merchantId===decision.merchantId)!;
    const routeHop=input.journeyHops[decision.hopIndex-1];
    const entitlementSequence=decision.eligible && source.stockoutEpisodeId
      ? source.entitlementCountBefore+1 : null;
    const snapshotDecision={
      policyVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      merchantId:decision.merchantId,
      hopIndex:decision.hopIndex,
      routeHopId:routeHop.id,
      canonicalProductId,
      priorFulfilledSales:source.priorFulfilledSales,
      stockAtDecision:source.stockAtDecision,
      stockoutEpisodeId:source.stockoutEpisodeId,
      entitlementCountBefore:source.entitlementCountBefore,
      entitlementSequence,
      eligible:decision.eligible,
      reason:decision.reason,
    };
    return {...snapshotDecision,snapshotJson:JSON.stringify(snapshotDecision)};
  });
  const snapshot:HorizontalReferralEligibilitySnapshot={
    ...emptySnapshot,
    decisions:decisions.map(({snapshotJson: _snapshotJson,...decision})=>decision),
  };
  const snapshotJson=JSON.stringify(snapshot);
  return {
    transactionAvailable:hasEligibleHorizontalReferralChannel({
      ruleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      routeParticipantCount:input.referrers.length,
      decisions,
    }),
    evidenceVerified:true,
    horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    horizontalReferralEligibilitySnapshotJson:snapshotJson,
    horizontalReferralEligibilitySnapshotSha256:await digestHex(snapshotJson),
    horizontalReferralEligibilityDecisions:decisions,
  };
}

async function loadOrderReferralChannelAvailability(
  db: ReturnType<typeof requireDb>,
  order: { id:string; product_id:string; canonical_product_id:string|null; customer_user_id:string|null; referral_distribution_policy_version:string },
  executingMerchantId: string,
  expectedJourneyStatus: "order_pending"|"fulfilled",
  allocationId?: string,
  verticalEvidenceSnapshot?: { merchant: ReferralV3RoleAncestryResult; customer: ReferralV3RoleAncestryResult },
  skipVerticalEvidence = false,
): Promise<ReferralChannelAvailabilityEvidence> {
  const orderStatus = expectedJourneyStatus === "order_pending" ? "accepted" : "fulfilled";
  let merchantAncestry = resolveOrderReferralAncestry(executingMerchantId, []);
  let customerAncestry = resolveOrderReferralAncestry(order.customer_user_id, []);
  if (order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2 && !skipVerticalEvidence) {
    const [merchantRolePath, customerRolePath] = verticalEvidenceSnapshot
      ? [verticalEvidenceSnapshot.merchant, verticalEvidenceSnapshot.customer]
      : await Promise.all([
          loadVerifiedReferralV3RoleAncestry(db, order.id, executingMerchantId, "merchant", orderStatus),
          order.customer_user_id
            ? loadVerifiedReferralV3RoleAncestry(db, order.id, order.customer_user_id, "customer", orderStatus)
            : Promise.resolve(null),
        ]);
    merchantAncestry = merchantRolePath
      ? toVerifiedRoleAncestry(merchantRolePath)
      : resolveOrderReferralAncestry(null, []);
    customerAncestry = customerRolePath
      ? toVerifiedRoleAncestry(customerRolePath)
      : resolveOrderReferralAncestry(null, []);
  } else if (order.customer_user_id) {
    customerAncestry = await loadVerifiedReferralAncestry(db, order.customer_user_id);
  } else {
    customerAncestry = resolveOrderReferralAncestry(null, []);
  }
  const ancestryValid = (merchantAncestry.ok || merchantAncestry.reason === "no_referral_attribution")
    && (customerAncestry.ok || customerAncestry.reason === "no_referral_attribution");
  const treeAvailable = (merchantAncestry.ok && merchantAncestry.rootToLeafUserIds.length > 0)
    || (customerAncestry.ok && customerAncestry.rootToLeafUserIds.length > 0);
  const [intentResult,orphanResult] = await Promise.all([
    db.prepare(`SELECT i.id AS intent_id,i.route_id AS intent_route_id,i.order_id,i.journey_id,
        i.terminal_hop_id AS intent_terminal_hop_id,i.path_snapshot_sha256 AS intent_snapshot_sha256,
        i.canonical_product_id AS intent_canonical_product_id,
        i.receiving_product_id AS intent_receiving_product_id,
        i.receiving_merchant_id AS intent_receiving_merchant_id,
        s.status AS session_status,s.id AS session_id,s.starting_route_id,
        s.resolution_policy_version,s.order_id AS session_order_id,
        s.terminal_hop_id AS session_terminal_hop_id,s.path_snapshot_json,s.path_snapshot_sha256,
        (SELECT COUNT(*) FROM stockout_route_chain_events je
          WHERE je.journey_id=s.id AND je.order_id=s.order_id
            AND je.from_status='order_pending' AND je.to_status='fulfilled'
            AND je.idempotency_key='journey-fulfilled:' || s.order_id) AS fulfilled_event_count,
        fe.route_id AS evidence_route_id,fe.route_intent_id AS evidence_route_intent_id,
        fe.allocation_id AS evidence_allocation_id,fe.journey_id AS evidence_journey_id,
        fe.terminal_hop_id AS evidence_terminal_hop_id,
        fe.path_snapshot_sha256 AS evidence_snapshot_sha256
      FROM stockout_route_order_intents i
      LEFT JOIN stockout_route_chain_sessions s ON s.id=i.journey_id
      LEFT JOIN stockout_route_fulfilled_evidence fe ON fe.order_id=i.order_id AND fe.route_intent_id=i.id
      WHERE i.order_id=?`).bind(order.id).all<{
        intent_id:string;intent_route_id:string;order_id:string;journey_id:string|null;
        intent_terminal_hop_id:string|null;intent_snapshot_sha256:string|null;
        intent_canonical_product_id:string|null;intent_receiving_product_id:string|null;
        intent_receiving_merchant_id:string|null;session_status:string|null;session_id:string|null;
        starting_route_id:string|null;resolution_policy_version:string|null;session_order_id:string|null;
        session_terminal_hop_id:string|null;path_snapshot_json:string|null;path_snapshot_sha256:string|null;
        fulfilled_event_count:number;evidence_route_id:string|null;evidence_route_intent_id:string|null;
        evidence_allocation_id:string|null;evidence_journey_id:string|null;
        evidence_terminal_hop_id:string|null;evidence_snapshot_sha256:string|null;
      }>(),
    db.prepare(`SELECT
        (SELECT COUNT(*) FROM stockout_route_chain_sessions WHERE order_id=?) AS session_count,
        (SELECT COUNT(*) FROM stockout_route_fulfilled_evidence WHERE order_id=?) AS evidence_count`)
      .bind(order.id,order.id).first<{session_count:number;evidence_count:number}>(),
  ]);
  const intents = intentResult.results ?? [];
  if (intents.length === 0) {
    const noOrphans = orphanResult?.session_count === 0 && orphanResult?.evidence_count === 0;
    const horizontal = await resolveHorizontalReferralEligibilityEvidence({
      db,order,executingMerchantId,expectedJourneyStatus,allocationId,journeyHops:[],referrers:[],
    });
    return {
      treeAvailable,...horizontal,
      evidenceVerified:ancestryValid && noOrphans && horizontal.evidenceVerified,
      routeValid:noOrphans,
    };
  }
  if (intents.length !== 1) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const intent = intents[0];
  const expectedEvidenceCount = expectedJourneyStatus === "fulfilled" ? 1 : 0;
  if (!intent.journey_id || !intent.session_id || !intent.path_snapshot_json || !intent.path_snapshot_sha256
    || !intent.resolution_policy_version || orphanResult?.session_count !== 1
    || intent.order_id !== order.id || intent.session_order_id !== order.id
    || intent.session_status !== expectedJourneyStatus || !intent.session_terminal_hop_id
    || intent.intent_terminal_hop_id !== intent.session_terminal_hop_id
    || intent.intent_snapshot_sha256 !== intent.path_snapshot_sha256
    || intent.fulfilled_event_count !== expectedEvidenceCount
    || orphanResult?.evidence_count !== expectedEvidenceCount
    || (expectedJourneyStatus === "fulfilled" && (
      intent.evidence_route_intent_id !== intent.intent_id
      || intent.evidence_route_id !== intent.intent_route_id
      || intent.evidence_journey_id !== intent.session_id
      || intent.evidence_terminal_hop_id !== intent.session_terminal_hop_id
      || intent.evidence_snapshot_sha256 !== intent.path_snapshot_sha256
      || (allocationId && intent.evidence_allocation_id !== allocationId)
    ))
    || (expectedJourneyStatus === "order_pending" && intent.evidence_route_intent_id !== null)) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  const hopResult = await db.prepare(`SELECT id,journey_id,hop_index,route_id,predecessor_hop_id,
      original_product_id,original_merchant_id,receiving_product_id,receiving_merchant_id,
      canonical_product_id,manufacturing_year,route_status_snapshot
    FROM stockout_route_chain_hops WHERE journey_id=? ORDER BY hop_index`)
    .bind(intent.session_id).all<{
      id:string;journey_id:string;hop_index:number;route_id:string;predecessor_hop_id:string|null;
      original_product_id:string;original_merchant_id:string;receiving_product_id:string;
      receiving_merchant_id:string;canonical_product_id:string;manufacturing_year:string;
      route_status_snapshot:"restock_notified"|"listing_hidden";
    }>();
  const rows = hopResult.results ?? [];
  if (rows.length < 1 || rows.length > 4 || rows[0]?.route_id !== intent.starting_route_id
    || rows[rows.length-1]?.id !== intent.session_terminal_hop_id
    || rows[rows.length-1]?.route_id !== intent.intent_route_id
    || rows[rows.length-1]?.receiving_product_id !== intent.intent_receiving_product_id
    || rows[rows.length-1]?.receiving_product_id !== order.product_id
    || rows[rows.length-1]?.canonical_product_id !== order.canonical_product_id
    || rows[rows.length-1]?.receiving_merchant_id !== intent.intent_receiving_merchant_id
    || rows[rows.length-1]?.canonical_product_id !== intent.intent_canonical_product_id
    || rows[rows.length-1]?.receiving_merchant_id !== executingMerchantId
    || rows.some((hop,index)=>hop.journey_id!==intent.session_id || hop.hop_index!==index+1
      || (index===0 ? hop.predecessor_hop_id!==null : hop.predecessor_hop_id!==rows[index-1]?.id
        || rows[index-1]?.receiving_product_id!==hop.original_product_id
        || rows[index-1]?.receiving_merchant_id!==hop.original_merchant_id
        || rows[index-1]?.canonical_product_id!==hop.canonical_product_id
        || rows[index-1]?.manufacturing_year!==hop.manufacturing_year))) {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
  try {
    const journeyHops: Array<StockoutJourneyHopAttributionInput & { routeId: string }> = rows.map(hop=>({
      hopIndex:hop.hop_index,routeId:hop.route_id,originalProductId:hop.original_product_id,
      originalMerchantId:hop.original_merchant_id,receivingProductId:hop.receiving_product_id,
      receivingMerchantId:hop.receiving_merchant_id,canonicalProductId:hop.canonical_product_id,
      manufacturingYear:hop.manufacturing_year,routeStatus:hop.route_status_snapshot,
    }));
    const referrers = deriveHorizontalRouteReferrers(journeyHops);
    const snapshot = buildStockoutRouteJourneySnapshot(intent.resolution_policy_version,journeyHops);
    if (snapshot !== intent.path_snapshot_json || await digestHex(snapshot)!==intent.path_snapshot_sha256
      || !/^[0-9a-f]{64}$/.test(intent.path_snapshot_sha256)) {
      return {
        treeAvailable,transactionAvailable:false,evidenceVerified:false,routeValid:false,
        horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        horizontalReferralEligibilitySnapshotJson:null,
        horizontalReferralEligibilitySnapshotSha256:null,
        horizontalReferralEligibilityDecisions:[],
      };
    }
    const journeyHopRows = rows.map((hop) => ({
      id:hop.id,hopIndex:hop.hop_index,originalProductId:hop.original_product_id,
      originalMerchantId:hop.original_merchant_id,receivingProductId:hop.receiving_product_id,
      receivingMerchantId:hop.receiving_merchant_id,canonicalProductId:hop.canonical_product_id,
      manufacturingYear:hop.manufacturing_year,routeStatus:hop.route_status_snapshot,
    }));
    const horizontal = await resolveHorizontalReferralEligibilityEvidence({
      db,order,executingMerchantId,expectedJourneyStatus,allocationId,journeyHops:journeyHopRows,referrers,
    });
    return {
      treeAvailable,...horizontal,
      evidenceVerified:ancestryValid && horizontal.evidenceVerified,
      routeValid:true,
    };
  } catch {
    return {
      treeAvailable,transactionAvailable:false,evidenceVerified:false,routeValid:false,
      horizontalReferralRuleVersion:HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      horizontalReferralEligibilitySnapshotJson:null,
      horizontalReferralEligibilitySnapshotSha256:null,
      horizontalReferralEligibilityDecisions:[],
    };
  }
}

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
        const replayAllocation = await db.prepare(
          "SELECT id,referral_channel_rule_version,referral_tree_rule_version,referral_tree_share_minor,transaction_referral_share_minor,referral_tree_share_tahawy,transaction_referral_share_tahawy,horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot_sha256 FROM commission_allocations WHERE order_id=?",
        ).bind(order.id).first<{
          id:string;referral_channel_rule_version:string;referral_tree_rule_version:RegistrationTreeRuleVersion;
          referral_tree_share_minor:number;transaction_referral_share_minor:number;
          referral_tree_share_tahawy:string;transaction_referral_share_tahawy:string;
          horizontal_referral_rule_version:string|null;horizontal_referral_eligibility_snapshot_sha256:string|null;
        }>();
        if (!replayAllocation || ![
          REFERRAL_CHANNEL_RULE_VERSION_V1,REFERRAL_CHANNEL_RULE_VERSION_V2,
        ].includes(replayAllocation.referral_channel_rule_version)
          || replayAllocation.referral_tree_rule_version !== order.referral_tree_rule_version) {
          return { ok:false as const, message:"إصدار توزيع الإحالة غير معروف؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        const replayV3Enrollment = await db.prepare(
          "SELECT id FROM commission_referral_v3_policy_enrollments WHERE allocation_id=? AND order_id=? LIMIT 2",
        ).bind(replayAllocation.id,order.id).all<{id:string}>();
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
          ? await db.prepare(
              "SELECT policy_version,currency,vertical_source_pool_minor,horizontal_source_pool_minor,vertical_source_pool_tahawy,horizontal_source_pool_tahawy,tree_weighting_rule_version,horizontal_referral_rule_version,horizontal_eligibility_snapshot_sha256 FROM commission_referral_v3_policy_enrollments WHERE allocation_id=? AND order_id=? LIMIT 1",
            ).bind(replayAllocation.id,order.id).first<{
              policy_version:string;currency:string;vertical_source_pool_minor:number;horizontal_source_pool_minor:number;
              vertical_source_pool_tahawy:string;horizontal_source_pool_tahawy:string;tree_weighting_rule_version:string;
              horizontal_referral_rule_version:string;horizontal_eligibility_snapshot_sha256:string;
            }>()
          : null;
        if (replayV3Enrollment.results.length === 1 && !v3Enrollment) {
          return { ok:false as const, message:"تعذر تحميل سجل سياسة V3 المرتبط بالتخصيص؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
        }
        let expected: typeof baseExpected;
        let expectedTahawy: typeof baseExpectedTahawy;
        if (v3Enrollment) {
          const v3Pools = resolveReferralV3ReplaySourcePools(v3Enrollment, {
            currency: order.currency,
            treeWeightingRuleVersion: order.referral_tree_rule_version,
            verticalSourcePoolMinor: baseExpected.referralTreeShareMinor,
            horizontalSourcePoolMinor: baseExpected.transactionReferralShareMinor,
            verticalSourcePoolTahawy: baseExpectedTahawy.referralTreeTahawy.toString(),
            horizontalSourcePoolTahawy: baseExpectedTahawy.transactionReferralTahawy.toString(),
            horizontalReferralRuleVersion: replayAllocation.horizontal_referral_rule_version ?? "",
            horizontalEligibilitySnapshotSha256: replayAllocation.horizontal_referral_eligibility_snapshot_sha256 ?? "",
          });
          if (!v3Pools
            || replayAllocation.referral_tree_share_minor !== v3Pools.referralTreeShareMinor
            || replayAllocation.transaction_referral_share_minor !== v3Pools.transactionReferralShareMinor
            || replayAllocation.referral_tree_share_tahawy !== v3Pools.referralTreeShareTahawy
            || replayAllocation.transaction_referral_share_tahawy !== v3Pools.transactionReferralShareTahawy) {
            return { ok:false as const, message:"لقطة مصادر V3 لا تطابق توزيع العمولة الأصلي؛ أوقفنا إعادة اعتماد القيود للمراجعة." };
          }
          const evidenceSnapshots = await db.prepare(
            "SELECT id FROM commission_referral_v3_evidence_snapshots WHERE enrollment_id=? AND allocation_id=? AND order_id=? LIMIT 2",
          ).bind("referral-v3-enrollment:" + replayAllocation.id, replayAllocation.id, order.id)
            .all<{id:string}>();
          const evidenceRows = evidenceSnapshots.results ?? [];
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
          const versionedChannelAvailability = {
            ...channelAvailability,
            evidenceVerified:channelAvailability.evidenceVerified
              && replayAllocation.referral_channel_rule_version===REFERRAL_CHANNEL_RULE_VERSION_V2,
          };
          expected = {
            ...baseExpected,
            ...resolveReferralDistributionMinorShares(
              order.referral_distribution_policy_version,baseExpected.referralTreeShareMinor,baseExpected.transactionReferralShareMinor,versionedChannelAvailability,
            ),
          };
          expectedTahawy = {
            ...baseExpectedTahawy,
            ...resolveReferralDistributionTahawyShares(
              order.referral_distribution_policy_version,baseExpectedTahawy.referralTreeTahawy,baseExpectedTahawy.transactionReferralTahawy,versionedChannelAvailability,
            ),
          };
        }
        const replay = await db.prepare(`
          SELECT o.id
          FROM orders o
          JOIN commission_allocations a ON a.order_id=o.id
          JOIN order_events e ON e.order_id=o.id AND e.event_type='commission_allocated'
          WHERE o.id=? AND o.merchant_id=? AND o.status='fulfilled'
            AND (SELECT COUNT(*) FROM commission_allocations x WHERE x.order_id=o.id)=1
            AND a.idempotency_key='commission:' || o.id
            AND (SELECT COUNT(*) FROM order_events audit WHERE audit.order_id=o.id AND audit.event_type='commission_allocated')=1
            AND a.currency=o.currency
            AND a.gross_minor=o.commission_basis_minor
            AND a.commission_minor=?
            AND a.project_share_minor=?
            AND a.referral_tree_share_minor=?
            AND a.transaction_referral_share_minor=?
            AND a.association_pool_minor=?
            AND a.commission_rate_rule_version=?
            AND a.rule_version=?
            AND a.referral_channel_rule_version=?
            AND a.referral_tree_rule_version=o.referral_tree_rule_version
            AND a.referral_distribution_policy_version=o.referral_distribution_policy_version
            AND a.commission_tahawy=?
            AND a.project_share_tahawy=?
            AND a.referral_tree_share_tahawy=?
            AND a.transaction_referral_share_tahawy=?
            AND a.association_share_tahawy=?
            AND a.tahawy_rule_version=?
            AND a.referral_share_minor=a.referral_tree_share_minor+a.transaction_referral_share_minor
            AND (SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='project' AND ca.order_id=o.id AND ca.currency=a.currency AND ca.rule_version=a.rule_version AND ca.status='held' AND ca.idempotency_key='commission:' || a.id || ':project' AND ca.amount_tahawy=?)
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='referral_tree' AND ca.order_id=o.id AND ca.currency=a.currency AND ca.rule_version=a.rule_version AND ca.status='held' AND ca.idempotency_key='commission:' || a.id || ':referral_tree' AND ca.amount_tahawy=?)
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='transaction_referral' AND ca.order_id=o.id AND ca.currency=a.currency AND ca.rule_version=a.rule_version AND ca.status='held' AND ca.idempotency_key='commission:' || a.id || ':transaction_referral' AND ca.amount_tahawy=?)
            AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='association' AND ca.order_id=o.id AND ca.currency=a.currency AND ca.rule_version=a.rule_version AND ca.status='held' AND ca.idempotency_key='commission:' || a.id || ':association' AND ca.amount_tahawy=?)
            AND COALESCE((SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor) FROM commission_referral_reserve_balances b WHERE b.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='referral'),0)=a.referral_share_minor
            AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar WHERE ar.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)
              + COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)=a.association_pool_minor
            AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id)
              OR EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe JOIN stockout_route_order_intents i ON i.id=fe.route_intent_id WHERE fe.order_id=o.id AND fe.allocation_id=a.id AND i.order_id=o.id))
            AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL)
              OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_events je ON je.journey_id=s.id WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='fulfilled' AND je.to_status='fulfilled' AND je.order_id=o.id AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.journey_id=s.id AND fe.terminal_hop_id=s.terminal_hop_id AND fe.path_snapshot_sha256=s.path_snapshot_sha256 AND fe.allocation_id=a.id)))
        `).bind(
          order.id, user.id, expectedCommissionMinor, expected.projectShareMinor,
          expected.referralTreeShareMinor, expected.transactionReferralShareMinor,
          expected.associationPoolMinor, COMMISSION_RATE_RULE_VERSION, expected.ruleVersion,
          replayAllocation.referral_channel_rule_version,
          expectedTahawy.commissionTahawy.toString(), expectedTahawy.projectTahawy.toString(),
          expectedTahawy.referralTreeTahawy.toString(), expectedTahawy.transactionReferralTahawy.toString(),
          expectedTahawy.associationTahawy.toString(), TAHAWY_COMMISSION_RULE_VERSION,
          expectedTahawy.projectTahawy.toString(), expectedTahawy.referralTreeTahawy.toString(),
          expectedTahawy.transactionReferralTahawy.toString(), expectedTahawy.associationTahawy.toString(),
        ).first<{id:string}>();
        if (replay?.id === order.id) {
          const [associationRewards, associationSurplus, associationMinorRewards] = await Promise.all([
            db.prepare("SELECT order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,status FROM association_reward_tahawy WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?)")
              .bind(order.id).all<{order_id:string;merchant_id:string;matched_product_id:string;amount_tahawy:string;currency:string;rule_version:string;status:string}>(),
            db.prepare("SELECT amount_tahawy,currency,reason,idempotency_key FROM budget_surplus_tahawy_entries WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?) AND component_key='association'")
              .bind(order.id).all<{amount_tahawy:string;currency:string;reason:string;idempotency_key:string}>(),
            db.prepare("SELECT merchant_id,matched_product_id FROM association_pool_rewards WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id=?)")
              .bind(order.id).all<{merchant_id:string;matched_product_id:string}>(),
          ]);
          const rewardRows = associationRewards.results ?? [];
          const surplusRows = associationSurplus.results ?? [];
          const minorRewardRows = associationMinorRewards.results ?? [];
          const minorRewardProducts = new Map(minorRewardRows.map((row) => [row.merchant_id, row.matched_product_id]));
          const tahawyRecipientIdentityMatch = rewardRows.every((row) =>
            !minorRewardProducts.has(row.merchant_id)
            || minorRewardProducts.get(row.merchant_id) === row.matched_product_id
          );
          const minorRecipientsHaveTahawyMatch = minorRewardRows.every((row) =>
            rewardRows.some((reward) => reward.merchant_id === row.merchant_id && reward.matched_product_id === row.matched_product_id)
          );
          const rewardIdentityMatch = tahawyRecipientIdentityMatch && minorRecipientsHaveTahawyMatch;
          let associationDistributionValid = rewardRows.length === 0 && surplusRows.length === 0 && minorRewardRows.length === 0;
          if (rewardRows.length > 0) {
            const rewardCount = BigInt(rewardRows.length);
            const expectedBase = expectedTahawy.associationTahawy / rewardCount;
            const expectedRemainder = expectedTahawy.associationTahawy % rewardCount;
            const rewardsMatch = expectedBase > 0n && rewardRows.every((row) =>
              row.order_id === order.id
              && row.amount_tahawy === expectedBase.toString()
              && row.currency === order.currency
              && row.rule_version === expected.ruleVersion
              && row.status === "held"
            );
            const surplusMatch = expectedRemainder === 0n
              ? surplusRows.length === 0
              : surplusRows.length === 1
                && surplusRows[0].amount_tahawy === expectedRemainder.toString()
                && surplusRows[0].currency === order.currency
                && surplusRows[0].reason === "fractional_settlement_remainder"
                && surplusRows[0].idempotency_key === "budget-surplus-tahawy:" + replay.id + ":association-floor-remainder";
            associationDistributionValid = rewardsMatch && surplusMatch && rewardIdentityMatch;
          }
          associationDistributionValid = associationDistributionValid && rewardIdentityMatch;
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
      const commissionMinor = calculateCommissionMinor(order.commission_basis_minor);
      const baseAllocation = calculateFixedCommissionComponents(commissionMinor);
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
      const allocation = {
        ...baseAllocation,
        ...resolveReferralDistributionMinorShares(
          order.referral_distribution_policy_version,baseAllocation.referralTreeShareMinor,baseAllocation.transactionReferralShareMinor,channelAvailability,
        ),
      };
      const baseTahawyAllocation = splitCommissionTahawy(calculateCommissionTahawy(BigInt(order.commission_basis_minor)));
      const tahawyAllocation = {
        ...baseTahawyAllocation,
        ...resolveReferralDistributionTahawyShares(
          order.referral_distribution_policy_version,baseTahawyAllocation.referralTreeTahawy,baseTahawyAllocation.transactionReferralTahawy,channelAvailability,
        ),
      };
      const referralV3FulfillmentEnabled = isReferralV3FulfillmentEnabled(bindings().SWENETR_REFERRAL_V3_FULFILLMENT_ENABLED);
      let fulfillmentAllocation = allocation;
      let fulfillmentTahawyAllocation = tahawyAllocation;
      let referralV3Preflights: Awaited<ReturnType<typeof loadReferralV3FulfillmentPreflights>> | null = null;
      let referralV2VerticalEvidencePlan: Awaited<ReturnType<typeof buildReferralV2VerticalEvidenceInsertPlan>> | null = null;
      let referralV2VerticalAncestryGuard: ReturnType<typeof buildReferralV3RoleAncestryBatchGuard> = null;
      if (!referralV3FulfillmentEnabled
        && order.referral_distribution_policy_version === REFERRAL_DISTRIBUTION_POLICY_V2) {
        if (!order.customer_user_id) {
          return { ok:false as const, message:"لا يمكن تثبيت لقطة الإحالة الرأسية لهذا الطلب دون هوية عميل موثقة؛ لم تُنشأ قيود مالية." };
        }
        const [merchantPath, customerPath] = await Promise.all([
          loadVerifiedReferralV3RoleAncestry(db, order.id, user.id, "merchant", "accepted"),
          loadVerifiedReferralV3RoleAncestry(db, order.id, order.customer_user_id, "customer", "accepted"),
        ]);
        referralV2VerticalEvidencePlan = await buildReferralV2VerticalEvidenceInsertPlan({
          orderId: order.id,
          allocationId,
          merchantId: user.id,
          customerId: order.customer_user_id,
          treeRuleVersion: order.referral_tree_rule_version,
          distributionPolicyVersion: REFERRAL_DISTRIBUTION_POLICY_V2,
          merchantPath,
          customerPath,
        });
        if (!referralV2VerticalEvidencePlan) {
          return { ok:false as const, message:"تعذر تثبيت أدلة مساري الإحالة الرأسية وقت إتمام الطلب؛ أوقفنا العملية دون إنشاء قيود مالية." };
        }
        referralV2VerticalAncestryGuard = buildReferralV3RoleAncestryBatchGuard(db as never, {
          orderId: order.id,
          merchantId: user.id,
          customerId: order.customer_user_id,
          actorId: user.id,
          guardId: `referral-v2-ancestry-guard:${allocationId}`,
          merchant: { role:"merchant", subjectId:user.id, result:merchantPath },
          customer: { role:"customer", subjectId:order.customer_user_id, result:customerPath },
        });
        if (!referralV2VerticalAncestryGuard) {
          return { ok:false as const, message:"تعذر بناء حارس ثبات أدلة الإحالة الرأسية؛ أوقفنا العملية دون إنشاء قيود مالية." };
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
      const identity = order.canonical_product_id
        ? await db.prepare("SELECT verification_status FROM canonical_product_identities WHERE id=?").bind(order.canonical_product_id).first<{verification_status:string}>()
        : null;
      const candidates = identity?.verification_status === "verified" && order.canonical_product_id
        ? await db.prepare("SELECT DISTINCT p.owner_id AS merchant_id, MIN(p.id) AS product_id FROM products p JOIN merchant_association_memberships m ON m.merchant_id=p.owner_id AND m.status='active' WHERE p.canonical_product_id=? AND p.owner_id IS NOT NULL AND p.owner_id<>? AND p.status='active' AND p.deleted_at IS NULL AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=p.owner_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3 GROUP BY p.owner_id ORDER BY p.owner_id")
            .bind(order.canonical_product_id,user.id).all<{merchant_id:string;product_id:string}>()
        : { results: [] as Array<{merchant_id:string;product_id:string}> };
      const candidateRows = candidates.results ?? [];
      const distribution = distributeAssociationPool(allocation.associationPoolMinor,user.id,candidateRows.map((row) => row.merchant_id));
      const matchedProductByMerchant = new Map(candidateRows.map((row) => [row.merchant_id,row.product_id]));
      // Hoist immutable row identities once so later evidence snapshots can bind
      // to the exact rows inserted by this same fulfillment statement plan.
      const routeFulfilledEvidenceId = uuid();
      const routeFulfilledEventId = uuid();
      const horizontalEligibilityDecisionRows = channelAvailability.horizontalReferralEligibilityDecisions.map((decision) => ({
        id: uuid(),
        decision,
      }));
      const allocationInsertSql = "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,commission_rate_rule_version,project_share_minor,referral_share_minor,association_pool_minor,referral_tree_share_minor,transaction_referral_share_minor,commission_tahawy,project_share_tahawy,referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,tahawy_rule_version,referral_user_id,status,rule_version,referral_tree_rule_version,referral_distribution_policy_version,referral_channel_rule_version,horizontal_referral_rule_version,horizontal_referral_eligibility_snapshot,horizontal_referral_eligibility_snapshot_sha256) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,'pending',?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted' AND commission_basis_minor=? AND canonical_product_id IS ? AND referral_code IS ? AND referral_distribution_policy_version=?) AND NOT EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=?)";
      const allocationInsertValues = [
        allocationId,order.id,"commission:"+order.id,order.currency,order.commission_basis_minor,
        fulfillmentAllocation.commissionMinor,COMMISSION_RATE_RULE_VERSION,fulfillmentAllocation.projectShareMinor,
        referralShareMinor,fulfillmentAllocation.associationPoolMinor,fulfillmentAllocation.referralTreeShareMinor,
        fulfillmentAllocation.transactionReferralShareMinor,fulfillmentTahawyAllocation.commissionTahawy.toString(),
        fulfillmentTahawyAllocation.projectTahawy.toString(),fulfillmentTahawyAllocation.referralTreeTahawy.toString(),
        fulfillmentTahawyAllocation.transactionReferralTahawy.toString(),fulfillmentTahawyAllocation.associationTahawy.toString(),
        TAHAWY_COMMISSION_RULE_VERSION,allocation.ruleVersion,order.referral_tree_rule_version,
        order.referral_distribution_policy_version,REFERRAL_CHANNEL_RULE_VERSION_V2,channelAvailability.horizontalReferralRuleVersion,
        channelAvailability.horizontalReferralEligibilitySnapshotJson,
        channelAvailability.horizontalReferralEligibilitySnapshotSha256,order.id,user.id,
        order.commission_basis_minor,order.canonical_product_id ?? null,order.referral_code,
        order.referral_distribution_policy_version,order.id,
      ];
      const statements = [
        // Create the unique ledger entry while the order is still accepted.
        // The database trigger then prevents fulfillment unless this entry exists.
        db.prepare(allocationInsertSql).bind(...allocationInsertValues),
        db.prepare("UPDATE orders SET status='fulfilled' WHERE id=? AND merchant_id=? AND status='accepted' AND EXISTS (SELECT 1 FROM commission_allocations WHERE order_id=orders.id AND id=?)").bind(data.orderId,user.id,allocationId),
        db.prepare("INSERT INTO stockout_route_fulfilled_evidence (id,route_id,order_id,allocation_id,route_intent_id,canonical_product_id,receiving_product_id,receiving_merchant_id,journey_id,terminal_hop_id,path_snapshot_sha256) SELECT ?,i.route_id,o.id,?,i.id,i.canonical_product_id,i.receiving_product_id,i.receiving_merchant_id,i.journey_id,i.terminal_hop_id,i.path_snapshot_sha256 FROM orders o JOIN stockout_route_order_intents i ON i.order_id=o.id WHERE o.id=? AND o.status='fulfilled' AND o.merchant_id=i.receiving_merchant_id AND o.product_id=i.receiving_product_id AND o.canonical_product_id=i.canonical_product_id AND EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=? AND a.order_id=o.id) AND NOT EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=o.id)").bind(routeFulfilledEvidenceId,allocationId,order.id,allocationId),
        db.prepare("UPDATE stockout_route_chain_sessions SET status='fulfilled' WHERE order_id=? AND status='order_pending' AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=? AND e.allocation_id=? AND e.journey_id=stockout_route_chain_sessions.id AND e.terminal_hop_id=stockout_route_chain_sessions.terminal_hop_id AND e.path_snapshot_sha256=stockout_route_chain_sessions.path_snapshot_sha256)").bind(order.id,order.id,allocationId),
        db.prepare("INSERT INTO stockout_route_chain_events (id,journey_id,order_id,from_status,to_status,idempotency_key,note) SELECT ?,s.id,o.id,'order_pending','fulfilled',?,'Bound order fulfilled with allocation and immutable path evidence' FROM stockout_route_chain_sessions s JOIN orders o ON o.id=s.order_id WHERE o.id=? AND o.status='fulfilled' AND s.status='fulfilled' AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence e WHERE e.order_id=o.id AND e.journey_id=s.id AND e.allocation_id=? AND e.path_snapshot_sha256=s.path_snapshot_sha256)").bind(routeFulfilledEventId,"journey-fulfilled:"+order.id,order.id,allocationId),
      ];
      const horizontalEligibilityDecisionStatements = horizontalEligibilityDecisionRows.map(({ id, decision }) =>
        db.prepare(`INSERT INTO horizontal_referral_eligibility_decisions
          (id,order_id,allocation_id,merchant_id,canonical_product_id,route_hop_id,policy_version,
           prior_fulfilled_sales,stock_at_decision,stockout_episode_id,entitlement_count_before,
           entitlement_sequence,eligible,reason,snapshot_json,idempotency_key)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .bind(
            id,order.id,allocationId,decision.merchantId,decision.canonicalProductId,decision.routeHopId,
            HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,decision.priorFulfilledSales,decision.stockAtDecision,
            decision.stockoutEpisodeId,decision.entitlementCountBefore,decision.entitlementSequence,
            decision.eligible ? 1 : 0,decision.reason,decision.snapshotJson,
            "horizontal-referral-eligibility:"+order.id+":"+decision.merchantId,
          ),
      );
      const componentAccrualStatements = [
        ["project", fulfillmentTahawyAllocation.projectTahawy],
        ["referral_tree", fulfillmentTahawyAllocation.referralTreeTahawy],
        ["transaction_referral", fulfillmentTahawyAllocation.transactionReferralTahawy],
        ["association", fulfillmentTahawyAllocation.associationTahawy],
      ].map(([componentKey, amountTahawy]) => db.prepare(
        "INSERT INTO commission_component_accruals (id,allocation_id,order_id,component_key,amount_tahawy,currency,rule_version,status,idempotency_key) SELECT ?,?,?,?,?,?,?,'held',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)"
      ).bind(
        uuid(), allocationId, order.id, componentKey as string, (amountTahawy as bigint).toString(),
        order.currency, allocation.ruleVersion, "commission:" + allocationId + ":" + componentKey, allocationId
      ));
      // Persist per-merchant eligibility decisions before the fulfillment transition.
      // The database rechecks sales, aggregate stock, open episode and remaining allowance.
      statements.splice(1, 0, ...horizontalEligibilityDecisionStatements);
      // Preserve exact TAHAWY pools in the same atomic transaction as the order and allocation.
      statements.splice(1 + horizontalEligibilityDecisionStatements.length, 0, ...componentAccrualStatements);
      if (referralShareMinor > 0) {
        // The two 20% mechanisms are distinct. A missing registration code does not
        // prove that no merchant reroute occurred, so keep the combined 40% in review
        // until both attribution paths are independently verified and reconciled.
        statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'referral',?,'held_for_review' WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)").bind(uuid(),allocationId,referralShareMinor,allocationId));
      }
      for (const reward of distribution.rewards) {
        const matchedProductId = matchedProductByMerchant.get(reward.merchantId);
        if (reward.amountMinor <= 0 || !matchedProductId) continue;
        // Re-check eligibility at the write boundary. Candidate discovery above is advisory;
        // a membership suspension, product deletion, or identity review may race with fulfillment.
        statements.push(db.prepare("INSERT INTO association_pool_rewards (id,allocation_id,order_id,merchant_id,matched_product_id,amount_minor,currency,status,eligibility_snapshot) SELECT ?,?,?,?,?,?,?, 'held', (SELECT json_object('canonicalProductId',c.id,'identityVerificationStatus',c.verification_status,'identityVerifiedAt',c.verified_at,'membershipStatus',m.status,'matchedProductId',p.id,'productStatus',p.status,'productDeletedAt',p.deleted_at,'ruleVersion','association-v1','sellerExcluded',json('true'),'eligibilityCheckedAtWrite',datetime('now')) FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3)").bind(uuid(),allocationId,order.id,reward.merchantId,matchedProductId,reward.amountMinor,order.currency,reward.merchantId,matchedProductId,order.canonical_product_id,user.id,allocationId,reward.merchantId,matchedProductId,order.canonical_product_id,user.id));
      }
      // Split the Association's exact TAHAWY pool equally across every verified distinct
      // same-product merchant. Any eligibility race remains held in the parent component pool.
      const associationCount = BigInt(distribution.eligibleMerchantIds.length);
      // Owner policy: equal integer-unit shares always round down. Never give
      // remainder units to merchants based on array order or merchant ID.
      const associationBaseTahawy = associationCount > 0n ? tahawyAllocation.associationTahawy / associationCount : 0n;
      const associationRemainderTahawy = associationCount > 0n ? tahawyAllocation.associationTahawy % associationCount : 0n;
      for (const merchantId of distribution.eligibleMerchantIds) {
        const matchedProductId = matchedProductByMerchant.get(merchantId);
        if (!matchedProductId || !order.canonical_product_id) continue;
        const amountTahawy = associationBaseTahawy;
        // Zero-value rewards are forbidden by the schema. If the base is zero,
        // leave the pool held until a reviewed path can prove the full eligible set.
        if (amountTahawy <= 0n) continue;
        statements.push(db.prepare("INSERT INTO association_reward_tahawy (id,allocation_id,order_id,merchant_id,matched_product_id,amount_tahawy,currency,rule_version,eligibility_snapshot) SELECT ?,?,?,?,?,?,?,?,json_object('canonicalProductId',?,'matchedProductId',?,'ruleVersion','association-tahawy-v2-floor-remainder','eligibilityCheckedAtWrite',datetime('now')) WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?) AND EXISTS (SELECT 1 FROM merchant_association_memberships m JOIN products p ON p.owner_id=m.merchant_id JOIN canonical_product_identities c ON c.id=p.canonical_product_id WHERE m.merchant_id=? AND m.status='active' AND p.id=? AND p.canonical_product_id=? AND p.status='active' AND p.deleted_at IS NULL AND c.verification_status='verified' AND m.merchant_id<>? AND (SELECT COUNT(*) FROM orders completed WHERE completed.merchant_id=m.merchant_id AND completed.status='fulfilled' AND completed.canonical_product_id=p.canonical_product_id)>=3)").bind(uuid(),allocationId,order.id,merchantId,matchedProductId,amountTahawy.toString(),order.currency,allocation.ruleVersion,order.canonical_product_id,matchedProductId,allocationId,merchantId,matchedProductId,order.canonical_product_id,user.id));
      }
      // Send only a mathematically confirmed floor-division remainder to the
      // separate TAHAWY surplus ledger. If eligibility changes during the batch,
      // the reward-count guard fails and the remainder stays held for review.
      const expectedTahawyRewardCount = associationBaseTahawy > 0n
        ? distribution.eligibleMerchantIds.filter((merchantId) => matchedProductByMerchant.has(merchantId)).length
        : 0;
      if (associationRemainderTahawy > 0n && expectedTahawyRewardCount > 0) {
        statements.push(db.prepare("INSERT INTO budget_surplus_tahawy_entries (id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key) SELECT ?,?,'association',?,?, 'fractional_settlement_remainder',? FROM commission_allocations a WHERE a.id=? AND a.association_share_tahawy IS NOT NULL AND (SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.allocation_id=a.id)=? AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries s WHERE s.allocation_id=a.id AND s.component_key='association' AND s.reason='fractional_settlement_remainder')").bind(uuid(),allocationId,associationRemainderTahawy.toString(),order.currency,"budget-surplus-tahawy:"+allocationId+":association-floor-remainder",allocationId,expectedTahawyRewardCount));
      }
      // Only rewards that actually survived the database eligibility guards count as awarded.
      // Ambiguous identity or a race stays in review reserve; clearly unearned shares and indivisible
      // minor-unit remainders go directly to the separate Budget Surplus ledger.
      const expectedRewardCount = distribution.rewards.filter((reward) => reward.amountMinor > 0 && matchedProductByMerchant.has(reward.merchantId)).length;
      if (allocation.associationPoolMinor > 0) {
        const identityNeedsReview = identity?.verification_status !== "verified";
        statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'held_for_review' FROM commission_allocations a WHERE ?=1 AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(uuid(),allocationId,identityNeedsReview ? 1 : 0,allocationId));
        statements.push(db.prepare("INSERT INTO commission_reserves (id,allocation_id,bucket_key,amount_minor,reason) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),'held_for_review' FROM commission_allocations a WHERE ?=0 AND (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id) < ? AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(uuid(),allocationId,identityNeedsReview ? 1 : 0,expectedRewardCount,allocationId));
        statements.push(db.prepare("INSERT INTO budget_surplus_entries (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key) SELECT ?,?,'association',a.association_pool_minor-COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0),a.currency,CASE WHEN ?=0 THEN 'no_eligible_merchants' ELSE 'fractional_minor_unit_remainder' END,? FROM commission_allocations a WHERE ?=0 AND (SELECT COUNT(*) FROM association_pool_rewards r WHERE r.allocation_id=a.id)>=? AND a.id=? AND a.association_pool_minor>COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=a.id),0)").bind(uuid(),allocationId,distribution.eligibleMerchantIds.length,"budget-surplus:"+allocationId+":association",identityNeedsReview ? 1 : 0,expectedRewardCount,allocationId));
      }
      const commissionEventId = uuid();
      statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,'commission_allocated','تم تسجيل تقسيم العمولة؛ الحصص المستحقة محمية، وغير المستحقة حُوّلت لفائض الميزانية، والمبالغ الملتبسة قيد المراجعة',? WHERE EXISTS (SELECT 1 FROM commission_allocations WHERE id=?)").bind(commissionEventId,order.id,user.id,allocationId));
      // Component accrual statements are inserted before the fulfillment transition.
      // Keep the result index explicit so we verify the order update, not the first accrual.
      const fulfillmentTransitionResultIndex = 1 + horizontalEligibilityDecisionStatements.length + componentAccrualStatements.length;
      // D1 batch is atomic on SQL errors, but a conditional statement may affect zero rows without throwing.
      // Require the exact commission event as well as the allocation and fulfilled transition;
      // otherwise a suppressed audit insert could silently commit a financially incomplete batch.
      statements.push(db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'fulfillment_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN commission_allocations a ON a.order_id=o.id JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='commission_allocated' WHERE (SELECT COUNT(*) FROM order_events audit WHERE audit.order_id=o.id AND audit.event_type='commission_allocated')=1 AND o.id=? AND o.merchant_id=? AND o.status='fulfilled' AND a.id=? AND a.horizontal_referral_rule_version='horizontal-referral-eligibility-v1' AND a.horizontal_referral_eligibility_snapshot IS NOT NULL AND a.horizontal_referral_eligibility_snapshot_sha256 IS NOT NULL AND (SELECT COUNT(*) FROM horizontal_referral_eligibility_decisions d WHERE d.order_id=o.id AND d.allocation_id=a.id)=json_array_length(json_extract(a.horizontal_referral_eligibility_snapshot,'$.decisions')) AND COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='referral'),0)+COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='referral'),0)=a.referral_share_minor AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar WHERE ar.allocation_id=a.id),0)+COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)+COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)=a.association_pool_minor AND (SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4 AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id) OR EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.allocation_id=a.id AND fe.route_intent_id=(SELECT i.id FROM stockout_route_order_intents i WHERE i.order_id=o.id))) AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL) OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_events je ON je.journey_id=s.id WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='fulfilled' AND je.to_status='fulfilled' AND je.order_id=o.id AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.journey_id=s.id AND fe.terminal_hop_id=s.terminal_hop_id AND fe.path_snapshot_sha256=s.path_snapshot_sha256 AND fe.allocation_id=a.id))) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='project' AND ca.amount_tahawy=a.project_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='referral_tree' AND ca.amount_tahawy=a.referral_tree_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='transaction_referral' AND ca.amount_tahawy=a.transaction_referral_share_tahawy) AND EXISTS (SELECT 1 FROM commission_component_accruals ca WHERE ca.allocation_id=a.id AND ca.component_key='association' AND ca.amount_tahawy=a.association_share_tahawy) AND (SELECT COUNT(*) FROM association_reward_tahawy ar WHERE ar.allocation_id=a.id)=? AND NOT EXISTS (SELECT 1 FROM association_reward_tahawy ar WHERE ar.allocation_id=a.id AND (ar.amount_tahawy<>? OR ar.currency<>a.currency OR ar.rule_version<>a.rule_version OR ar.status<>'held' OR ar.order_id<>o.id)) AND (SELECT COUNT(*) FROM budget_surplus_tahawy_entries bs WHERE bs.allocation_id=a.id AND bs.component_key='association')=? AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries bs WHERE bs.allocation_id=a.id AND bs.component_key='association' AND (bs.amount_tahawy<>? OR bs.currency<>a.currency OR bs.reason<>'fractional_settlement_remainder' OR bs.idempotency_key<>'budget-surplus-tahawy:' || a.id || ':association-floor-remainder')))").bind(uuid(),user.id,commissionEventId,order.id,user.id,allocationId,expectedTahawyRewardCount,associationBaseTahawy.toString(),associationRemainderTahawy>0n && expectedTahawyRewardCount>0 ? 1 : 0,associationRemainderTahawy.toString()));
      if (referralV2VerticalEvidencePlan && referralV2VerticalAncestryGuard) {
        statements.splice(fulfillmentTransitionResultIndex + 1, 0,
          db.prepare(referralV2VerticalEvidencePlan.sql).bind(...referralV2VerticalEvidencePlan.values));
        statements.push(referralV2VerticalAncestryGuard as never);
        statements.push(db.prepare(`INSERT INTO order_events (id,order_id,event_type,note,actor_user_id)
          SELECT ?,NULL,'fulfillment_guard','',?
          WHERE NOT EXISTS (
            SELECT 1 FROM commission_referral_v2_vertical_evidence_snapshots s
            WHERE s.id=? AND s.allocation_id=? AND s.order_id=? AND s.merchant_id=?
              AND s.customer_user_id=? AND s.snapshot_sha256=?
          )`).bind(uuid(),user.id,referralV2VerticalEvidencePlan.expected.id,
            allocationId,order.id,user.id,order.customer_user_id,
            referralV2VerticalEvidencePlan.expected.snapshot_sha256));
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


export { requestMyTahawyAggregationCompensation, approveOwnerTahawyAggregationCompensation } from "./tahawy.functions";


export { requestMyBudgetSurplusCorrection, approveOwnerBudgetSurplusCorrection } from "./budget-surplus.functions";


export { getMyBudgetSurplusCorrectionRequests } from "./budget-surplus.functions";