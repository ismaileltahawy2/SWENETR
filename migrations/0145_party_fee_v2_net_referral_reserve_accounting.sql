-- Phase 2I: net referral reserve accounting for v2 destination reclassification.
-- A held reserve remains in the pool until an exact destination row is inserted.
-- Predeclared reclassification amounts remain held/pending; once their destination
-- exists, that destination replaces the pending amount without double-counting.

CREATE VIEW commission_referral_reserve_balances_v2 AS
SELECT
  cr.id AS reserve_id,
  cr.allocation_id,
  cr.amount_minor AS gross_minor,
  COALESCE((
    SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications_v2 rc
    WHERE rc.reserve_id=cr.id
  ),0) AS consumed_minor,
  COALESCE((
    SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications_v2 rc
    WHERE rc.reserve_id=cr.id
      AND NOT (
        (rc.destination_kind='referral_tree_reward' AND EXISTS (
          SELECT 1 FROM referral_tree_rewards_v2 d WHERE d.id=rc.destination_id
        ))
        OR (rc.destination_kind='transaction_referral_reward' AND EXISTS (
          SELECT 1 FROM transaction_referral_rewards_v2 d WHERE d.id=rc.destination_id
        ))
        OR (rc.destination_kind='budget_surplus' AND EXISTS (
          SELECT 1 FROM budget_surplus_entries_v2 d WHERE d.id=rc.destination_id
        ))
      )
  ),0) AS pending_minor
FROM commission_reserves_v2 cr
WHERE cr.bucket_key='referral';

CREATE TRIGGER trg_referral_tree_rewards_v2_requires_reclassification
BEFORE INSERT ON referral_tree_rewards_v2
WHEN EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  JOIN commission_reserves_v2 cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id AND a.referral_share_minor=cr.amount_minor
    AND cr.reason='held_for_review' AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications_v2 rc
  JOIN commission_referral_settlements_v2 s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='referral_tree_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='referral_tree'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN SELECT RAISE(ABORT, 'held v2 referral tree reward requires an exact reserve reclassification'); END;

CREATE TRIGGER trg_transaction_referral_rewards_v2_requires_reclassification
BEFORE INSERT ON transaction_referral_rewards_v2
WHEN EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  JOIN commission_reserves_v2 cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id AND a.referral_share_minor=cr.amount_minor
    AND cr.reason='held_for_review' AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications_v2 rc
  JOIN commission_referral_settlements_v2 s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='transaction_referral_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='transaction_referral'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN SELECT RAISE(ABORT, 'held v2 transaction referral reward requires an exact reserve reclassification'); END;

CREATE TRIGGER trg_budget_surplus_entries_v2_referral_requires_reclassification
BEFORE INSERT ON budget_surplus_entries_v2
WHEN NEW.bucket_key='referral'
 AND EXISTS (
  SELECT 1 FROM commission_allocations_v2 a
  JOIN commission_reserves_v2 cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id AND a.referral_share_minor=cr.amount_minor
    AND cr.reason='held_for_review' AND cr.status='reserved'
 )
 AND COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications_v2 rc
   JOIN commission_referral_settlements_v2 s ON s.id=rc.settlement_id AND s.status='preparing'
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='budget_surplus'
     AND rc.destination_id=NEW.id
     AND rc.currency=NEW.currency
 ),0)<>NEW.amount_minor
BEGIN SELECT RAISE(ABORT, 'held v2 referral surplus requires exact reserve reclassification'); END;

