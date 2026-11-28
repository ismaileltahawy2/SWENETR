import { REGISTRATION_TREE_RULE_V1, REGISTRATION_TREE_RULE_V2 } from "./registration-referral-weighting";
import {
  calculateCommissionTahawy,
  splitCommissionTahawy,
  TAHAWY_COMMISSION_RATE_RULE_VERSION,
  TAHAWY_COMMISSION_RULE_VERSION,
} from "./commission-tahawy";

export type PendingCommissionVaultDb = { prepare(sql: string): { bind(...values: unknown[]): unknown } };
export function buildPendingCommissionVaultInsert(input: {
 db: PendingCommissionVaultDb; id: string; orderId: string; merchantId: string; currency: string; currencyMinorUnitPrecision: number; currencyDefinitionVersionId: string;
 grossMinor: number; commissionTotalMinor: number; buyerCommissionMinor: number; sellerCommissionMinor: number;
 buyerPayableTotalMinor: number; sellerNetMinor: number; commissionPolicyVersion: string;
 commissionRateRuleVersion: string; commissionRateBasisPoints: number; commissionPayerRuleVersion: string;
 commissionPayer: string; commissionSplitRuleVersion: string;
 commissionTahawy: string | null; projectShareTahawy: string | null; referralTreeShareTahawy: string | null;
 transactionReferralShareTahawy: string | null; associationShareTahawy: string | null;
 tahawyRateRuleVersion: string | null; tahawySplitRuleVersion: string | null; tahawyTreeWeightingRuleVersion: string | null;
 commissionDestinationPolicyVersion: string | null; snapshotSha256: string;
 payloadJson: string; payloadSha256: string; destinationPlanSha256: string | null; destinationPlanStatus: "not_snapshotted" | "snapshot_approved_pending"; fulfillmentGuardEventId: string;
 payerCommissionTahawyRuleVersion: string | null; payerCommissionTotalTahawy: string | null;
 payerBuyerCommissionTahawy: string | null; payerSellerCommissionTahawy: string | null;
 payerBudgetSurplusRemainderTahawy: string | null; payerSnapshotJson: string | null; payerSnapshotSha256: string | null;
 effectivePayerCommissionTotalTahawy: string | null; effectivePayerBuyerCommissionTahawy: string | null;
 effectivePayerSellerCommissionTahawy: string | null; effectivePayerBudgetSurplusRemainderTahawy: string | null;
 effectivePayerSnapshotJson: string | null; effectivePayerSnapshotSha256: string | null;
}): unknown {
 const hasTahawySnapshot = input.commissionTahawy !== null
  || input.projectShareTahawy !== null || input.referralTreeShareTahawy !== null
  || input.transactionReferralShareTahawy !== null || input.associationShareTahawy !== null
  || input.tahawyRateRuleVersion !== null || input.tahawySplitRuleVersion !== null
  || input.tahawyTreeWeightingRuleVersion !== null;
 const requiresTahawySnapshot = input.commissionDestinationPolicyVersion === "commission-destination-v2-project50-association10-horizontal20-vertical20";
 if (requiresTahawySnapshot || hasTahawySnapshot) {
  if (!Number.isSafeInteger(input.grossMinor) || input.grossMinor <= 0
    || input.commissionRateRuleVersion !== "commission-rate-v2-250bp"
    || input.commissionRateBasisPoints !== 250
    || input.tahawyRateRuleVersion !== TAHAWY_COMMISSION_RATE_RULE_VERSION
    || input.tahawySplitRuleVersion !== TAHAWY_COMMISSION_RULE_VERSION
    || ![REGISTRATION_TREE_RULE_V1,REGISTRATION_TREE_RULE_V2].includes(input.tahawyTreeWeightingRuleVersion as typeof REGISTRATION_TREE_RULE_V1 | typeof REGISTRATION_TREE_RULE_V2)) {
    throw new TypeError("pending vault TAHAWY rule snapshot is incomplete");
  }
  const expected = splitCommissionTahawy(calculateCommissionTahawy(BigInt(input.grossMinor)));
  if (input.commissionTahawy !== expected.commissionTahawy.toString()
    || input.projectShareTahawy !== expected.projectTahawy.toString()
    || input.referralTreeShareTahawy !== expected.referralTreeTahawy.toString()
    || input.transactionReferralShareTahawy !== expected.transactionReferralTahawy.toString()
    || input.associationShareTahawy !== expected.associationTahawy.toString()) {
    throw new TypeError("pending vault TAHAWY amounts do not match the gross-sale 250bp policy snapshot");
  }
 }
 const payerFields = [
  input.payerCommissionTahawyRuleVersion,input.payerCommissionTotalTahawy,
  input.payerBuyerCommissionTahawy,input.payerSellerCommissionTahawy,
  input.payerBudgetSurplusRemainderTahawy,input.payerSnapshotJson,input.payerSnapshotSha256,
 ];
 const hasPayerSnapshot = payerFields.some(value => value !== null && value !== undefined);
 const requiresPayerSnapshot = input.commissionPayerRuleVersion === "commission-payer-v2-shared-125bp";
 if (requiresPayerSnapshot && !hasPayerSnapshot) {
  throw new TypeError("current shared-payer vault requires its exact TAHAWY payer snapshot");
 }
 const effectivePayerFields = [
  input.effectivePayerCommissionTotalTahawy,input.effectivePayerBuyerCommissionTahawy,
  input.effectivePayerSellerCommissionTahawy,input.effectivePayerBudgetSurplusRemainderTahawy,
  input.effectivePayerSnapshotJson,input.effectivePayerSnapshotSha256,
 ];
 if (hasPayerSnapshot) {
  if (input.payerCommissionTahawyRuleVersion !== "commission-payer-v3-equal-125bp-tahawy"
    || !payerFields.every(value => value !== null && value !== undefined)
    || !/^(0|[1-9][0-9]*)$/.test(input.payerCommissionTotalTahawy!)
    || !/^(0|[1-9][0-9]*)$/.test(input.payerBuyerCommissionTahawy!)
    || input.payerBuyerCommissionTahawy !== input.payerSellerCommissionTahawy
    || input.payerBudgetSurplusRemainderTahawy !== "0"
    || !/^[0-9a-f]{64}$/.test(input.payerSnapshotSha256!)) {
   throw new TypeError("pending vault exact TAHAWY payer snapshot is incomplete or non-conserving");
  }
  let payerSnapshot: Record<string, unknown>;
  try { payerSnapshot = JSON.parse(input.payerSnapshotJson!) as Record<string, unknown>; }
  catch { throw new TypeError("pending vault exact TAHAWY payer snapshot JSON is invalid"); }
  if (payerSnapshot.payerRuleVersion !== input.payerCommissionTahawyRuleVersion
    || payerSnapshot.commissionTahawy !== input.payerCommissionTotalTahawy
    || payerSnapshot.buyerCommissionTahawy !== input.payerBuyerCommissionTahawy
    || payerSnapshot.sellerCommissionTahawy !== input.payerSellerCommissionTahawy
    || payerSnapshot.budgetSurplusRemainderTahawy !== input.payerBudgetSurplusRemainderTahawy
    || payerSnapshot.merchantId !== input.merchantId
    || payerSnapshot.currency !== input.currency) {
   throw new TypeError("pending vault payer snapshot does not match its order envelope");
  }
  if (!effectivePayerFields.every(value => value !== null && value !== undefined)
    || !/^(0|[1-9][0-9]*)$/.test(input.effectivePayerCommissionTotalTahawy!)
    || !/^(0|[1-9][0-9]*)$/.test(input.effectivePayerBuyerCommissionTahawy!)
    || input.effectivePayerBuyerCommissionTahawy !== input.effectivePayerSellerCommissionTahawy
    || input.effectivePayerBudgetSurplusRemainderTahawy !== "0"
    || !/^[0-9a-f]{64}$/.test(input.effectivePayerSnapshotSha256!)) {
   throw new TypeError("pending vault effective TAHAWY payer snapshot is incomplete or non-conserving");
  }
  let effectivePayerSnapshot: Record<string, unknown>;
  try { effectivePayerSnapshot = JSON.parse(input.effectivePayerSnapshotJson!) as Record<string, unknown>; }
  catch { throw new TypeError("pending vault effective TAHAWY payer snapshot JSON is invalid"); }
  if (input.commissionTahawy !== input.effectivePayerCommissionTotalTahawy
    || effectivePayerSnapshot.payerRuleVersion !== input.payerCommissionTahawyRuleVersion
    || effectivePayerSnapshot.commissionTahawy !== input.effectivePayerCommissionTotalTahawy
    || effectivePayerSnapshot.buyerCommissionTahawy !== input.effectivePayerBuyerCommissionTahawy
    || effectivePayerSnapshot.sellerCommissionTahawy !== input.effectivePayerSellerCommissionTahawy
    || effectivePayerSnapshot.budgetSurplusRemainderTahawy !== input.effectivePayerBudgetSurplusRemainderTahawy
    || effectivePayerSnapshot.merchantId !== input.merchantId
    || effectivePayerSnapshot.currency !== input.currency
    || effectivePayerSnapshot.grossMinor !== input.grossMinor) {
   throw new TypeError("pending vault effective payer snapshot does not match its remaining order envelope");
  }
 } else if (effectivePayerFields.some(value => value !== null && value !== undefined)) {
  throw new TypeError("legacy pending vault cannot carry an unanchored effective TAHAWY payer snapshot");
 }
 return input.db.prepare(`INSERT INTO commission_pending_vault (
  id,order_id,merchant_id,currency,currency_minor_unit_precision,currency_definition_version_id,gross_minor,commission_total_minor,buyer_commission_minor,
  seller_commission_minor,buyer_payable_total_minor,seller_net_minor,commission_policy_version,
  commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
  commission_payer,commission_split_rule_version,commission_tahawy,project_share_tahawy,
  referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,
  tahawy_rate_rule_version,tahawy_split_rule_version,tahawy_tree_weighting_rule_version,
  snapshot_sha256,payload_schema_version,payload_json,payload_sha256,state,
  destination_policy_status,destination_policy_version,destination_plan_sha256,
  destination_plan_status,fulfillment_guard_event_id,payer_commission_tahawy_rule_version,payer_commission_total_tahawy,
  payer_buyer_commission_tahawy,payer_seller_commission_tahawy,payer_budget_surplus_remainder_tahawy,payer_snapshot_json,payer_snapshot_sha256,
  effective_payer_commission_total_tahawy,effective_payer_buyer_commission_tahawy,effective_payer_seller_commission_tahawy,
  effective_payer_budget_surplus_remainder_tahawy,effective_payer_snapshot_json,effective_payer_snapshot_sha256
 ) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,'policy_review','unresolved',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
 WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted'
  AND commission_snapshot_required=1 AND unit_price_minor*(quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=orders.id),0))=? AND currency=?
  AND currency_minor_unit_precision=? AND currency_definition_version_id=?)
 AND NOT EXISTS (SELECT 1 FROM commission_pending_vault WHERE order_id=?)`).bind(
  input.id,input.orderId,input.merchantId,input.currency,input.currencyMinorUnitPrecision,input.currencyDefinitionVersionId,
  input.grossMinor,input.commissionTotalMinor,input.buyerCommissionMinor,input.sellerCommissionMinor,
  input.buyerPayableTotalMinor,input.sellerNetMinor,input.commissionPolicyVersion,input.commissionRateRuleVersion,
  input.commissionRateBasisPoints,input.commissionPayerRuleVersion,input.commissionPayer,input.commissionSplitRuleVersion,
  input.commissionTahawy,input.projectShareTahawy,input.referralTreeShareTahawy,input.transactionReferralShareTahawy,
  input.associationShareTahawy,input.tahawyRateRuleVersion,input.tahawySplitRuleVersion,input.tahawyTreeWeightingRuleVersion,
  input.snapshotSha256,input.payloadJson,input.payloadSha256,input.commissionDestinationPolicyVersion,
  input.destinationPlanSha256,input.destinationPlanStatus,input.fulfillmentGuardEventId,
  input.payerCommissionTahawyRuleVersion,input.payerCommissionTotalTahawy,input.payerBuyerCommissionTahawy,
  input.payerSellerCommissionTahawy,input.payerBudgetSurplusRemainderTahawy,input.payerSnapshotJson,input.payerSnapshotSha256,
  input.effectivePayerCommissionTotalTahawy,input.effectivePayerBuyerCommissionTahawy,input.effectivePayerSellerCommissionTahawy,
  input.effectivePayerBudgetSurplusRemainderTahawy,input.effectivePayerSnapshotJson,input.effectivePayerSnapshotSha256,
  input.orderId,input.merchantId,input.grossMinor,input.currency,input.currencyMinorUnitPrecision,
  input.currencyDefinitionVersionId,input.orderId);
}
