-- Only terminally completed correction cases reduce net Budget Surplus.
-- An approved event and reversal row without the final reversed event are not
-- yet recognized as a completed correction by any pool cap or net balance.
DROP VIEW IF EXISTS budget_surplus_cash_net_by_allocation_bucket;
CREATE VIEW budget_surplus_cash_net_by_allocation_bucket AS
SELECT s.allocation_id,s.bucket_key,s.currency,
       SUM(s.amount_minor-COALESCE((
         SELECT SUM(CAST(r.amount_text AS INTEGER))
         FROM budget_surplus_correction_reversal_entries r
         JOIN budget_surplus_correction_cases c ON c.id=r.case_id
         AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id
         AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key
         AND r.currency=c.currency AND r.amount_text=c.correction_amount_text
         JOIN budget_surplus_correction_approvals a ON a.case_id=c.id
         JOIN budget_surplus_correction_events e ON e.case_id=c.id
           AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id
         WHERE c.source_kind='cash_minor' AND c.source_entry_id=s.id
           AND c.allocation_id=s.allocation_id AND c.component_key=s.bucket_key
           AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id
           AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key
           AND r.currency=c.currency AND r.amount_text=c.correction_amount_text
       ),0)) AS amount_minor
FROM budget_surplus_entries s
GROUP BY s.allocation_id,s.bucket_key,s.currency;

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
         AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id
         AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key
         AND r.currency=c.currency AND r.amount_text=c.correction_amount_text
         JOIN budget_surplus_correction_approvals a ON a.case_id=c.id
         JOIN budget_surplus_correction_events e ON e.case_id=c.id
           AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id
      WHERE c.source_kind='tahawy' AND c.allocation_id=NEW.allocation_id
        AND c.component_key='association' AND r.source_kind='tahawy'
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
         AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id
         AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key
         AND r.currency=c.currency AND r.amount_text=c.correction_amount_text
         JOIN budget_surplus_correction_approvals a ON a.case_id=c.id
         JOIN budget_surplus_correction_events e ON e.case_id=c.id
           AND e.event_type='reversed' AND e.actor_user_id=a.approver_user_id
       WHERE c.source_kind='tahawy' AND c.allocation_id=NEW.allocation_id
         AND c.component_key='association' AND r.source_kind='tahawy'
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
