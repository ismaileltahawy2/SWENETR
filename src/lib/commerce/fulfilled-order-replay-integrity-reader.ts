export type FulfilledOrderReplayReader = {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
    };
  };
};

export type FulfilledOrderReplayIntegrityInput = {
  orderId: string;
  merchantId: string;
  expectedCommissionMinor: number;
  expectedProjectShareMinor: number;
  expectedReferralTreeShareMinor: number;
  expectedTransactionReferralShareMinor: number;
  expectedAssociationPoolMinor: number;
  commissionRateRuleVersion: string;
  commissionRuleVersion: string;
  referralChannelRuleVersion: string;
  referralTreeRuleVersion: string;
  referralDistributionPolicyVersion: string;
  commissionTahawy: string;
  projectTahawy: string;
  referralTreeTahawy: string;
  transactionReferralTahawy: string;
  associationTahawy: string;
  tahawyRuleVersion: string;
};

const FULFILLED_ORDER_REPLAY_INTEGRITY_SQL = `
          SELECT o.id,a.id AS allocation_id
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
            AND a.rounding_surplus_minor=COALESCE(o.commission_rounding_surplus_minor,0)
            AND a.project_share_minor=?
            AND a.referral_tree_share_minor=?
            AND a.transaction_referral_share_minor=?
            AND a.association_pool_minor=?
            AND a.commission_rate_rule_version=?
            AND a.rule_version=?
            AND a.referral_channel_rule_version=?
            AND a.referral_tree_rule_version=o.referral_tree_rule_version
            AND a.referral_tree_rule_version=?
            AND a.referral_distribution_policy_version=o.referral_distribution_policy_version
            AND a.referral_distribution_policy_version=?
            AND a.commission_tahawy=?
            AND a.project_share_tahawy=?
            AND a.referral_tree_share_tahawy=?
            AND a.transaction_referral_share_tahawy=?
            AND a.association_share_tahawy=?
            AND a.tahawy_rule_version=?
            AND (SELECT COUNT(*) FROM commission_reserves cr WHERE cr.allocation_id=a.id AND cr.bucket_key='referral')=CASE WHEN a.referral_share_minor>0 THEN 1 ELSE 0 END
            AND NOT EXISTS (SELECT 1 FROM commission_reserves cr WHERE cr.allocation_id=a.id AND cr.bucket_key='referral' AND (cr.amount_minor<>a.referral_share_minor OR cr.reason<>'held_for_review' OR cr.status<>'reserved' OR cr.amount_minor<=0))
            AND (SELECT COUNT(*) FROM commission_reserves cr WHERE cr.allocation_id=a.id AND cr.bucket_key='association')<=1
            AND NOT EXISTS (SELECT 1 FROM commission_reserves cr WHERE cr.allocation_id=a.id AND cr.bucket_key='association' AND (cr.reason<>'held_for_review' OR cr.status<>'reserved' OR cr.amount_minor<=0))
            AND NOT EXISTS (
              SELECT 1 FROM commission_referral_settlements s
              JOIN commission_reserves sr ON sr.id=s.reserve_id
              WHERE s.allocation_id=a.id AND (
                s.order_id<>o.id OR s.status<>'committed' OR s.committed_at IS NULL
                OR length(trim(s.idempotency_key))=0 OR length(trim(s.attribution_snapshot))=0
                OR s.currency<>a.currency OR s.allocation_id<>a.id
                OR sr.allocation_id<>a.id OR sr.bucket_key<>'referral'
                OR sr.reason<>'held_for_review' OR sr.status<>'reserved'
                OR sr.amount_minor<>a.referral_share_minor
                OR COALESCE((SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc WHERE rc.settlement_id=s.id AND rc.component_key='referral_tree'),0)<>a.referral_tree_share_minor
                OR COALESCE((SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc WHERE rc.settlement_id=s.id AND rc.component_key='transaction_referral'),0)<>a.transaction_referral_share_minor
                OR COALESCE((SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc WHERE rc.settlement_id=s.id),0)<>sr.amount_minor
                OR EXISTS (
                  SELECT 1 FROM commission_reserve_reclassifications rc
                  WHERE rc.settlement_id=s.id AND (
                    rc.allocation_id<>a.id OR rc.reserve_id<>s.reserve_id OR rc.currency<>s.currency OR rc.amount_minor<=0 OR rc.amount_minor>9007199254740991
                    OR length(trim(rc.idempotency_key))=0 OR length(trim(rc.destination_id))=0
                    OR NOT ((rc.component_key='referral_tree' AND rc.destination_kind IN ('referral_tree_reward','budget_surplus')) OR (rc.component_key='transaction_referral' AND rc.destination_kind IN ('transaction_referral_reward','budget_surplus')))
                    OR
                    (rc.destination_kind='referral_tree_reward' AND NOT EXISTS (
                      SELECT 1 FROM referral_tree_rewards d
                      WHERE d.id=rc.destination_id AND d.allocation_id=a.id AND d.order_id=o.id
                        AND d.amount_minor=rc.amount_minor AND d.currency=s.currency AND d.status='held'
                    ))
                    OR (rc.destination_kind='transaction_referral_reward' AND NOT EXISTS (
                      SELECT 1 FROM transaction_referral_rewards d
                      WHERE d.id=rc.destination_id AND d.allocation_id=a.id AND d.order_id=o.id
                        AND d.amount_minor=rc.amount_minor AND d.currency=s.currency AND d.status='held'
                    ))
                    OR (rc.destination_kind='budget_surplus' AND NOT EXISTS (
                      SELECT 1 FROM budget_surplus_entries d
                      WHERE d.id=rc.destination_id AND d.allocation_id=a.id AND d.bucket_key='referral'
                        AND d.currency=s.currency AND d.reason IN ('no_referral_attribution','referral_minor_unit_remainder')
                        AND d.amount_minor=(
                          SELECT SUM(rc2.amount_minor) FROM commission_reserve_reclassifications rc2
                          WHERE rc2.settlement_id=s.id AND rc2.destination_kind='budget_surplus'
                            AND rc2.destination_id=rc.destination_id
                        )
                    ))
                  )
                )
                OR EXISTS (
                  SELECT 1 FROM referral_tree_rewards d
                  WHERE d.allocation_id=a.id AND NOT EXISTS (
                    SELECT 1 FROM commission_reserve_reclassifications rc
                    WHERE rc.settlement_id=s.id AND rc.destination_kind='referral_tree_reward' AND rc.destination_id=d.id
                  )
                )
                OR EXISTS (
                  SELECT 1 FROM transaction_referral_rewards d
                  WHERE d.allocation_id=a.id AND NOT EXISTS (
                    SELECT 1 FROM commission_reserve_reclassifications rc
                    WHERE rc.settlement_id=s.id AND rc.destination_kind='transaction_referral_reward' AND rc.destination_id=d.id
                  )
                )
                OR EXISTS (
                  SELECT 1 FROM budget_surplus_entries d
                  WHERE d.allocation_id=a.id AND d.bucket_key='referral' AND NOT EXISTS (
                    SELECT 1 FROM commission_reserve_reclassifications rc
                    WHERE rc.settlement_id=s.id AND rc.destination_kind='budget_surplus' AND rc.destination_id=d.id
                  )
                )
              )
            )
            AND NOT EXISTS (SELECT 1 FROM commission_reserve_reclassifications rc WHERE rc.allocation_id=a.id AND NOT EXISTS (SELECT 1 FROM commission_referral_settlements s WHERE s.id=rc.settlement_id AND s.allocation_id=a.id AND s.order_id=o.id AND s.reserve_id=rc.reserve_id AND s.status='committed' AND s.committed_at IS NOT NULL))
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
            AND NOT EXISTS (SELECT 1 FROM association_pool_rewards ar WHERE ar.allocation_id=a.id AND (ar.order_id<>o.id OR ar.merchant_id=o.merchant_id OR ar.currency<>a.currency OR ar.status<>'held' OR length(trim(ar.eligibility_snapshot))=0))
            AND NOT EXISTS (SELECT 1 FROM budget_surplus_entries bs WHERE bs.allocation_id=a.id AND bs.bucket_key='association' AND (bs.currency<>a.currency OR bs.reason NOT IN ('no_eligible_merchants','fractional_minor_unit_remainder') OR length(trim(bs.idempotency_key))=0))
            AND (SELECT COUNT(*) FROM association_tahawy_review_holds h WHERE h.allocation_id=a.id)<=1
            AND NOT EXISTS (SELECT 1 FROM association_tahawy_review_holds h WHERE h.allocation_id=a.id AND (h.order_id<>o.id OR h.amount_tahawy<>a.association_share_tahawy OR h.currency<>a.currency OR h.rule_version<>a.rule_version OR h.reason<>'canonical_identity_needs_review' OR h.status<>'held' OR h.idempotency_key<>'association-tahawy-review-hold:' || a.id))
            AND NOT EXISTS (SELECT 1 FROM association_reward_tahawy ar WHERE ar.allocation_id=a.id AND (ar.order_id<>o.id OR ar.merchant_id=o.merchant_id OR ar.currency<>a.currency OR ar.rule_version<>a.rule_version OR ar.status<>'held' OR length(trim(ar.eligibility_snapshot))=0 OR length(ar.amount_tahawy)=0 OR ar.amount_tahawy GLOB '*[^0-9]*' OR ar.amount_tahawy GLOB '0*'))
            AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries bs WHERE bs.allocation_id=a.id AND bs.component_key='association' AND (bs.currency<>a.currency OR bs.reason NOT IN ('confirmed_unearned','fractional_settlement_remainder','reviewed_correction') OR length(trim(bs.idempotency_key))=0 OR length(bs.amount_tahawy)=0 OR bs.amount_tahawy GLOB '*[^0-9]*' OR bs.amount_tahawy GLOB '0*'))
            AND COALESCE((SELECT SUM(ar.amount_minor) FROM association_pool_rewards ar WHERE ar.allocation_id=a.id),0)
              + COALESCE((SELECT SUM(r.amount_minor) FROM commission_reserves r WHERE r.allocation_id=a.id AND r.bucket_key='association'),0)
              + COALESCE((SELECT SUM(s.amount_minor) FROM budget_surplus_entries s WHERE s.allocation_id=a.id AND s.bucket_key='association'),0)=a.association_pool_minor
            AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id)
              OR EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe JOIN stockout_route_order_intents i ON i.id=fe.route_intent_id WHERE fe.order_id=o.id AND fe.allocation_id=a.id AND i.order_id=o.id))
            AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL)
              OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_events je ON je.journey_id=s.id WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='fulfilled' AND je.to_status='fulfilled' AND je.order_id=o.id AND EXISTS (SELECT 1 FROM stockout_route_fulfilled_evidence fe WHERE fe.order_id=o.id AND fe.journey_id=s.id AND fe.terminal_hop_id=s.terminal_hop_id AND fe.path_snapshot_sha256=s.path_snapshot_sha256 AND fe.allocation_id=a.id)))
        `;

