-- Link the independent TAHAWY hold to cash-backed mixed-unit V3 settlements.
-- The hold remains a separate append-only accounting reservation, not a payout.
ALTER TABLE commission_referral_v3_settlements
  ADD COLUMN tahawy_hold_id TEXT REFERENCES commission_referral_v3_tahawy_holds(id);

-- A TAHAWY hold may accompany a positive cash reserve or stand alone when the
-- minor-unit pool is zero. Cash-backed settlements must already have their exact
-- held cash reserve; TAHAWY is never represented by a cash reserve.
DROP TRIGGER IF EXISTS trg_referral_v3_tahawy_hold_insert_guard;
CREATE TRIGGER trg_referral_v3_tahawy_hold_insert_guard
BEFORE INSERT ON commission_referral_v3_tahawy_holds
WHEN NEW.id<>'referral-v3-tahawy-hold:' || NEW.allocation_id
  OR NEW.idempotency_key<>'referral-v3-tahawy-hold:' || NEW.allocation_id
  OR NEW.status<>'preparing' OR NEW.held_at IS NOT NULL
  OR NOT EXISTS (
    SELECT 1
    FROM commission_referral_v3_policy_enrollments e
    JOIN commission_referral_v3_evidence_snapshots s ON s.enrollment_id=e.id
    JOIN commission_allocations a ON a.id=e.allocation_id
    JOIN orders o ON o.id=e.order_id
    WHERE e.id=NEW.enrollment_id
      AND s.id=NEW.evidence_snapshot_id
      AND s.snapshot_sha256=NEW.evidence_snapshot_sha256
      AND e.allocation_id=NEW.allocation_id
      AND e.order_id=NEW.order_id
      AND e.policy_version=NEW.policy_version
      AND a.id=NEW.allocation_id
      AND a.order_id=NEW.order_id
      AND e.vertical_source_pool_tahawy=NEW.vertical_source_pool_tahawy
      AND e.horizontal_source_pool_tahawy=NEW.horizontal_source_pool_tahawy
      AND a.referral_tree_share_tahawy=NEW.vertical_source_pool_tahawy
      AND a.transaction_referral_share_tahawy=NEW.horizontal_source_pool_tahawy
      AND a.referral_tree_share_minor=e.vertical_source_pool_minor
      AND a.transaction_referral_share_minor=e.horizontal_source_pool_minor
      AND a.referral_share_minor=e.vertical_source_pool_minor+e.horizontal_source_pool_minor
      AND o.status='fulfilled'
      AND (
        e.vertical_source_pool_minor+e.horizontal_source_pool_minor=0
        OR EXISTS (
          SELECT 1 FROM commission_reserves r
          WHERE r.allocation_id=NEW.allocation_id
            AND r.bucket_key='referral'
            AND r.reason='held_for_review'
            AND r.status='reserved'
            AND r.amount_minor=e.vertical_source_pool_minor+e.horizontal_source_pool_minor
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM commission_referral_settlements x WHERE x.allocation_id=NEW.allocation_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM commission_reserve_reclassifications x WHERE x.allocation_id=NEW.allocation_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM referral_tree_rewards x WHERE x.allocation_id=NEW.allocation_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM transaction_referral_rewards x WHERE x.allocation_id=NEW.allocation_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM budget_surplus_entries x
        WHERE x.allocation_id=NEW.allocation_id AND x.bucket_key='referral'
      )
      AND NOT EXISTS (
        SELECT 1 FROM budget_surplus_tahawy_entries x
        WHERE x.allocation_id=NEW.allocation_id
          AND x.component_key IN ('referral_tree','transaction_referral')
      )
  )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY hold must bind the exact V3 source pools, fulfilled order, evidence snapshot, and any required cash reserve');
END;

CREATE TRIGGER trg_referral_v3_settlement_requires_tahawy_hold
BEFORE INSERT ON commission_referral_v3_settlements
WHEN (
  (NEW.vertical_source_pool_tahawy<>'0' OR NEW.horizontal_source_pool_tahawy<>'0')
  AND NOT EXISTS (
    SELECT 1 FROM commission_referral_v3_tahawy_holds h
    WHERE h.id=NEW.tahawy_hold_id
      AND h.status='held'
      AND h.enrollment_id=NEW.enrollment_id
      AND h.evidence_snapshot_id=NEW.evidence_snapshot_id
      AND h.allocation_id=NEW.allocation_id
      AND h.order_id=NEW.order_id
      AND h.policy_version=NEW.policy_version
      AND h.vertical_source_pool_tahawy=NEW.vertical_source_pool_tahawy
      AND h.horizontal_source_pool_tahawy=NEW.horizontal_source_pool_tahawy
  )
)
OR (
  NEW.vertical_source_pool_tahawy='0'
  AND NEW.horizontal_source_pool_tahawy='0'
  AND NEW.tahawy_hold_id IS NOT NULL
)
OR COALESCE(json_type(NEW.plan_json,'$.tahawyHoldId'),'missing')
  <> CASE WHEN NEW.tahawy_hold_id IS NULL THEN 'null' ELSE 'text' END
OR json_extract(NEW.plan_json,'$.tahawyHoldId') IS NOT NEW.tahawy_hold_id
BEGIN
  SELECT RAISE(ABORT,'V3 settlement must reference the exact held TAHAWY source pools when TAHAWY is positive');
END;

CREATE TRIGGER trg_referral_v3_settlement_tahawy_hold_reference_immutable
BEFORE UPDATE ON commission_referral_v3_settlements
WHEN NEW.tahawy_hold_id IS NOT OLD.tahawy_hold_id
BEGIN
  SELECT RAISE(ABORT,'V3 settlement TAHAWY hold reference is immutable');
END;
