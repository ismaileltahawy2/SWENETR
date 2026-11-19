import type { D1Database } from "@cloudflare/workers-types";
import type { ReferralSettlementMaterialization } from "./referral-settlement-writer";

export type ReferralSettlementMaterializationReadbackContext = {
  allocationId: string;
  orderId: string;
  reserveId: string;
  currency: string;
  referralDistributionPolicyVersion: string;
};

/**
 * Exact persisted read-back shared by owner materialization replay and owner audit.
 * This verifies every row and linkage, not only aggregate amounts.
 */
export async function verifyReferralSettlementMaterialization(
  db: Pick<D1Database, "prepare">,
  context: ReferralSettlementMaterializationReadbackContext,
  expected: ReferralSettlementMaterialization,
): Promise<boolean> {
  const reclassificationIds = expected.reclassifications.map((item) => item.id);
  const treeRewardIds = expected.treeRewards.map((item) => item.id);
  const transactionRewardIds = expected.transactionRewards.map((item) => item.id);
  const surplusIds = expected.surplusDestinations.map((item) => item.id);
  const heldComponentIds = expected.heldComponents.map((item) => item.id);
  const placeholders = (ids: readonly string[]) => ids.length ? ids.map(() => "?").join(",") : "NULL";
  const [header, reclassResult, treeResult, transactionResult, heldComponentResult, surplusResult] = await Promise.all([
    db.prepare(`SELECT id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,referral_tree_rule_version,referral_distribution_policy_version
      FROM commission_referral_settlements WHERE allocation_id=?`).bind(context.allocationId).first<{
        id:string;allocation_id:string;order_id:string;reserve_id:string;idempotency_key:string;
        currency:string;attribution_snapshot:string;status:string;referral_tree_rule_version:string;referral_distribution_policy_version:string;
      }>(),
    db.prepare(`SELECT id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key
      FROM commission_reserve_reclassifications WHERE allocation_id=? OR settlement_id=? OR reserve_id=? OR id IN (${placeholders(reclassificationIds)}) ORDER BY id`).bind(context.allocationId, expected.settlementId, context.reserveId, ...reclassificationIds).all<{
        id:string;settlement_id:string;allocation_id:string;reserve_id:string;component_key:"referral_tree"|"transaction_referral";destination_kind:"referral_tree_reward"|"transaction_referral_reward"|"budget_surplus";
        destination_id:string;amount_minor:number;currency:string;idempotency_key:string;
      }>(),
    db.prepare(`SELECT id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,referral_tree_rule_version,ancestry_snapshot,attribution_evidence,status
      FROM referral_tree_rewards WHERE allocation_id=? OR order_id=? OR id IN (${placeholders(treeRewardIds)}) ORDER BY id`).bind(context.allocationId, context.orderId, ...treeRewardIds).all<{
        id:string;allocation_id:string;order_id:string;beneficiary_user_id:string;child_user_id:string;depth_from_root:number;amount_minor:number;currency:string;
        rule_version:string;referral_tree_rule_version:string;ancestry_snapshot:string;attribution_evidence:string;status:string;
      }>(),
    db.prepare(`SELECT id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status
      FROM transaction_referral_rewards WHERE allocation_id=? OR order_id=? OR id IN (${placeholders(transactionRewardIds)}) ORDER BY id`).bind(context.allocationId, context.orderId, ...transactionRewardIds).all<{
        id:string;allocation_id:string;order_id:string;beneficiary_merchant_id:string;referred_to_merchant_id:string;amount_minor:number;currency:string;
        rule_version:string;eligibility_snapshot:string;status:string;
      }>(),
    db.prepare(`SELECT id,settlement_id,allocation_id,reserve_id,component_key,amount_minor,currency,reason,evidence_sha256,idempotency_key
      FROM commission_referral_held_components
      WHERE allocation_id=? OR settlement_id=? OR reserve_id=? OR id IN (${placeholders(heldComponentIds)}) ORDER BY id`)
      .bind(context.allocationId, expected.settlementId, context.reserveId, ...heldComponentIds).all<{
        id:string;settlement_id:string;allocation_id:string;reserve_id:string;component_key:"referral_tree";
        amount_minor:number;currency:string;reason:"unverified_ancestry";evidence_sha256:string;idempotency_key:string;
      }>(),
    db.prepare(`SELECT id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key
      FROM budget_surplus_entries WHERE (allocation_id=? AND bucket_key='referral') OR id IN (${placeholders(surplusIds)}) ORDER BY id`).bind(context.allocationId, ...surplusIds).all<{
        id:string;allocation_id:string;bucket_key:string;amount_minor:number;currency:string;reason:string;idempotency_key:string;
      }>(),
  ]);
  if (!header) return false;
  const expectedHeader = {
    id:expected.settlementId, allocation_id:context.allocationId, order_id:context.orderId,
    reserve_id:context.reserveId, idempotency_key:expected.idempotencyKey,
    currency:context.currency, attribution_snapshot:expected.attributionSnapshot, status:"committed",
    referral_tree_rule_version:expected.treeWeightingRuleVersion,
    referral_distribution_policy_version:context.referralDistributionPolicyVersion,
  };
  const expectedReclassifications = expected.reclassifications.map((item) => ({
    id:item.id,settlement_id:expected.settlementId,allocation_id:context.allocationId,reserve_id:context.reserveId,
    component_key:item.componentKey,destination_kind:item.destinationKind,
    destination_id:item.destinationId,amount_minor:item.amountMinor,currency:item.currency,
    idempotency_key:item.idempotencyKey,
  })).sort((a,b)=>a.id.localeCompare(b.id));
  const expectedTreeRewards = expected.treeRewards.map((item) => ({
    id:item.id,allocation_id:context.allocationId,order_id:context.orderId,beneficiary_user_id:item.beneficiaryUserId,child_user_id:item.childUserId,
    depth_from_root:item.depthFromRoot,amount_minor:item.amountMinor,currency:item.currency,
    rule_version:item.ruleVersion,referral_tree_rule_version:item.referralTreeRuleVersion,ancestry_snapshot:item.ancestrySnapshot,
    attribution_evidence:item.attributionEvidence,status:"held",
  })).sort((a,b)=>a.id.localeCompare(b.id));
  const expectedTransactionRewards = expected.transactionRewards.map((item) => ({
    id:item.id,allocation_id:context.allocationId,order_id:context.orderId,beneficiary_merchant_id:item.beneficiaryMerchantId,referred_to_merchant_id:item.referredToMerchantId,
    amount_minor:item.amountMinor,currency:item.currency,rule_version:item.ruleVersion,
    eligibility_snapshot:item.eligibilitySnapshot,status:"held",
  })).sort((a,b)=>a.id.localeCompare(b.id));
  const expectedSurplus = expected.surplusDestinations.map((item) => ({
    id:item.id,allocation_id:context.allocationId,bucket_key:"referral",amount_minor:item.amountMinor,currency:item.currency,
    reason:item.reason,idempotency_key:item.idempotencyKey,
  })).sort((a,b)=>a.id.localeCompare(b.id));
  const expectedHeldComponents = expected.heldComponents.map((item) => ({
    id:item.id,settlement_id:expected.settlementId,allocation_id:context.allocationId,reserve_id:context.reserveId,
    component_key:item.componentKey,amount_minor:item.amountMinor,currency:item.currency,
    reason:item.reason,evidence_sha256:item.evidenceSha256,idempotency_key:item.idempotencyKey,
  })).sort((a,b)=>a.id.localeCompare(b.id));
  return JSON.stringify(header) === JSON.stringify(expectedHeader)
    && JSON.stringify(reclassResult.results ?? []) === JSON.stringify(expectedReclassifications)
    && JSON.stringify(treeResult.results ?? []) === JSON.stringify(expectedTreeRewards)
    && JSON.stringify(transactionResult.results ?? []) === JSON.stringify(expectedTransactionRewards)
    && JSON.stringify(heldComponentResult.results ?? []) === JSON.stringify(expectedHeldComponents)
    && JSON.stringify(surplusResult.results ?? []) === JSON.stringify(expectedSurplus);
}
