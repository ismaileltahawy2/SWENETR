import { createServerFn } from "@tanstack/react-start";

import { z } from "zod";
import { currentUser, requireDb } from "../server/identity-context.server";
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
export { registerAccount, loginAccount, logoutAccount, getAccount } from "./identity.functions";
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