DROP TRIGGER trg_referral_tree_rewards_v2_component_cap;
CREATE TRIGGER trg_referral_tree_rewards_v2_component_cap
BEFORE INSERT ON referral_tree_rewards_v2
WHEN
  COALESCE((
    SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
    FROM commission_referral_reserve_balances_v2 b WHERE b.allocation_id=NEW.allocation_id
  ),0)
  - COALESCE((
    SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications_v2 rc
    WHERE rc.allocation_id=NEW.allocation_id AND rc.destination_kind='referral_tree_reward'
      AND rc.destination_id=NEW.id
      AND NOT EXISTS (SELECT 1 FROM referral_tree_rewards_v2 d WHERE d.id=rc.destination_id)
  ),0)
  + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
  + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
  OR
  COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + NEW.amount_minor > COALESCE((SELECT referral_tree_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'v2 referral tree rewards exceed net aggregate or tree component'); END;

DROP TRIGGER trg_transaction_referral_rewards_v2_component_cap;
CREATE TRIGGER trg_transaction_referral_rewards_v2_component_cap
BEFORE INSERT ON transaction_referral_rewards_v2
WHEN
  COALESCE((
    SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
    FROM commission_referral_reserve_balances_v2 b WHERE b.allocation_id=NEW.allocation_id
  ),0)
  - COALESCE((
    SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications_v2 rc
    WHERE rc.allocation_id=NEW.allocation_id AND rc.destination_kind='transaction_referral_reward'
      AND rc.destination_id=NEW.id
      AND NOT EXISTS (SELECT 1 FROM transaction_referral_rewards_v2 d WHERE d.id=rc.destination_id)
  ),0)
  + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
  + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
  OR
  COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
  + NEW.amount_minor > COALESCE((SELECT transaction_referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'v2 transaction referral rewards exceed net aggregate or transaction component'); END;

DROP TRIGGER trg_commission_reserves_v2_pool_cap;
CREATE TRIGGER trg_commission_reserves_v2_pool_cap
BEFORE INSERT ON commission_reserves_v2
WHEN
  (NEW.bucket_key='referral' AND
    COALESCE((SELECT SUM(gross_minor-consumed_minor+pending_minor) FROM commission_referral_reserve_balances_v2 WHERE allocation_id=NEW.allocation_id),0)
    + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
    + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
    + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
    + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
  OR
  (NEW.bucket_key='association' AND
    COALESCE((SELECT SUM(amount_minor) FROM association_pool_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
    + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
    + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
    + NEW.amount_minor > COALESCE((SELECT association_pool_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
  OR
  (NEW.bucket_key='rounding' AND
    COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='rounding'),0)
    + NEW.amount_minor > COALESCE((SELECT project_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
BEGIN SELECT RAISE(ABORT, 'v2 reserve exceeds its net allocation component pool'); END;

DROP TRIGGER trg_budget_surplus_entries_v2_pool_cap;
CREATE TRIGGER trg_budget_surplus_entries_v2_pool_cap
BEFORE INSERT ON budget_surplus_entries_v2
WHEN
  (NEW.bucket_key='referral' AND
    COALESCE((SELECT SUM(gross_minor-consumed_minor+pending_minor) FROM commission_referral_reserve_balances_v2 WHERE allocation_id=NEW.allocation_id),0)
    - COALESCE((SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications_v2 rc
      WHERE rc.allocation_id=NEW.allocation_id AND rc.destination_kind='budget_surplus'
        AND rc.destination_id=NEW.id
        AND NOT EXISTS (SELECT 1 FROM budget_surplus_entries_v2 d WHERE d.id=rc.destination_id)),0)
    + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
    + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
    + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
    + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
  OR
  (NEW.bucket_key='association' AND
    COALESCE((SELECT SUM(amount_minor) FROM association_pool_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
    + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
    + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
    + NEW.amount_minor > COALESCE((SELECT association_pool_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
  OR
  (NEW.bucket_key='other' AND
    COALESCE((SELECT SUM(amount_minor) FROM commission_reserves_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='rounding'),0)
    + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='other'),0)
    + NEW.amount_minor > COALESCE((SELECT project_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1))
BEGIN SELECT RAISE(ABORT, 'v2 Budget Surplus entry exceeds its net allocation component pool'); END;

DROP TRIGGER trg_commission_reserves_v2_referral_reward_cap;
CREATE TRIGGER trg_commission_reserves_v2_referral_reward_cap
BEFORE INSERT ON commission_reserves_v2
WHEN NEW.bucket_key='referral'
 AND COALESCE((SELECT SUM(gross_minor-consumed_minor+pending_minor) FROM commission_referral_reserve_balances_v2 WHERE allocation_id=NEW.allocation_id),0)
   + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
   + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
   + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
   + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'v2 referral rewards and reserves exceed net aggregate referral share'); END;

DROP TRIGGER trg_budget_surplus_entries_v2_referral_reward_cap;
CREATE TRIGGER trg_budget_surplus_entries_v2_referral_reward_cap
BEFORE INSERT ON budget_surplus_entries_v2
WHEN NEW.bucket_key='referral'
 AND COALESCE((SELECT SUM(gross_minor-consumed_minor+pending_minor) FROM commission_referral_reserve_balances_v2 WHERE allocation_id=NEW.allocation_id),0)
   - COALESCE((SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications_v2 rc
     WHERE rc.allocation_id=NEW.allocation_id AND rc.destination_kind='budget_surplus'
       AND rc.destination_id=NEW.id
       AND NOT EXISTS (SELECT 1 FROM budget_surplus_entries_v2 d WHERE d.id=rc.destination_id)),0)
   + COALESCE((SELECT SUM(amount_minor) FROM referral_tree_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
   + COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards_v2 WHERE allocation_id=NEW.allocation_id),0)
   + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries_v2 WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
   + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations_v2 WHERE id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'v2 Budget Surplus exceeds net referral share'); END;

CREATE TRIGGER trg_commission_referral_settlements_v2_net_reserve_zero
BEFORE UPDATE OF status ON commission_referral_settlements_v2
WHEN OLD.status='preparing' AND NEW.status='committed'
 AND NOT EXISTS (
  SELECT 1 FROM commission_referral_reserve_balances_v2 b
  WHERE b.reserve_id=NEW.reserve_id
    AND b.consumed_minor=b.gross_minor
    AND b.pending_minor=0
 )
BEGIN
  SELECT RAISE(ABORT, 'v2 referral settlement must fully consume its reserve into committed destinations');
END;
