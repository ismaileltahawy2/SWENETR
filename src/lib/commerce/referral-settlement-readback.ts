import {
  referralSettlementIdempotencyKey,
  type D1SessionLike,
  type ReferralSettlementReadback,
} from "./referral-settlement-atomic-batch";
import type { ReferralSettlementMaterialization } from "./referral-settlement-materializer";

type Row = Record<string, unknown>;

async function firstRow<T extends Row>(
  session: D1SessionLike,
  sql: string,
  ...values: unknown[]
): Promise<T | null> {
  return session.prepare(sql).bind(...values).first<T>();
}

function matches(row: Row | null, expected: Record<string, unknown>): boolean {
  return row !== null && Object.entries(expected).every(([key, value]) => row[key] === value);
}

/**
 * Build the concrete first-primary verifier for every immutable row in one
 * pre-materialized settlement. It proves the reserve remains reserved and all
 * reward destinations remain held; it never releases or advances any payout.
 */
export function createReferralSettlementReadbackVerifier(
  materialization: ReferralSettlementMaterialization,
): ReferralSettlementReadback {
  const { identity, expected } = materialization;
  return async (session, suppliedIdentity) => {
    try {
      if (
        suppliedIdentity.allocationId !== identity.allocationId
        || suppliedIdentity.orderId !== identity.orderId
        || suppliedIdentity.settlementId !== identity.settlementId
        || suppliedIdentity.idempotencyKey !== identity.idempotencyKey
        || identity.idempotencyKey !== referralSettlementIdempotencyKey(identity.allocationId)
      ) return false;

      const header = await firstRow(session,
        "SELECT id,allocation_id,order_id,reserve_id,idempotency_key,currency,attribution_snapshot,status,committed_at FROM commission_referral_settlements WHERE allocation_id=? LIMIT 2",
        identity.allocationId);
      if (!matches(header, {
        id: identity.settlementId,
        allocation_id: identity.allocationId,
        order_id: identity.orderId,
        reserve_id: expectedReserveId(expected.attributionSnapshotJson),
        idempotency_key: identity.idempotencyKey,
        currency: expectedCurrency(expected.attributionSnapshotJson),
        attribution_snapshot: expected.attributionSnapshotJson,
        status: "committed",
      })) return false;
      const committedAt = header?.committed_at;
      if (typeof committedAt !== "string"
        || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(committedAt)
        || Number.isNaN(Date.parse(committedAt.replace(" ", "T") + "Z"))) return false;

      const reserve = await firstRow(session,
        "SELECT id,allocation_id,bucket_key,reason,status,amount_minor,currency FROM commission_reserves WHERE id=?",
        expectedReserveId(expected.attributionSnapshotJson));
      if (!matches(reserve, {
        id: expectedReserveId(expected.attributionSnapshotJson),
        allocation_id: identity.allocationId,
        bucket_key: "referral",
        reason: "held_for_review",
        status: "reserved",
        amount_minor: expected.referralPoolMinor,
        currency: expectedCurrency(expected.attributionSnapshotJson),
      })) return false;

      const reserveBalance = await firstRow(session,
        "SELECT reserve_id,gross_minor,consumed_minor,pending_minor FROM commission_referral_reserve_balances WHERE reserve_id=?",
        expectedReserveId(expected.attributionSnapshotJson));
      if (!matches(reserveBalance, {
        reserve_id: expectedReserveId(expected.attributionSnapshotJson),
        gross_minor: expected.referralPoolMinor,
        consumed_minor: expected.referralPoolMinor,
        pending_minor: 0,
      })) return false;

      const order = await firstRow(session,
        "SELECT id,status,merchant_id FROM orders WHERE id=?",
        identity.orderId);
      if (!matches(order, {
        id: identity.orderId,
        status: "fulfilled",
        merchant_id: expected.actorUserId,
      })) return false;

      const audit = await firstRow(session,
        "SELECT id,settlement_id,allocation_id,order_id,actor_user_id,action,from_status,to_status,idempotency_key,created_at FROM commission_referral_settlement_audit_events WHERE settlement_id=?",
        identity.settlementId);
      if (!matches(audit, {
        id: expected.auditId,
        settlement_id: identity.settlementId,
        allocation_id: identity.allocationId,
        order_id: identity.orderId,
        actor_user_id: expected.actorUserId,
        action: "committed",
        from_status: "preparing",
        to_status: "committed",
        idempotency_key: identity.idempotencyKey,
        created_at: committedAt,
      })) return false;

      const counts = await firstRow(session,
        `SELECT
          (SELECT COUNT(*) FROM commission_referral_settlement_audit_events WHERE settlement_id=?) AS audit_count,
          (SELECT COUNT(*) FROM commission_reserve_reclassifications WHERE settlement_id=?) AS reclassification_count,
          (SELECT COALESCE(SUM(amount_minor),0) FROM commission_reserve_reclassifications WHERE settlement_id=?) AS reclassification_total,
          (SELECT COUNT(*) FROM referral_tree_rewards WHERE allocation_id=?) AS tree_reward_count,
          (SELECT COUNT(*) FROM transaction_referral_rewards WHERE allocation_id=?) AS transaction_reward_count,
          (SELECT COUNT(*) FROM budget_surplus_entries WHERE allocation_id=? AND bucket_key='referral') AS budget_surplus_count,
          (SELECT COUNT(*) FROM budget_surplus_tahawy_entries WHERE allocation_id=? AND component_key='referral_tree' AND reason IN ('confirmed_unearned','fractional_settlement_remainder')) AS budget_surplus_tahawy_count,
          (SELECT COUNT(*) FROM referral_tree_reward_path_contributions WHERE settlement_id=?) AS tree_path_count,
          (SELECT COUNT(*) FROM transaction_referral_reward_route_participants WHERE settlement_id=?) AS route_role_count`,
        identity.settlementId,
        identity.settlementId,
        identity.settlementId,
        identity.allocationId,
        identity.allocationId,
        identity.allocationId,
        identity.allocationId,
        identity.settlementId,
        identity.settlementId);
      if (!matches(counts, {
        audit_count: 1,
        reclassification_count: expected.reclassifications.length,
        reclassification_total: expected.referralPoolMinor,
        tree_reward_count: expected.treeRewards.length,
        transaction_reward_count: expected.transactionRewards.length,
        budget_surplus_count: expected.budgetSurplus.length,
        budget_surplus_tahawy_count: expected.budgetSurplusTahawy.length,
        tree_path_count: expected.treePathRows.length,
        route_role_count: expected.routeRoleRows.length,
      })) return false;

      for (const item of expected.reclassifications) {
        const row = await firstRow(session,
          "SELECT id,settlement_id,allocation_id,reserve_id,component_key,destination_kind,destination_id,amount_minor,currency,idempotency_key FROM commission_reserve_reclassifications WHERE id=?",
          item.id);
        if (!matches(row, {
          id: item.id,
          settlement_id: identity.settlementId,
          allocation_id: identity.allocationId,
          reserve_id: expectedReserveId(expected.attributionSnapshotJson),
          component_key: item.componentKey,
          destination_kind: item.destinationKind,
          destination_id: item.destinationId,
          amount_minor: item.amountMinor,
          currency: item.currency,
          idempotency_key: item.idempotencyKey,
        })) return false;
      }

      for (const item of expected.treeRewards) {
        const row = await firstRow(session,
          "SELECT id,allocation_id,order_id,beneficiary_user_id,child_user_id,depth_from_root,amount_minor,currency,rule_version,ancestry_snapshot,attribution_evidence,status,amount_tahawy FROM referral_tree_rewards WHERE id=?",
          item.id);
        if (!matches(row, {
          id: item.id,
          allocation_id: identity.allocationId,
          order_id: identity.orderId,
          beneficiary_user_id: item.beneficiaryUserId,
          child_user_id: item.childUserId,
          depth_from_root: item.depthFromRoot,
          amount_minor: item.amountMinor,
          currency: item.currency,
          rule_version: item.ruleVersion,
          ancestry_snapshot: item.ancestrySnapshot,
          attribution_evidence: item.attributionEvidence,
          status: "held",
          amount_tahawy: item.amountTahawy,
        })) return false;
      }

      for (const item of expected.transactionRewards) {
        const row = await firstRow(session,
          "SELECT id,allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,amount_minor,currency,rule_version,eligibility_snapshot,status FROM transaction_referral_rewards WHERE id=?",
          item.id);
        if (!matches(row, {
          id: item.id,
          allocation_id: identity.allocationId,
          order_id: identity.orderId,
          beneficiary_merchant_id: item.beneficiaryMerchantId,
          referred_to_merchant_id: item.referredToMerchantId,
          amount_minor: item.amountMinor,
          currency: item.currency,
          rule_version: item.ruleVersion,
          eligibility_snapshot: item.eligibilitySnapshot,
          status: "held",
        })) return false;
      }

      for (const item of expected.budgetSurplus) {
        const row = await firstRow(session,
          "SELECT id,allocation_id,bucket_key,amount_minor,currency,reason,idempotency_key FROM budget_surplus_entries WHERE id=?",
          item.id);
        if (!matches(row, {
          id: item.id,
          allocation_id: identity.allocationId,
          bucket_key: "referral",
          amount_minor: item.amountMinor,
          currency: item.currency,
          reason: item.reason,
          idempotency_key: item.idempotencyKey,
        })) return false;
      }

      for (const item of expected.budgetSurplusTahawy) {
        const row = await firstRow(session,
          "SELECT id,allocation_id,component_key,amount_tahawy,currency,reason,idempotency_key FROM budget_surplus_tahawy_entries WHERE id=?",
          item.id);
        if (!matches(row, {
          id: item.id,
          allocation_id: identity.allocationId,
          component_key: item.componentKey,
          amount_tahawy: item.amountTahawy,
          currency: item.currency,
          reason: item.reason,
          idempotency_key: item.idempotencyKey,
        })) return false;
      }

      for (const item of expected.treePathRows) {
        const row = await firstRow(session,
          "SELECT id,settlement_id,allocation_id,order_id,aggregate_reward_id,beneficiary_user_id,path_kind,subject_merchant_id,subject_path_key,child_user_id,depth_from_root,weight_numerator,amount_minor,currency,rule_version,ordered_edge_ids_json,ordered_rule_versions_json,path_snapshot_json,path_identity,idempotency_key FROM referral_tree_reward_path_contributions WHERE id=?",
          item.pathIdentity);
        if (!matches(row, {
          id: item.pathIdentity,
          settlement_id: item.settlementId,
          allocation_id: item.allocationId,
          order_id: item.orderId,
          aggregate_reward_id: item.aggregateRewardId,
          beneficiary_user_id: item.beneficiaryUserId,
          path_kind: item.pathKind,
          subject_merchant_id: item.subjectMerchantId,
          subject_path_key: item.subjectPathKey,
          child_user_id: item.childUserId,
          depth_from_root: item.depthFromRoot,
          weight_numerator: item.weightNumerator,
          amount_minor: item.amountMinor,
          currency: item.currency,
          rule_version: item.ruleVersion,
          ordered_edge_ids_json: item.orderedEdgeIdsJson,
          ordered_rule_versions_json: item.orderedRuleVersionsJson,
          path_snapshot_json: item.pathSnapshotJson,
          path_identity: item.pathIdentity,
          idempotency_key: item.idempotencyKey,
        })) return false;
      }

      for (const item of expected.routeRoleRows) {
        const row = await firstRow(session,
          "SELECT id,reward_id,settlement_id,allocation_id,order_id,beneficiary_merchant_id,order_snapshot_id,chain_id,fulfillment_evidence_id,hop_id,sequence_no,participant_role,source_merchant_id,receiving_merchant_id,rule_version,evidence_snapshot_json,path_identity,idempotency_key FROM transaction_referral_reward_route_participants WHERE id=?",
          item.pathIdentity);
        if (!matches(row, {
          id: item.pathIdentity,
          reward_id: item.rewardId,
          settlement_id: item.settlementId,
          allocation_id: item.allocationId,
          order_id: item.orderId,
          beneficiary_merchant_id: item.beneficiaryMerchantId,
          order_snapshot_id: item.orderSnapshotId,
          chain_id: item.chainId,
          fulfillment_evidence_id: item.fulfillmentEvidenceId,
          hop_id: item.hopId,
          sequence_no: item.sequenceNo,
          participant_role: item.participantRole,
          source_merchant_id: item.sourceMerchantId,
          receiving_merchant_id: item.receivingMerchantId,
          rule_version: item.ruleVersion,
          evidence_snapshot_json: item.evidenceSnapshotJson,
          path_identity: item.pathIdentity,
          idempotency_key: item.idempotencyKey,
        })) return false;
      }

      return true;
    } catch {
      return false;
    }
  };
}

function expectedReserveId(snapshotJson: string): string {
  const snapshot = JSON.parse(snapshotJson) as { reserveId?: unknown };
  if (typeof snapshot.reserveId !== "string" || !snapshot.reserveId) throw new TypeError("snapshot reserve id is invalid");
  return snapshot.reserveId;
}

function expectedCurrency(snapshotJson: string): string {
  const snapshot = JSON.parse(snapshotJson) as { currency?: unknown };
  if (typeof snapshot.currency !== "string" || !snapshot.currency) throw new TypeError("snapshot currency is invalid");
  return snapshot.currency;
}
