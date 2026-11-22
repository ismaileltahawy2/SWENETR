-- Restore referral reserve reclassification accounting after the Budget Surplus
-- reversal migration. Reversals reduce net surplus while the append-only reserve
-- ledger continues to account for consumed and pending destination amounts.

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
   WHERE rc.allocation_id=NEW.allocation_id AND rc.destination_kind='budget_surplus'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM budget_surplus_entries d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
             WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'Budget Surplus referral amount exceeds unallocated referral share'); END;

DROP TRIGGER IF EXISTS trg_referral_tree_reward_aggregate_share_cap_insert;
CREATE TRIGGER trg_referral_tree_reward_aggregate_share_cap_insert
BEFORE INSERT ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id AND rc.destination_kind='referral_tree_reward'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM referral_tree_rewards d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
             WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_transaction_referral_reward_aggregate_share_cap_insert;
CREATE TRIGGER trg_transaction_referral_reward_aggregate_share_cap_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id AND rc.destination_kind='transaction_referral_reward'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM transaction_referral_rewards d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
             WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_referral_tree_reward_aggregate_share_cap_update;
CREATE TRIGGER trg_referral_tree_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,amount_minor ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r
             WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
             WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_transaction_referral_reward_aggregate_share_cap_update;
CREATE TRIGGER trg_transaction_referral_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,amount_minor ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r
             WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
             WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_referral_reserve_aggregate_share_cap_insert;
CREATE TRIGGER trg_referral_reserve_aggregate_share_cap_insert
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND COALESCE((
   SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
   FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
             WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_referral_reserve_aggregate_share_cap_update;
CREATE TRIGGER trg_referral_reserve_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,bucket_key,amount_minor ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND COALESCE((
   SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
   FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
 ),0)
 - CASE WHEN OLD.allocation_id=NEW.allocation_id AND OLD.bucket_key='referral'
   THEN COALESCE((SELECT b.gross_minor-b.consumed_minor+b.pending_minor
                  FROM commission_referral_reserve_balances b
                  WHERE b.reserve_id=OLD.id AND b.allocation_id=NEW.allocation_id),0)
   ELSE 0 END
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
             WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_commission_reserve_bucket_cap_insert;
CREATE TRIGGER trg_commission_reserve_bucket_cap_insert
BEFORE INSERT ON commission_reserves
WHEN (
  CASE WHEN NEW.bucket_key='referral'
    THEN COALESCE((SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
                   FROM commission_referral_reserve_balances b
                   WHERE b.allocation_id=NEW.allocation_id),0)
    ELSE COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr
                   WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key=NEW.bucket_key),0)
  END
)
 + CASE WHEN NEW.bucket_key='referral'
   THEN COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
                  WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
   ELSE 0 END
 + NEW.amount_minor
 > (SELECT CASE NEW.bucket_key WHEN 'referral' THEN referral_share_minor
          WHEN 'association' THEN association_pool_minor WHEN 'rounding' THEN project_share_minor
        END FROM commission_allocations WHERE id=NEW.allocation_id)
BEGIN SELECT RAISE(ABORT, 'commission reserves exceed the allocation bucket share'); END;

DROP TRIGGER IF EXISTS trg_commission_reserve_bucket_cap_update;
CREATE TRIGGER trg_commission_reserve_bucket_cap_update
BEFORE UPDATE OF allocation_id,bucket_key,amount_minor ON commission_reserves
WHEN (
  CASE WHEN NEW.bucket_key='referral'
    THEN COALESCE((SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
                   FROM commission_referral_reserve_balances b
                   WHERE b.allocation_id=NEW.allocation_id),0)
      - CASE WHEN OLD.allocation_id=NEW.allocation_id AND OLD.bucket_key='referral'
        THEN COALESCE((SELECT b.gross_minor-b.consumed_minor+b.pending_minor
                       FROM commission_referral_reserve_balances b
                       WHERE b.reserve_id=OLD.id AND b.allocation_id=NEW.allocation_id),0)
        ELSE 0 END
    ELSE COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr
                   WHERE cr.allocation_id=NEW.allocation_id
                     AND cr.bucket_key=NEW.bucket_key AND cr.id<>OLD.id),0)
  END
)
 + CASE WHEN NEW.bucket_key='referral'
   THEN COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
                  WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
   ELSE 0 END
 + NEW.amount_minor
 > (SELECT CASE NEW.bucket_key WHEN 'referral' THEN referral_share_minor
          WHEN 'association' THEN association_pool_minor WHEN 'rounding' THEN project_share_minor
        END FROM commission_allocations WHERE id=NEW.allocation_id)
BEGIN SELECT RAISE(ABORT, 'commission reserves exceed the allocation bucket share'); END;
