-- An enrollment is the V3 ownership boundary for a referral pool.
-- Legacy V2 settlement/reclassification/reward writers must not consume the pool
-- in the interval between atomic fulfillment enrollment and later V3 settlement.
DROP TRIGGER IF EXISTS trg_referral_v3_blocks_legacy_settlement_insert;
CREATE TRIGGER trg_referral_v3_blocks_legacy_settlement_insert
BEFORE INSERT ON commission_referral_settlements
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_policy_enrollments v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot enter the legacy V2 settlement ledger'); END;

DROP TRIGGER IF EXISTS trg_referral_v3_blocks_legacy_reclassification_insert;
CREATE TRIGGER trg_referral_v3_blocks_legacy_reclassification_insert
BEFORE INSERT ON commission_reserve_reclassifications
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_policy_enrollments v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot use legacy V2 reserve reclassification'); END;

DROP TRIGGER IF EXISTS trg_referral_v3_blocks_legacy_tree_reward_insert;
CREATE TRIGGER trg_referral_v3_blocks_legacy_tree_reward_insert
BEFORE INSERT ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_policy_enrollments v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot post a legacy V2 tree reward'); END;

DROP TRIGGER IF EXISTS trg_referral_v3_blocks_legacy_transaction_reward_insert;
CREATE TRIGGER trg_referral_v3_blocks_legacy_transaction_reward_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_policy_enrollments v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot post a legacy V2 transaction reward'); END;

DROP TRIGGER IF EXISTS trg_referral_v3_blocks_legacy_referral_surplus_insert;
CREATE TRIGGER trg_referral_v3_blocks_legacy_referral_surplus_insert
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='referral' AND EXISTS (
  SELECT 1 FROM commission_referral_v3_policy_enrollments v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot post legacy V2 referral surplus'); END;

DROP TRIGGER IF EXISTS trg_referral_v3_blocks_legacy_referral_tahawy_surplus_insert;
CREATE TRIGGER trg_referral_v3_blocks_legacy_referral_tahawy_surplus_insert
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN NEW.component_key IN ('referral_tree','transaction_referral') AND EXISTS (
  SELECT 1 FROM commission_referral_v3_policy_enrollments v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot post legacy V2 TAHAWY referral surplus'); END;

DROP TRIGGER IF EXISTS trg_referral_v3_locks_legacy_referral_reserve_update;
CREATE TRIGGER trg_referral_v3_locks_legacy_referral_reserve_update
BEFORE UPDATE ON commission_reserves
WHEN (OLD.bucket_key='referral' OR NEW.bucket_key='referral')
 AND (
  EXISTS (
    SELECT 1 FROM commission_referral_v3_policy_enrollments v3
    WHERE v3.allocation_id=OLD.allocation_id
  )
  OR EXISTS (
    SELECT 1 FROM commission_referral_v3_policy_enrollments v3
    WHERE v3.allocation_id=NEW.allocation_id
  )
 )
BEGIN SELECT RAISE(ABORT,'V3 enrollment keeps the legacy referral reserve locked'); END;

DROP TRIGGER IF EXISTS trg_referral_v3_locks_legacy_referral_reserve_delete;
CREATE TRIGGER trg_referral_v3_locks_legacy_referral_reserve_delete
BEFORE DELETE ON commission_reserves
WHEN OLD.bucket_key='referral'
 AND EXISTS (
  SELECT 1 FROM commission_referral_v3_policy_enrollments v3
  WHERE v3.allocation_id=OLD.allocation_id
 )
BEGIN SELECT RAISE(ABORT,'V3 enrollment keeps the legacy referral reserve append-only'); END;


-- The first exact held reserve may be inserted later in the same fulfillment batch
-- (after enrollment and order transition). Once it exists, or when the pool is zero,
-- no additional legacy referral reserve may be appended.
CREATE TRIGGER trg_referral_v3_enrollment_referral_reserve_insert_guard
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND EXISTS (
   SELECT 1 FROM commission_referral_v3_policy_enrollments v3
   WHERE v3.allocation_id=NEW.allocation_id
 )
 AND NOT EXISTS (
   SELECT 1 FROM commission_allocations a
   WHERE a.id=NEW.allocation_id
     AND a.referral_share_minor>0
     AND NEW.amount_minor=a.referral_share_minor
     AND NEW.reason='held_for_review'
     AND NEW.status='reserved'
     AND EXISTS (
       SELECT 1 FROM orders o WHERE o.id=a.order_id AND o.status='fulfilled'
     )
     AND NOT EXISTS (
       SELECT 1 FROM commission_reserves existing
       WHERE existing.allocation_id=a.id AND existing.bucket_key='referral'
     )
 )
BEGIN
  SELECT RAISE(ABORT,'V3 enrollment permits only one exact held referral reserve insertion');
END;


-- The V3 settlement ledger requires a reserve identity; zero minor-unit pools
-- remain on the existing V2 no-reserve path.
CREATE TRIGGER trg_referral_v3_enrollment_requires_positive_pool
BEFORE INSERT ON commission_referral_v3_policy_enrollments
WHEN NEW.vertical_source_pool_minor + NEW.horizontal_source_pool_minor <= 0
BEGIN
  SELECT RAISE(ABORT,'V3 enrollment requires a positive referral source pool');
END;


-- Recheck legacy materialization at the enrollment write boundary, not only in
-- the TypeScript preflight, so a competing V2 settlement cannot win a read/write race.
CREATE TRIGGER trg_referral_v3_enrollment_rejects_legacy_materialization
BEFORE INSERT ON commission_referral_v3_policy_enrollments
WHEN EXISTS (
  SELECT 1 FROM commission_referral_settlements x
  WHERE x.allocation_id=NEW.allocation_id
)
OR EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications x
  WHERE x.allocation_id=NEW.allocation_id
)
OR EXISTS (
  SELECT 1 FROM referral_tree_rewards x
  WHERE x.allocation_id=NEW.allocation_id
)
OR EXISTS (
  SELECT 1 FROM transaction_referral_rewards x
  WHERE x.allocation_id=NEW.allocation_id
)
OR EXISTS (
  SELECT 1 FROM budget_surplus_entries x
  WHERE x.allocation_id=NEW.allocation_id AND x.bucket_key='referral'
)
OR EXISTS (
  SELECT 1 FROM budget_surplus_tahawy_entries x
  WHERE x.allocation_id=NEW.allocation_id
    AND x.component_key IN ('referral_tree','transaction_referral')
)
BEGIN
  SELECT RAISE(ABORT,'V3 enrollment cannot take ownership of a legacy-materialized referral pool');
END;
