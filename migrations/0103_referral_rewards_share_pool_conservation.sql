-- Referral tree rewards, transaction-referral rewards, referral reserves, and
-- referral Budget Surplus entries all consume the same aggregate referral share.
-- Component caps alone are insufficient: independently valid 20% rewards and a
-- valid 40% reserve could otherwise be recorded against the same 40% allocation.
CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_aggregate_share_cap_insert
BEFORE INSERT ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(r.amount_minor) FROM referral_tree_rewards r
  WHERE r.allocation_id=NEW.allocation_id
),0)
+ COALESCE((
  SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r
  WHERE r.allocation_id=NEW.allocation_id
),0)
+ COALESCE((
  SELECT SUM(cr.amount_minor) FROM commission_reserves cr
  WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'
),0)
+ COALESCE((
  SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs
  WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'
),0)
+ NEW.amount_minor
> COALESCE((
  SELECT a.referral_share_minor FROM commission_allocations a
  WHERE a.id=NEW.allocation_id
),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_aggregate_share_cap_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(r.amount_minor) FROM referral_tree_rewards r
  WHERE r.allocation_id=NEW.allocation_id
),0)
+ COALESCE((
  SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r
  WHERE r.allocation_id=NEW.allocation_id
),0)
+ COALESCE((
  SELECT SUM(cr.amount_minor) FROM commission_reserves cr
  WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'
),0)
+ COALESCE((
  SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs
  WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'
),0)
+ NEW.amount_minor
> COALESCE((
  SELECT a.referral_share_minor FROM commission_allocations a
  WHERE a.id=NEW.allocation_id
),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_tree_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id, amount_minor ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(r.amount_minor) FROM referral_tree_rewards r
  WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id
),0)
+ COALESCE((
  SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r
  WHERE r.allocation_id=NEW.allocation_id
),0)
+ COALESCE((
  SELECT SUM(cr.amount_minor) FROM commission_reserves cr
  WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'
),0)
+ COALESCE((
  SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs
  WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'
),0)
+ NEW.amount_minor
> COALESCE((
  SELECT a.referral_share_minor FROM commission_allocations a
  WHERE a.id=NEW.allocation_id
),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id, amount_minor ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(r.amount_minor) FROM referral_tree_rewards r
  WHERE r.allocation_id=NEW.allocation_id
),0)
+ COALESCE((
  SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r
  WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id
),0)
+ COALESCE((
  SELECT SUM(cr.amount_minor) FROM commission_reserves cr
  WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'
),0)
+ COALESCE((
  SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs
  WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'
),0)
+ NEW.amount_minor
> COALESCE((
  SELECT a.referral_share_minor FROM commission_allocations a
  WHERE a.id=NEW.allocation_id
),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

-- The reverse write path must obey the same shared-pool invariant: a reserve
-- cannot be inserted or enlarged after referral rewards have consumed the share.
CREATE TRIGGER IF NOT EXISTS trg_referral_reserve_aggregate_share_cap_insert
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND COALESCE((
   SELECT SUM(r.amount_minor) FROM referral_tree_rewards r
   WHERE r.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((
   SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r
   WHERE r.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((
   SELECT SUM(cr.amount_minor) FROM commission_reserves cr
   WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'
 ),0)
 + COALESCE((
   SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs
   WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'
 ),0)
 + NEW.amount_minor
 > COALESCE((
   SELECT a.referral_share_minor FROM commission_allocations a
   WHERE a.id=NEW.allocation_id
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER IF NOT EXISTS trg_referral_reserve_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id, bucket_key, amount_minor ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND COALESCE((
   SELECT SUM(r.amount_minor) FROM referral_tree_rewards r
   WHERE r.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((
   SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r
   WHERE r.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((
   SELECT SUM(cr.amount_minor) FROM commission_reserves cr
   WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral' AND cr.id<>OLD.id
 ),0)
 + COALESCE((
   SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs
   WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'
 ),0)
 + NEW.amount_minor
 > COALESCE((
   SELECT a.referral_share_minor FROM commission_allocations a
   WHERE a.id=NEW.allocation_id
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;
