-- Close the direct-SQL commit gap for TAHAWY source-pool conservation.
-- TAHAWY values are canonical decimal TEXT and may exceed SQLite's signed 64-bit
-- integer range. Sum them digit-by-digit with a recursive CTE; never CAST the
-- full amount to INTEGER/REAL and never rely on floating-point aggregation.
DROP TRIGGER IF EXISTS trg_referral_v3_settlement_commit_guard;

CREATE TRIGGER trg_referral_v3_settlement_commit_guard
BEFORE UPDATE OF status ON commission_referral_v3_settlements
WHEN OLD.status='preparing' AND NEW.status='committed'
 AND (
   NEW.committed_at IS NULL
   OR COALESCE((SELECT SUM(amount_minor) FROM commission_referral_v3_settlement_lines WHERE settlement_id=NEW.id AND source_mechanism_minor='vertical'),0)<>NEW.vertical_source_pool_minor
   OR COALESCE((SELECT SUM(amount_minor) FROM commission_referral_v3_settlement_lines WHERE settlement_id=NEW.id AND source_mechanism_minor='horizontal'),0)<>NEW.horizontal_source_pool_minor
   OR COALESCE((
     WITH RECURSIVE ordered AS (
       SELECT source_mechanism_tahawy AS mechanism, amount_tahawy,
         ROW_NUMBER() OVER (PARTITION BY source_mechanism_tahawy ORDER BY id) AS rn,
         COUNT(*) OVER (PARTITION BY source_mechanism_tahawy) AS n
       FROM commission_referral_v3_settlement_lines WHERE settlement_id=NEW.id
     ),
     calc(mechanism,rn,pos,carry,total,addend,result,n) AS (
       SELECT mechanism,1,0,0,'0',amount_tahawy,'',n FROM ordered WHERE rn=1
       UNION ALL
       SELECT mechanism,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN rn ELSE rn+1 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN pos+1 ELSE 0 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN CAST((
           CASE WHEN pos<length(total) THEN CAST(substr(total,length(total)-pos,1) AS INTEGER) ELSE 0 END
           + CASE WHEN pos<length(addend) THEN CAST(substr(addend,length(addend)-pos,1) AS INTEGER) ELSE 0 END
           + carry
         )/10 AS INTEGER) ELSE 0 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN total
           WHEN result='' OR ltrim(result,'0')='' THEN '0' ELSE ltrim(result,'0') END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN addend
           ELSE COALESCE((SELECT amount_tahawy FROM ordered next
             WHERE next.mechanism=calc.mechanism AND next.rn=calc.rn+1),'0') END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN CAST((
           CASE WHEN pos<length(total) THEN CAST(substr(total,length(total)-pos,1) AS INTEGER) ELSE 0 END
           + CASE WHEN pos<length(addend) THEN CAST(substr(addend,length(addend)-pos,1) AS INTEGER) ELSE 0 END
           + carry
         )%10 AS TEXT)||result ELSE '' END,
         n
       FROM calc WHERE rn<=n
     )
     SELECT total FROM calc WHERE mechanism='vertical' AND rn=n+1
   ),'0')<>NEW.vertical_source_pool_tahawy
   OR COALESCE((
     WITH RECURSIVE ordered AS (
       SELECT source_mechanism_tahawy AS mechanism, amount_tahawy,
         ROW_NUMBER() OVER (PARTITION BY source_mechanism_tahawy ORDER BY id) AS rn,
         COUNT(*) OVER (PARTITION BY source_mechanism_tahawy) AS n
       FROM commission_referral_v3_settlement_lines WHERE settlement_id=NEW.id
     ),
     calc(mechanism,rn,pos,carry,total,addend,result,n) AS (
       SELECT mechanism,1,0,0,'0',amount_tahawy,'',n FROM ordered WHERE rn=1
       UNION ALL
       SELECT mechanism,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN rn ELSE rn+1 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN pos+1 ELSE 0 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN CAST((
           CASE WHEN pos<length(total) THEN CAST(substr(total,length(total)-pos,1) AS INTEGER) ELSE 0 END
           + CASE WHEN pos<length(addend) THEN CAST(substr(addend,length(addend)-pos,1) AS INTEGER) ELSE 0 END
           + carry
         )/10 AS INTEGER) ELSE 0 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN total
           WHEN result='' OR ltrim(result,'0')='' THEN '0' ELSE ltrim(result,'0') END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN addend
           ELSE COALESCE((SELECT amount_tahawy FROM ordered next
             WHERE next.mechanism=calc.mechanism AND next.rn=calc.rn+1),'0') END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN CAST((
           CASE WHEN pos<length(total) THEN CAST(substr(total,length(total)-pos,1) AS INTEGER) ELSE 0 END
           + CASE WHEN pos<length(addend) THEN CAST(substr(addend,length(addend)-pos,1) AS INTEGER) ELSE 0 END
           + carry
         )%10 AS TEXT)||result ELSE '' END,
         n
       FROM calc WHERE rn<=n
     )
     SELECT total FROM calc WHERE mechanism='horizontal' AND rn=n+1
   ),'0')<>NEW.horizontal_source_pool_tahawy
   OR EXISTS (
     SELECT 1 FROM commission_referral_v3_pool_transfers t
     WHERE t.settlement_id=NEW.id
       AND (
         t.amount_minor > CASE t.source_mechanism WHEN 'vertical' THEN NEW.vertical_source_pool_minor ELSE NEW.horizontal_source_pool_minor END
         OR COALESCE((
           SELECT SUM(line.amount_minor) FROM commission_referral_v3_settlement_lines line
           WHERE line.settlement_id=NEW.id
             AND line.source_mechanism_minor=t.source_mechanism
             AND line.effective_mechanism=t.destination_mechanism
         ),0)<>t.amount_minor
         OR EXISTS (
           SELECT 1 FROM commission_referral_v3_settlement_lines line
           WHERE line.settlement_id=NEW.id
             AND line.source_mechanism_tahawy=t.source_mechanism
             AND line.effective_mechanism=t.source_mechanism
         )
       )
   )
   OR EXISTS (
     SELECT 1 FROM commission_referral_v3_settlement_lines line
     WHERE line.settlement_id=NEW.id
       AND line.source_mechanism_tahawy<>line.effective_mechanism
       AND NOT EXISTS (
         SELECT 1 FROM commission_referral_v3_pool_transfers t
         WHERE t.settlement_id=NEW.id
           AND t.source_mechanism=line.source_mechanism_tahawy
           AND t.destination_mechanism=line.effective_mechanism
       )
   )
   OR EXISTS (
     SELECT 1 FROM commission_referral_v3_settlement_lines line
     WHERE line.settlement_id=NEW.id
       AND line.source_mechanism_minor<>line.effective_mechanism
       AND NOT EXISTS (
         SELECT 1 FROM commission_referral_v3_pool_transfers t
         WHERE t.settlement_id=NEW.id
           AND t.source_mechanism=line.source_mechanism_minor
           AND t.destination_mechanism=line.effective_mechanism
       )
   )
 )
BEGIN SELECT RAISE(ABORT,'V3 settlement commit requires exact minor-unit and arbitrary-precision TAHAWY source-pool conservation plus transfer-origin consistency'); END;
