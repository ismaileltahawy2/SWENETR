import type { D1Database } from "@cloudflare/workers-types";
import type { RegistrationTreeRuleVersion } from "./registration-referral-weighting";
import { verifyReferralSettlementMaterialization } from "./referral-settlement-materialization-verifier";

export type ReferralSettlementMaterialization = {
  settlementId: string;
  treeWeightingRuleVersion: RegistrationTreeRuleVersion;
  idempotencyKey: string;
  attributionSnapshot: string;
  reclassifications: Array<{
    id: string;
    componentKey: "referral_tree" | "transaction_referral";
    destinationKind: "referral_tree_reward" | "transaction_referral_reward" | "budget_surplus";
    destinationId: string;
    amountMinor: number;
    currency: string;
    idempotencyKey: string;
  }>;
  treeRewards: Array<{
    id: string;
    beneficiaryUserId: string;
    childUserId: string;
    depthFromRoot: number;
    amountMinor: number;
    currency: string;
    ruleVersion: string;
    referralTreeRuleVersion: RegistrationTreeRuleVersion;
    ancestrySnapshot: string;
    attributionEvidence: string;
  }>;
  transactionRewards: Array<{
    id: string;
    beneficiaryMerchantId: string;
    referredToMerchantId: string;
    amountMinor: number;
    currency: string;
    ruleVersion: string;
    eligibilitySnapshot: string;
  }>;
  surplusDestinations: Array<{
    id: string;
    amountMinor: number;
    currency: string;
    reason: "no_referral_attribution" | "referral_minor_unit_remainder";
    idempotencyKey: string;
  }>;
  heldComponents: Array<{
    id: string;
    componentKey: "referral_tree";
    amountMinor: number;
    currency: string;
    reason: "unverified_ancestry";
    evidenceSha256: string;
    idempotencyKey: string;
  }>;
};

export type ReferralSettlementMaterializationWriteContext = {
  allocationId: string;
  orderId: string;
  reserveId: string;
  currency: string;
  referralDistributionPolicyVersion: string;
};

/**
 * Executes the exact held-referral-entitlement write batch used by the owner API.
 * D1 batch is atomic: a rejected statement must not leave a preparing header
 * or any earlier destination/reclassification rows committed.
 */
export async function writeReferralSettlementMaterialization(
  db: Pick<D1Database, "prepare" | "batch">,
  context: ReferralSettlementMaterializationWriteContext,
  materialization: ReferralSettlementMaterialization,
): Promise<void> {
  const statements = [
    db.prepare(`INSERT INTO commission_referral_settlements
      (id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at,referral_tree_rule_version,referral_distribution_policy_version)
      VALUES (?,?,?,?,?,?,?,'preparing',NULL,?,?)`).bind(
        materialization.settlementId, context.allocationId, context.orderId, context.reserveId,
        materialization.idempotencyKey, context.currency, materialization.attributionSnapshot,
        materialization.treeWeightingRuleVersion, context.referralDistributionPolicyVersion,
      ),
    ...materialization.heldComponents.map((item) => db.prepare(`INSERT INTO commission_referral_held_components
      (id,settlement_id,allocation_id,reserve_id,component_key,amount_minor,currency,reason,evidence_sha256,idempotency_key)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(
        item.id, materialization.settlementId, context.allocationId, context.reserveId,
        item.componentKey, item.amountMinor, item.currency, item.reason, item.evidenceSha256, item.idempotencyKey,
      )),
    ...materialization.reclassifications.map((item) => db.prepare(`INSERT INTO commission_reserve_reclassifications
      (id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(
        item.id, materialization.settlementId, context.allocationId, context.reserveId,
        item.componentKey, item.destinationKind, item.destinationId, item.amountMinor, item.currency, item.idempotencyKey,
      )),
    ...materialization.treeRewards.map((item) => db.prepare(`INSERT INTO referral_tree_rewards
      (id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,referral_tree_rule_version)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).bind(
        item.id, context.allocationId, context.orderId, item.beneficiaryUserId, item.childUserId,
        item.depthFromRoot, item.amountMinor, item.currency, item.ruleVersion, item.ancestrySnapshot,
        item.attributionEvidence, item.referralTreeRuleVersion,
      )),
    ...materialization.transactionRewards.map((item) => db.prepare(`INSERT INTO transaction_referral_rewards
      (id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot)
      VALUES (?,?,?,?,?,?,?,?,?)`).bind(
        item.id, context.allocationId, context.orderId, item.beneficiaryMerchantId, item.referredToMerchantId,
        item.amountMinor, item.currency, item.ruleVersion, item.eligibilitySnapshot,
      )),
    ...materialization.surplusDestinations.map((item) => db.prepare(`INSERT INTO budget_surplus_entries
      (id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key)
      VALUES (?,?,'referral',?,?,?,?)`).bind(
        item.id, context.allocationId, item.amountMinor, item.currency, item.reason, item.idempotencyKey,
      )),
    db.prepare(`UPDATE commission_referral_settlements
      SET status='committed',committed_at=datetime('now')
      WHERE id=? AND status='preparing'`).bind(materialization.settlementId),
  ];

  try {
    await db.batch(statements);
  } catch (writeError) {
    // D1 may commit the atomic batch while the caller loses its acknowledgement.
    // Retry is safe only when exact persisted read-back proves this same payload
    // already committed; a partial or conflicting state remains an error.
    try {
      if (await verifyReferralSettlementMaterialization(db, context, materialization)) return;
    } catch {
      // Preserve the original write failure when read-back is itself unavailable.
    }
    throw writeError;
  }
}
