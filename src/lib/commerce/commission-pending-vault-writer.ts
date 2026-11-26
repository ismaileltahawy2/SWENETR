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
}): unknown {
 return input.db.prepare(`INSERT INTO commission_pending_vault (
  id,order_id,merchant_id,currency,currency_minor_unit_precision,currency_definition_version_id,gross_minor,commission_total_minor,buyer_commission_minor,
  seller_commission_minor,buyer_payable_total_minor,seller_net_minor,commission_policy_version,
  commission_rate_rule_version,commission_rate_basis_points,commission_payer_rule_version,
  commission_payer,commission_split_rule_version,commission_tahawy,project_share_tahawy,
  referral_tree_share_tahawy,transaction_referral_share_tahawy,association_share_tahawy,
  tahawy_rate_rule_version,tahawy_split_rule_version,tahawy_tree_weighting_rule_version,
  snapshot_sha256,payload_schema_version,payload_json,payload_sha256,state,
  destination_policy_status,destination_policy_version,destination_plan_sha256,
  destination_plan_status,fulfillment_guard_event_id
 ) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,'policy_review','unresolved',?,?,?,?
 WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND merchant_id=? AND status='accepted'
  AND commission_snapshot_required=1 AND commission_basis_minor=? AND currency=?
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
  input.orderId,input.merchantId,input.grossMinor,input.currency,input.currencyMinorUnitPrecision,
  input.currencyDefinitionVersionId,input.orderId);
}
