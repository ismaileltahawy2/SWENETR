-- Net referral-pool accounting for the append-only reserve reclassification ledger.
-- Pending reclassifications remain accounted as held; once their exact destination is
-- inserted, the destination row replaces that pending amount in the shared 40% pool.
CREATE VIEW commission_referral_reserve_balances AS
SELECT
  cr.id AS reserve_id,
  cr.allocation_id,
  cr.amount_minor AS gross_minor,
  COALESCE((
    SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
    WHERE rc.reserve_id=cr.id
  ),0) AS consumed_minor,
  COALESCE((
    SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
    WHERE rc.reserve_id=cr.id
      AND NOT (
        (rc.destination_kind='referral_tree_reward' AND EXISTS (
          SELECT 1 FROM referral_tree_rewards d WHERE d.id=rc.destination_id
        ))
        OR (rc.destination_kind='transaction_referral_reward' AND EXISTS (
          SELECT 1 FROM transaction_referral_rewards d WHERE d.id=rc.destination_id
        ))
        OR (rc.destination_kind='budget_surplus' AND EXISTS (
          SELECT 1 FROM budget_surplus_entries d WHERE d.id=rc.destination_id
        ))
      )
  ),0) AS pending_minor
FROM commission_reserves cr
WHERE cr.bucket_key='referral';

-- With a full v2 reserve present, a reward may only replace an exact, predeclared
-- reclassification row. Legacy/no-reserve rows keep their existing fail-closed caps.
CREATE TRIGGER trg_referral_tree_reward_requires_reclassification
BEFORE INSERT ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='referral_tree_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='referral_tree'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'held v2 referral tree reward requires an exact reserve reclassification');
END;

CREATE TRIGGER trg_transaction_referral_reward_requires_reclassification
BEFORE INSERT ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='transaction_referral_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='transaction_referral'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'held v2 transaction referral reward requires an exact reserve reclassification');
END;

CREATE TRIGGER trg_budget_surplus_referral_requires_reclassification
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='referral'
 AND EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
 )
 AND COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='budget_surplus'
     AND rc.destination_id=NEW.id
     AND rc.currency=NEW.currency
 ),0)<>NEW.amount_minor
BEGIN
  SELECT RAISE(ABORT, 'held v2 referral surplus requires exact reserve reclassification');
END;

DROP TRIGGER IF EXISTS trg_referral_tree_reward_aggregate_share_cap_insert;
CREATE TRIGGER trg_referral_tree_reward_aggregate_share_cap_insert
BEFORE INSERT ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='referral_tree_reward'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM referral_tree_rewards d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

DROP TRIGGER IF EXISTS trg_transaction_referral_reward_aggregate_share_cap_insert;
CREATE TRIGGER trg_transaction_referral_reward_aggregate_share_cap_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='transaction_referral_reward'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM transaction_referral_rewards d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

DROP TRIGGER IF EXISTS trg_referral_tree_reward_aggregate_share_cap_update;
CREATE TRIGGER trg_referral_tree_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,amount_minor ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

DROP TRIGGER IF EXISTS trg_transaction_referral_reward_aggregate_share_cap_update;
CREATE TRIGGER trg_transaction_referral_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,amount_minor ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

DROP TRIGGER IF EXISTS trg_budget_surplus_referral_cap;
CREATE TRIGGER trg_budget_surplus_referral_cap
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='referral'
 AND COALESCE((
   SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
   FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
 ),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='budget_surplus'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM budget_surplus_entries d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus referral amount exceeds unallocated referral share');
END;