/**
 * Read and verify the complete immutable commission/reward/route footprint
 * for an already-fulfilled order. This query is read-only and creates no entries.
 */
export async function loadFulfilledOrderReplayIntegrity(
  db: FulfilledOrderReplayReader,
  input: FulfilledOrderReplayIntegrityInput,
): Promise<{ id: string; allocation_id: string } | null> {
  return db.prepare(FULFILLED_ORDER_REPLAY_INTEGRITY_SQL).bind(
    input.orderId,
    input.merchantId,
    input.expectedCommissionMinor,
    input.expectedProjectShareMinor,
    input.expectedReferralTreeShareMinor,
    input.expectedTransactionReferralShareMinor,
    input.expectedAssociationPoolMinor,
    input.commissionRateRuleVersion,
    input.commissionRuleVersion,
    input.referralChannelRuleVersion,
    input.referralTreeRuleVersion,
    input.referralDistributionPolicyVersion,
    input.commissionTahawy,
    input.projectTahawy,
    input.referralTreeTahawy,
    input.transactionReferralTahawy,
    input.associationTahawy,
    input.tahawyRuleVersion,
    input.projectTahawy,
    input.referralTreeTahawy,
    input.transactionReferralTahawy,
    input.associationTahawy,
  ).first<{ id: string; allocation_id: string }>();
}
