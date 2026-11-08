declare const referralV3TerminalInvariantGuardBrand: unique symbol;

/**
 * Compile-time capability token: only the terminal-invariant guard builder
 * should produce this statement for the atomic fulfillment composer.
 */
export type ReferralV3TerminalInvariantGuardStatement = {
  bind(...values: unknown[]): ReferralV3TerminalInvariantGuardStatement;
  readonly [referralV3TerminalInvariantGuardBrand]: "terminal-invariant-guard";
};

export type ReferralV3TerminalInvariantGuardDb = {
  prepare(sql: string): { bind(...values: unknown[]): unknown };
};

const clean = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.trim() === value;

/**
 * Add a mandatory aborting sentinel when the fulfilled order, V3 enrollment,
 * evidence snapshot, and untouched referral reserve do not form one exact unit.
 * This guard deliberately does not settle, reclassify, release, or pay funds.
 */
export function buildReferralV3TerminalInvariantBatchGuard(
  db: ReferralV3TerminalInvariantGuardDb,
  input: {
    orderId: string;
    allocationId: string;
    enrollmentId: string;
    evidenceSnapshotId: string;
    merchantId: string;
    customerId: string;
    guardId: string;
    actorId: string;
  },
): ReferralV3TerminalInvariantGuardStatement | null {
  if (!input || ![
    input.orderId, input.allocationId, input.enrollmentId,
    input.evidenceSnapshotId, input.merchantId, input.customerId,
    input.guardId, input.actorId,
  ].every(clean)
    || input.enrollmentId !== `referral-v3-enrollment:${input.allocationId}`
    || input.evidenceSnapshotId !== `referral-v3-evidence:${input.allocationId}`) return null;

  const sql = `
    INSERT INTO order_events(id,order_id,event_type,note,actor_user_id)
    SELECT ?,NULL,'referral_v3_terminal_invariant_guard','',?
    WHERE NOT EXISTS (
      SELECT 1
      FROM orders o
      JOIN commission_allocations a ON a.order_id=o.id
      JOIN commission_referral_v3_policy_enrollments e ON e.allocation_id=a.id
      JOIN commission_referral_v3_evidence_snapshots s ON s.enrollment_id=e.id
      WHERE o.id=? AND o.status='fulfilled'
        AND o.merchant_id=? AND o.customer_user_id=?
        AND a.id=? AND a.order_id=o.id AND a.status='pending'
        AND e.id=? AND e.idempotency_key=e.id
        AND e.order_id=o.id
        AND e.policy_version='referral-channel-v3-sole-available-mechanism-transfer'
        AND e.currency=a.currency
        AND e.vertical_source_pool_minor=a.referral_tree_share_minor
        AND e.horizontal_source_pool_minor=a.transaction_referral_share_minor
        AND e.vertical_source_pool_minor+e.horizontal_source_pool_minor=a.referral_share_minor
        AND e.vertical_source_pool_tahawy=a.referral_tree_share_tahawy
        AND e.horizontal_source_pool_tahawy=a.transaction_referral_share_tahawy
        AND e.tree_weighting_rule_version=a.referral_tree_rule_version
        AND e.horizontal_referral_rule_version=a.horizontal_referral_rule_version
        AND e.horizontal_eligibility_snapshot_sha256=a.horizontal_referral_eligibility_snapshot_sha256
        AND s.id=? AND s.idempotency_key=s.id
        AND s.allocation_id=a.id AND s.order_id=o.id
        AND s.merchant_id=o.merchant_id AND s.customer_user_id=o.customer_user_id
        AND s.policy_version=e.policy_version
        AND json_valid(s.snapshot_json)=1
        AND json_extract(s.snapshot_json,'$.ruleVersion')=s.policy_version
        AND json_extract(s.snapshot_json,'$.orderId')=s.order_id
        AND json_extract(s.snapshot_json,'$.merchantId')=s.merchant_id
        AND json_extract(s.snapshot_json,'$.customerId')=s.customer_user_id
        AND (a.referral_share_minor>0 OR a.referral_tree_share_tahawy<>'0' OR a.transaction_referral_share_tahawy<>'0')
        AND a.rule_version='commission-split-v2-50-20-20-10'
        AND (SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.allocation_id=a.id)=4
        AND EXISTS (
          SELECT 1 FROM commission_component_accruals ca
          WHERE ca.allocation_id=a.id AND ca.order_id=o.id AND ca.component_key='project'
            AND ca.amount_tahawy=a.project_share_tahawy AND ca.currency=a.currency
            AND ca.rule_version=a.rule_version AND ca.status='held'
            AND ca.idempotency_key='commission:' || a.id || ':project'
        )
        AND EXISTS (
          SELECT 1 FROM commission_component_accruals ca
          WHERE ca.allocation_id=a.id AND ca.order_id=o.id AND ca.component_key='referral_tree'
            AND ca.amount_tahawy=a.referral_tree_share_tahawy AND ca.currency=a.currency
            AND ca.rule_version=a.rule_version AND ca.status='held'
            AND ca.idempotency_key='commission:' || a.id || ':referral_tree'
        )
        AND EXISTS (
          SELECT 1 FROM commission_component_accruals ca
          WHERE ca.allocation_id=a.id AND ca.order_id=o.id AND ca.component_key='transaction_referral'
            AND ca.amount_tahawy=a.transaction_referral_share_tahawy AND ca.currency=a.currency
            AND ca.rule_version=a.rule_version AND ca.status='held'
            AND ca.idempotency_key='commission:' || a.id || ':transaction_referral'
        )
        AND EXISTS (
          SELECT 1 FROM commission_component_accruals ca
          WHERE ca.allocation_id=a.id AND ca.order_id=o.id AND ca.component_key='association'
            AND ca.amount_tahawy=a.association_share_tahawy AND ca.currency=a.currency
            AND ca.rule_version=a.rule_version AND ca.status='held'
            AND ca.idempotency_key='commission:' || a.id || ':association'
        )
        AND (
          (
            a.referral_share_minor>0
            AND (SELECT COUNT(*) FROM commission_reserves r
              WHERE r.allocation_id=a.id AND r.bucket_key='referral')=1
            AND EXISTS (
              SELECT 1 FROM commission_reserves r
              WHERE r.allocation_id=a.id AND r.bucket_key='referral'
                AND r.amount_minor=a.referral_share_minor
                AND r.reason='held_for_review' AND r.status='reserved'
            )
          )
          OR
          (
            a.referral_share_minor=0
            AND (a.referral_tree_share_tahawy<>'0' OR a.transaction_referral_share_tahawy<>'0')
            AND (SELECT COUNT(*) FROM commission_reserves r
              WHERE r.allocation_id=a.id AND r.bucket_key='referral')=0
          )
        )
        AND NOT EXISTS (SELECT 1 FROM commission_referral_v3_settlements v3 WHERE v3.allocation_id=a.id)
        AND NOT EXISTS (SELECT 1 FROM commission_referral_settlements legacy WHERE legacy.allocation_id=a.id)
        AND NOT EXISTS (SELECT 1 FROM commission_reserve_reclassifications legacy WHERE legacy.allocation_id=a.id)
        AND NOT EXISTS (SELECT 1 FROM referral_tree_rewards legacy WHERE legacy.allocation_id=a.id)
        AND NOT EXISTS (SELECT 1 FROM transaction_referral_rewards legacy WHERE legacy.allocation_id=a.id)
        AND NOT EXISTS (SELECT 1 FROM budget_surplus_entries legacy WHERE legacy.allocation_id=a.id AND legacy.bucket_key='referral')
        AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries legacy
          WHERE legacy.allocation_id=a.id AND legacy.component_key IN ('referral_tree','transaction_referral'))
    )
    OR (SELECT COUNT(*) FROM commission_referral_v3_policy_enrollments WHERE allocation_id=?)<>1
    OR (SELECT COUNT(*) FROM commission_referral_v3_evidence_snapshots WHERE allocation_id=?)<>1
  `;
  return db.prepare(sql).bind(
    input.guardId, input.actorId, input.orderId, input.merchantId, input.customerId,
    input.allocationId, input.enrollmentId, input.evidenceSnapshotId,
    input.allocationId, input.allocationId,
  ) as ReferralV3TerminalInvariantGuardStatement;
}
