export { registerAccount, loginAccount, logoutAccount, getAccount } from "./identity.functions";
export { placeOrder } from "./order.functions";
export { requestGuestOrderClaim, verifyGuestOrderClaim } from "./guest-order-claim.functions";
export { listMyNotifications, markMyNotificationRead } from "./notification.functions";
export { getMyOrders, getMyOrderDetails } from "./customer-orders.functions";
export { getMyDisplayCurrencyPreference, setMyDisplayCurrencyPreference } from "./fx-display.functions";
export { listProducts, createProduct, deleteMerchantProduct, getCommissionLaunchStatus, getOwnerCurrencyDefinitionStatus, importAndApproveAllIso4217Currencies, listApprovedCurrencyDefinitions } from "./product.functions";
export { listPublicStockoutRouteOptions, createStockoutReferral, startStockoutRouteJourney, appendStockoutRouteJourneyHop, listStockoutReferralCandidates, listMyStockoutReferrals } from "./route.functions";
export { restockMerchantProduct } from "./inventory.functions";

export { listPublicMerchants } from "./product.functions";
export { reviewCanonicalProductIdentity } from "./product.functions";

export { getMerchantDashboard } from "./merchant-dashboard.functions";
export { updateOrderStatus } from "./order-fulfillment.functions";
export { partiallyCancelOrder } from "./order-partial-cancellation.functions";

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