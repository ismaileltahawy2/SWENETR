-- Reconcile linked Budget Surplus reversals back into the originating commission pools.
-- Cash minor units are safely bounded by the existing safe-integer guard; TAHAWY
-- remains arbitrary-precision decimal text and is compared without numeric casts.

CREATE VIEW IF NOT EXISTS budget_surplus_cash_net_by_allocation_bucket AS
SELECT s.allocation_id,s.bucket_key,s.currency,
       SUM(s.amount_minor-COALESCE((
         SELECT SUM(CAST(r.amount_text AS INTEGER))
         FROM budget_surplus_correction_reversal_entries r
         JOIN budget_surplus_correction_cases c ON c.id=r.case_id
         WHERE c.source_kind='cash_minor' AND c.source_entry_id=s.id
           AND c.allocation_id=s.allocation_id AND c.component_key=s.bucket_key
       ),0)) AS amount_minor
FROM budget_surplus_entries s
GROUP BY s.allocation_id,s.bucket_key,s.currency;

DROP TRIGGER IF EXISTS trg_budget_surplus_referral_cap;
CREATE TRIGGER trg_budget_surplus_referral_cap
BEFORE INSERT ON budget_surplus_entries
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
   SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
   WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'
 ),0)
 + NEW.amount_minor
 > COALESCE((
   SELECT a.referral_share_minor FROM commission_allocations a
   WHERE a.id=NEW.allocation_id
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus referral amount exceeds unallocated referral share');
END;

DROP TRIGGER IF EXISTS trg_budget_surplus_association_cap;
CREATE TRIGGER trg_budget_surplus_association_cap
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='association'
 AND COALESCE((
   SELECT SUM(r.amount_minor) FROM association_pool_rewards r
   WHERE r.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((
   SELECT SUM(cr.amount_minor) FROM commission_reserves cr
   WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association'
 ),0)
 + COALESCE((
   SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs
   WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'
 ),0)
 + NEW.amount_minor
 > COALESCE((
   SELECT a.association_pool_minor FROM commission_allocations a
   WHERE a.id=NEW.allocation_id
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus Association amount exceeds remaining Association pool');
END;

DROP TRIGGER IF EXISTS trg_association_reward_pool_cap;
CREATE TRIGGER trg_association_reward_pool_cap
BEFORE INSERT ON association_pool_rewards
WHEN COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'),0)
 + NEW.amount_minor > COALESCE((SELECT a.association_pool_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'association reward exceeds remaining association pool'); END;

DROP TRIGGER IF EXISTS trg_association_reward_pool_cap_update;
CREATE TRIGGER trg_association_reward_pool_cap_update
BEFORE UPDATE OF allocation_id, amount_minor ON association_pool_rewards
WHEN COALESCE((
  SELECT SUM(r.amount_minor)
  FROM association_pool_rewards r
  WHERE r.allocation_id = NEW.allocation_id
    AND r.id <> OLD.id
), 0)
+ COALESCE((
  SELECT SUM(cr.amount_minor)
  FROM commission_reserves cr
  WHERE cr.allocation_id = NEW.allocation_id
    AND cr.bucket_key = 'association'
), 0)
+ COALESCE((
  SELECT SUM(bs.amount_minor)
  FROM budget_surplus_cash_net_by_allocation_bucket bs
  WHERE bs.allocation_id = NEW.allocation_id
    AND bs.bucket_key = 'association'
), 0)
+ NEW.amount_minor
> COALESCE((
  SELECT a.association_pool_minor
  FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
), -1)
BEGIN
  SELECT RAISE(ABORT, 'association reward exceeds remaining association pool');
END;

DROP TRIGGER IF EXISTS trg_association_reserve_pool_cap;
CREATE TRIGGER trg_association_reserve_pool_cap
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key='association'
 AND COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'),0)
 + NEW.amount_minor > COALESCE((SELECT a.association_pool_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'association reserve exceeds remaining association pool'); END;

DROP TRIGGER IF EXISTS trg_association_reserve_pool_cap_update;
CREATE TRIGGER trg_association_reserve_pool_cap_update
BEFORE UPDATE OF allocation_id,bucket_key,amount_minor ON commission_reserves
WHEN NEW.bucket_key='association'
 AND COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association' AND cr.id<>OLD.id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'),0)
 + NEW.amount_minor > COALESCE((SELECT a.association_pool_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'association reserve exceeds remaining association pool'); END;

DROP TRIGGER IF EXISTS trg_commission_reserve_bucket_cap_insert;
CREATE TRIGGER trg_commission_reserve_bucket_cap_insert
BEFORE INSERT ON commission_reserves
WHEN COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id=NEW.allocation_id AND bucket_key=NEW.bucket_key),0)
 + CASE WHEN NEW.bucket_key='referral' THEN COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0) ELSE 0 END
 + NEW.amount_minor > (SELECT CASE NEW.bucket_key WHEN 'referral' THEN referral_share_minor WHEN 'association' THEN association_pool_minor WHEN 'rounding' THEN project_share_minor END FROM commission_allocations WHERE id=NEW.allocation_id)
BEGIN SELECT RAISE(ABORT, 'commission reserves exceed the allocation bucket share'); END;

DROP TRIGGER IF EXISTS trg_commission_reserve_bucket_cap_update;
CREATE TRIGGER trg_commission_reserve_bucket_cap_update
BEFORE UPDATE OF allocation_id,bucket_key,amount_minor ON commission_reserves
WHEN COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id=NEW.allocation_id AND bucket_key=NEW.bucket_key AND id<>OLD.id),0)
 + CASE WHEN NEW.bucket_key='referral' THEN COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0) ELSE 0 END
 + NEW.amount_minor > (SELECT CASE NEW.bucket_key WHEN 'referral' THEN referral_share_minor WHEN 'association' THEN association_pool_minor WHEN 'rounding' THEN project_share_minor END FROM commission_allocations WHERE id=NEW.allocation_id)
BEGIN SELECT RAISE(ABORT, 'commission reserves exceed the allocation bucket share'); END;

DROP TRIGGER IF EXISTS trg_referral_tree_reward_aggregate_share_cap_insert;
CREATE TRIGGER trg_referral_tree_reward_aggregate_share_cap_insert
BEFORE INSERT ON referral_tree_rewards
WHEN COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_transaction_referral_reward_aggregate_share_cap_insert;
CREATE TRIGGER trg_transaction_referral_reward_aggregate_share_cap_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_referral_tree_reward_aggregate_share_cap_update;
CREATE TRIGGER trg_referral_tree_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,amount_minor ON referral_tree_rewards
WHEN COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_transaction_referral_reward_aggregate_share_cap_update;
CREATE TRIGGER trg_transaction_referral_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,amount_minor ON transaction_referral_rewards
WHEN COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_referral_reserve_aggregate_share_cap_insert;
CREATE TRIGGER trg_referral_reserve_aggregate_share_cap_insert
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

DROP TRIGGER IF EXISTS trg_referral_reserve_aggregate_share_cap_update;
CREATE TRIGGER trg_referral_reserve_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,bucket_key,amount_minor ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral' AND cr.id<>OLD.id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_cash_net_by_allocation_bucket bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

-- TAHAWY pool conservation: compare (rewards + original surplus) against
-- (allocation pool + approved linked reversals). Both sides are summed with
-- digit-by-digit decimal arithmetic, never SQLite INTEGER/REAL conversion.
DROP TRIGGER IF EXISTS trg_association_reward_tahawy_aggregate_pool_cap;
CREATE TRIGGER trg_association_reward_tahawy_aggregate_pool_cap
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
 SELECT 1 FROM commission_allocations a
 WHERE a.id=NEW.allocation_id AND a.association_share_tahawy IS NOT NULL
 AND (
  WITH RECURSIVE
  items AS (
   SELECT side,row_number() OVER(PARTITION BY side ORDER BY source_type,source_id) AS rn,amount
   FROM (
    SELECT 1 AS side,1 AS source_type,id AS source_id,amount_tahawy AS amount
      FROM association_reward_tahawy WHERE allocation_id=NEW.allocation_id
    UNION ALL SELECT 1,1,NEW.id,NEW.amount_tahawy
    UNION ALL SELECT 1,2,id,amount_tahawy FROM budget_surplus_tahawy_entries
      WHERE allocation_id=NEW.allocation_id AND component_key='association'
    UNION ALL SELECT 2,0,'allocation-pool',a.association_share_tahawy
    UNION ALL SELECT 2,1,r.id,r.amount_text FROM budget_surplus_correction_reversal_entries r
      JOIN budget_surplus_correction_cases c ON c.id=r.case_id
      JOIN budget_surplus_correction_approvals approval ON approval.case_id=c.id
      JOIN budget_surplus_correction_events reversed
        ON reversed.case_id=c.id AND reversed.event_type='reversed'
       AND reversed.actor_user_id=approval.approver_user_id
        WHERE c.source_kind='tahawy' AND c.allocation_id=NEW.allocation_id
        AND c.component_key='association' AND r.source_kind='tahawy'
        AND r.source_entry_id=c.source_entry_id AND r.amount_text=c.correction_amount_text
  )
  ),
  sum_state(side,rn,digit_pos,sum_text,carry,partial_text) AS (
   SELECT side,1,1,'0',0,'' FROM (SELECT DISTINCT side FROM items)
   UNION ALL
   SELECT s.side,
    CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN s.rn+1 ELSE s.rn END,
    CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN 1 ELSE s.digit_pos+1 END,
    CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN s.partial_text ELSE s.sum_text END,
    CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN 0 ELSE (
      CAST(CASE WHEN s.digit_pos<=length(s.sum_text) THEN substr(s.sum_text,length(s.sum_text)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
      + CAST(CASE WHEN s.digit_pos<=length(i.amount) THEN substr(i.amount,length(i.amount)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
      + s.carry)/10 END,
    CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN '' ELSE CAST((
      CAST(CASE WHEN s.digit_pos<=length(s.sum_text) THEN substr(s.sum_text,length(s.sum_text)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
      + CAST(CASE WHEN s.digit_pos<=length(i.amount) THEN substr(i.amount,length(i.amount)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
      + s.carry)%10 AS TEXT)||s.partial_text END
   FROM sum_state s JOIN items i ON i.side=s.side AND i.rn=s.rn
  ),
  totals AS (
   SELECT side,sum_text FROM sum_state st
   WHERE rn=(SELECT count(*)+1 FROM items i WHERE i.side=st.side)
     AND digit_pos=1 AND carry=0 AND partial_text=''
  )
  SELECT 1 FROM totals used JOIN totals available ON used.side=1 AND available.side=2
  WHERE length(used.sum_text)>length(available.sum_text)
     OR (length(used.sum_text)=length(available.sum_text) AND used.sum_text>available.sum_text)
 )
)
BEGIN SELECT RAISE(ABORT,'TAHAWY Association rewards and net surplus exceed the remaining allocation pool'); END;

DROP TRIGGER IF EXISTS trg_budget_surplus_tahawy_association_pool_cap;
CREATE TRIGGER trg_budget_surplus_tahawy_association_pool_cap
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN NEW.component_key='association'
 AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=NEW.allocation_id AND a.association_share_tahawy IS NOT NULL
  AND (
   WITH RECURSIVE
   items AS (
    SELECT side,row_number() OVER(PARTITION BY side ORDER BY source_type,source_id) AS rn,amount
    FROM (
     SELECT 1 AS side,1 AS source_type,id AS source_id,amount_tahawy AS amount
       FROM association_reward_tahawy WHERE allocation_id=NEW.allocation_id
     UNION ALL SELECT 1,2,id,amount_tahawy FROM budget_surplus_tahawy_entries
       WHERE allocation_id=NEW.allocation_id AND component_key='association'
     UNION ALL SELECT 1,2,NEW.id,NEW.amount_tahawy
     UNION ALL SELECT 2,0,'allocation-pool',a.association_share_tahawy
     UNION ALL SELECT 2,1,r.id,r.amount_text FROM budget_surplus_correction_reversal_entries r
       JOIN budget_surplus_correction_cases c ON c.id=r.case_id
       JOIN budget_surplus_correction_approvals approval ON approval.case_id=c.id
       JOIN budget_surplus_correction_events reversed
         ON reversed.case_id=c.id AND reversed.event_type='reversed'
        AND reversed.actor_user_id=approval.approver_user_id
         WHERE c.source_kind='tahawy' AND c.allocation_id=NEW.allocation_id
         AND c.component_key='association' AND r.source_kind='tahawy'
         AND r.source_entry_id=c.source_entry_id AND r.amount_text=c.correction_amount_text
    )
   ),
   sum_state(side,rn,digit_pos,sum_text,carry,partial_text) AS (
    SELECT side,1,1,'0',0,'' FROM (SELECT DISTINCT side FROM items)
    UNION ALL
    SELECT s.side,
     CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN s.rn+1 ELSE s.rn END,
     CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN 1 ELSE s.digit_pos+1 END,
     CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN s.partial_text ELSE s.sum_text END,
     CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN 0 ELSE (
       CAST(CASE WHEN s.digit_pos<=length(s.sum_text) THEN substr(s.sum_text,length(s.sum_text)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
       + CAST(CASE WHEN s.digit_pos<=length(i.amount) THEN substr(i.amount,length(i.amount)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
       + s.carry)/10 END,
     CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN '' ELSE CAST((
       CAST(CASE WHEN s.digit_pos<=length(s.sum_text) THEN substr(s.sum_text,length(s.sum_text)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
       + CAST(CASE WHEN s.digit_pos<=length(i.amount) THEN substr(i.amount,length(i.amount)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
       + s.carry)%10 AS TEXT)||s.partial_text END
    FROM sum_state s JOIN items i ON i.side=s.side AND i.rn=s.rn
   ),
   totals AS (
    SELECT side,sum_text FROM sum_state st
    WHERE rn=(SELECT count(*)+1 FROM items i WHERE i.side=st.side)
      AND digit_pos=1 AND carry=0 AND partial_text=''
   )
   SELECT 1 FROM totals used JOIN totals available ON used.side=1 AND available.side=2
   WHERE length(used.sum_text)>length(available.sum_text)
      OR (length(used.sum_text)=length(available.sum_text) AND used.sum_text>available.sum_text)
  )
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY Association rewards and net surplus exceed the remaining allocation pool'); END;
