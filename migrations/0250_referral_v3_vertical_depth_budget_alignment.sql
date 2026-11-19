-- Align the persisted vertical depth ceiling with the existing 1,024-edge operational evidence budget.
-- Weighting itself remains unbounded (BigInt); ancestry beyond the service read budget remains unverified.
-- Preserve all existing settlement lines and re-install the table-local guards after rebuilding the CHECK constraint.
-- External triggers are also detached/recreated because SQLite invalidates their stored SQL when the referenced table is dropped.

DROP TRIGGER IF EXISTS trg_referral_v3_settlement_commit_guard;
DROP TRIGGER IF EXISTS trg_tahawy_aggregation_claim_source_owner_amount;
DROP TRIGGER IF EXISTS trg_tahawy_aggregation_source_not_terminal;
DROP TRIGGER IF EXISTS trg_tahawy_aggregation_claim_requires_held_source;
DROP TRIGGER IF EXISTS trg_tahawy_aggregation_claim_requires_fulfilled_order;
DROP TRIGGER IF EXISTS trg_tahawy_aggregation_claim_requires_source_amount;
DROP TRIGGER IF EXISTS trg_tahawy_v3_aggregation_locks_referral_reserve_update;
DROP TRIGGER IF EXISTS trg_tahawy_v3_aggregation_locks_referral_reserve_delete;
DROP TRIGGER IF EXISTS trg_tahawy_v3_aggregation_reserve_conservation;
DROP TRIGGER IF EXISTS trg_tahawy_compensation_case_source_guard;

CREATE TABLE commission_referral_v3_settlement_lines_depth_v2 (
  id TEXT PRIMARY KEY,
  settlement_id TEXT NOT NULL REFERENCES commission_referral_v3_settlements(id),
  source_mechanism_minor TEXT NOT NULL CHECK(source_mechanism_minor IN ('vertical','horizontal')),
  source_mechanism_tahawy TEXT NOT NULL CHECK(source_mechanism_tahawy IN ('vertical','horizontal')),
  effective_mechanism TEXT NOT NULL CHECK(effective_mechanism IN ('vertical','horizontal')),
  subpath TEXT CHECK(subpath IN ('vertical_merchant','vertical_customer','horizontal_merchant') OR subpath IS NULL),
  recipient_id TEXT REFERENCES users(id),
  disposition TEXT NOT NULL CHECK(disposition IN ('reward','budget_surplus','held')),
  disposition_reason TEXT NOT NULL CHECK(disposition_reason IN ('eligible_beneficiary','verified_absent','fractional_remainder','evidence_unverified')),
  amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>=0 AND amount_minor<=9007199254740991),
  amount_tahawy TEXT NOT NULL CHECK(length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*' AND (amount_tahawy='0' OR substr(amount_tahawy,1,1)<>'0')),
  depth_from_root INTEGER CHECK(depth_from_root IS NULL OR depth_from_root BETWEEN 0 AND 1023),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(settlement_id,idempotency_key),
  CHECK(length(trim(idempotency_key))>0),
  CHECK(amount_minor>0 OR amount_tahawy<>'0'),
  CHECK((disposition='reward' AND disposition_reason='eligible_beneficiary' AND recipient_id IS NOT NULL)
    OR (disposition='held' AND disposition_reason='evidence_unverified' AND recipient_id IS NULL)
    OR (disposition='budget_surplus' AND disposition_reason IN ('verified_absent','fractional_remainder') AND recipient_id IS NULL)),
  CHECK((effective_mechanism='vertical' AND subpath IN ('vertical_merchant','vertical_customer'))
    OR (effective_mechanism='horizontal' AND subpath='horizontal_merchant')
    OR (subpath IS NULL AND disposition IN ('budget_surplus','held'))),
  CHECK((effective_mechanism='vertical'
      AND ((depth_from_root IS NOT NULL AND subpath IN ('vertical_merchant','vertical_customer'))
        OR (depth_from_root IS NULL AND subpath IS NULL AND disposition IN ('budget_surplus','held'))))
    OR (effective_mechanism='horizontal' AND depth_from_root IS NULL))
);

INSERT INTO commission_referral_v3_settlement_lines_depth_v2(
  id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,
  subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,
  depth_from_root,idempotency_key,created_at
)
SELECT id,settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism,
  subpath,recipient_id,disposition,disposition_reason,amount_minor,amount_tahawy,
  depth_from_root,idempotency_key,created_at
FROM commission_referral_v3_settlement_lines;

DROP TABLE commission_referral_v3_settlement_lines;
ALTER TABLE commission_referral_v3_settlement_lines_depth_v2
  RENAME TO commission_referral_v3_settlement_lines;

CREATE INDEX idx_referral_v3_settlement_lines_settlement
  ON commission_referral_v3_settlement_lines(settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism);

CREATE TRIGGER trg_referral_v3_settlement_line_insert_guard
BEFORE INSERT ON commission_referral_v3_settlement_lines
WHEN NOT EXISTS (
  SELECT 1 FROM commission_referral_v3_settlements s
  WHERE s.id=NEW.settlement_id AND s.status='preparing'
    AND NEW.amount_minor<=CASE NEW.source_mechanism_minor
      WHEN 'vertical' THEN s.vertical_source_pool_minor
      ELSE s.horizontal_source_pool_minor END
    AND (
      length(NEW.amount_tahawy)<length(CASE NEW.source_mechanism_tahawy
        WHEN 'vertical' THEN s.vertical_source_pool_tahawy ELSE s.horizontal_source_pool_tahawy END)
      OR (
        length(NEW.amount_tahawy)=length(CASE NEW.source_mechanism_tahawy
          WHEN 'vertical' THEN s.vertical_source_pool_tahawy ELSE s.horizontal_source_pool_tahawy END)
        AND NEW.amount_tahawy<=CASE NEW.source_mechanism_tahawy
          WHEN 'vertical' THEN s.vertical_source_pool_tahawy ELSE s.horizontal_source_pool_tahawy END
      )
    )
)
 OR (
   NEW.disposition='reward' AND NOT EXISTS (
     SELECT 1
     FROM commission_referral_v3_settlements s
     JOIN commission_referral_v3_evidence_snapshots e ON e.id=s.evidence_snapshot_id
     WHERE s.id=NEW.settlement_id AND (
       (NEW.subpath='vertical_merchant'
         AND json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='verified_present'
         AND EXISTS (
           SELECT 1 FROM json_each(e.snapshot_json,'$.evidence.verticalMerchant.beneficiaryIds') b
           WHERE b.value=NEW.recipient_id AND CAST(b.key AS INTEGER)=NEW.depth_from_root
         ))
       OR
       (NEW.subpath='vertical_customer'
         AND json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='verified_present'
         AND EXISTS (
           SELECT 1 FROM json_each(e.snapshot_json,'$.evidence.verticalCustomer.beneficiaryIds') b
           WHERE b.value=NEW.recipient_id AND CAST(b.key AS INTEGER)=NEW.depth_from_root
         ))
       OR
       (NEW.subpath='horizontal_merchant'
         AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_present'
         AND EXISTS (
           SELECT 1 FROM json_each(e.snapshot_json,'$.evidence.horizontalMerchant.beneficiaryIds') b
           WHERE b.value=NEW.recipient_id
         ))
     )
   )
 )
 OR NOT EXISTS (
   SELECT 1
   FROM commission_referral_v3_settlements s
   JOIN commission_referral_v3_evidence_snapshots e ON e.id=s.evidence_snapshot_id
   WHERE s.id=NEW.settlement_id AND (
     (NEW.disposition='reward' AND NEW.disposition_reason='eligible_beneficiary'
       AND (
         (NEW.subpath='vertical_merchant' AND json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='verified_present')
         OR (NEW.subpath='vertical_customer' AND json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='verified_present')
         OR (NEW.subpath='horizontal_merchant' AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_present')
       ))
     OR (NEW.disposition='held' AND NEW.disposition_reason='evidence_unverified'
       AND (
         (NEW.effective_mechanism='vertical'
           AND (json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='unverified'
             OR json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='unverified'))
         OR (NEW.effective_mechanism='horizontal'
           AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='unverified')
       ))
     OR (NEW.disposition='budget_surplus' AND NEW.disposition_reason='verified_absent'
       AND (
         (NEW.effective_mechanism='vertical'
           AND json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='verified_absent'
           AND json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='verified_absent')
         OR (NEW.effective_mechanism='horizontal'
           AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_absent')
       ))
     OR (NEW.disposition='budget_surplus' AND NEW.disposition_reason='fractional_remainder'
       AND NEW.effective_mechanism='horizontal'
       AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_present')
   )
 )
BEGIN SELECT RAISE(ABORT,'V3 settlement line must match the evidence-state disposition and reward only a beneficiary proven by the bound snapshot'); END;

CREATE TRIGGER trg_referral_v3_line_immutable
BEFORE UPDATE ON commission_referral_v3_settlement_lines
BEGIN SELECT RAISE(ABORT,'V3 settlement line facts are immutable'); END;

CREATE TRIGGER trg_referral_v3_line_no_delete
BEFORE DELETE ON commission_referral_v3_settlement_lines
BEGIN SELECT RAISE(ABORT,'V3 settlement lines are append-only'); END;

-- Restore all existing external dependencies on the settlement-line table.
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

CREATE TRIGGER trg_tahawy_aggregation_claim_source_owner_amount
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND NOT (
   (
     NEW.source_entitlement_type='referral_tree_reward'
     AND EXISTS (
       SELECT 1 FROM referral_tree_rewards r
       WHERE r.id=NEW.source_entitlement_id
         AND r.beneficiary_user_id=NEW.account_user_id
         AND r.amount_tahawy=NEW.amount_tahawy
         AND r.currency=NEW.source_currency
         AND (NEW.source_amount_minor IS NULL OR NEW.source_amount_minor=CAST(r.amount_minor AS TEXT))
     )
   )
   OR
   (
     NEW.source_entitlement_type='association_reward_tahawy'
     AND EXISTS (
       SELECT 1 FROM association_reward_tahawy r
       WHERE r.id=NEW.source_entitlement_id
         AND r.merchant_id=NEW.account_user_id
         AND r.amount_tahawy=NEW.amount_tahawy
         AND r.currency=NEW.source_currency
     )
   )
   OR
   (
     NEW.source_entitlement_type='referral_v3_settlement_line'
     AND EXISTS (
       SELECT 1
       FROM commission_referral_v3_settlement_lines l
       JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
       JOIN commission_reserves r ON r.id=s.reserve_id AND r.allocation_id=s.allocation_id
       JOIN orders o ON o.id=s.order_id
       WHERE l.id=NEW.source_entitlement_id
         AND l.recipient_id=NEW.account_user_id
         AND l.disposition='reward'
         AND l.subpath IN ('vertical_merchant','vertical_customer','horizontal_merchant')
         AND l.amount_tahawy=NEW.amount_tahawy
         AND CAST(l.amount_minor AS TEXT)=NEW.source_amount_minor
         AND s.currency=NEW.source_currency
         AND s.status='committed'
         AND r.bucket_key='referral' AND r.reason='held_for_review' AND r.status='reserved'
         AND o.status='fulfilled'
     )
   )

   OR (
     NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
     AND EXISTS (
       SELECT 1
       FROM commission_referral_v3_tahawy_only_settlement_lines l
       JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id
       JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id
       JOIN commission_referral_v3_tahawy_hold_lines hl
         ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism
       JOIN orders o ON o.id=s.order_id
       WHERE l.id=NEW.source_entitlement_id AND l.recipient_id=NEW.account_user_id
         AND l.disposition='reward' AND l.amount_tahawy=NEW.amount_tahawy
         AND NEW.source_amount_minor='0' AND s.currency=NEW.source_currency
         AND s.status='committed' AND h.status='held' AND o.status='fulfilled'
         AND h.allocation_id=s.allocation_id AND h.order_id=s.order_id
         AND h.enrollment_id=s.enrollment_id AND h.evidence_snapshot_id=s.evidence_snapshot_id
         AND h.vertical_source_pool_tahawy=s.vertical_source_pool_tahawy
         AND h.horizontal_source_pool_tahawy=s.horizontal_source_pool_tahawy
         AND hl.amount_tahawy=CASE l.source_mechanism
           WHEN 'vertical' THEN h.vertical_source_pool_tahawy ELSE h.horizontal_source_pool_tahawy END
     )
   )

 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation claim must match an existing beneficiary-owned source entitlement'); END;

CREATE TRIGGER trg_tahawy_aggregation_source_not_terminal
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND (
   (
     NEW.source_entitlement_type='referral_tree_reward'
     AND EXISTS (SELECT 1 FROM referral_tree_rewards r WHERE r.id=NEW.source_entitlement_id AND r.status IN ('cancelled','reversed'))
   )
   OR
   (
     NEW.source_entitlement_type='association_reward_tahawy'
     AND EXISTS (SELECT 1 FROM association_reward_tahawy r WHERE r.id=NEW.source_entitlement_id AND r.status='reversed')
   )
   OR
   (
     NEW.source_entitlement_type='referral_v3_settlement_line'
     AND NOT EXISTS (
       SELECT 1 FROM commission_referral_v3_settlement_lines l
       JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
       JOIN commission_reserves r ON r.id=s.reserve_id
       WHERE l.id=NEW.source_entitlement_id AND l.disposition='reward'
         AND s.status='committed' AND r.status='reserved'
     )
   )
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation cannot claim a cancelled, reversed, or non-reserved source entitlement'); END;

CREATE TRIGGER trg_tahawy_aggregation_claim_requires_held_source
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND (
   EXISTS (
     SELECT 1 FROM referral_tree_rewards r
     WHERE NEW.source_entitlement_type='referral_tree_reward'
       AND r.id=NEW.source_entitlement_id
       AND r.beneficiary_user_id=NEW.account_user_id
       AND r.status NOT IN ('held','cancelled','reversed')
   )
   OR EXISTS (
     SELECT 1 FROM association_reward_tahawy r
     WHERE NEW.source_entitlement_type='association_reward_tahawy'
       AND r.id=NEW.source_entitlement_id
       AND r.merchant_id=NEW.account_user_id
       AND r.status NOT IN ('held','reversed')
   )
   OR (
     NEW.source_entitlement_type='referral_v3_settlement_line'
     AND NOT EXISTS (
       SELECT 1 FROM commission_referral_v3_settlement_lines l
       JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
       JOIN commission_reserves r ON r.id=s.reserve_id AND r.allocation_id=s.allocation_id
       WHERE l.id=NEW.source_entitlement_id AND l.recipient_id=NEW.account_user_id
         AND l.disposition='reward' AND s.status='committed'
         AND r.bucket_key='referral' AND r.reason='held_for_review' AND r.status='reserved'
     )
   )

   OR (
     NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
     AND NOT EXISTS (
       SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l
       JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id
       JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id
       JOIN commission_referral_v3_tahawy_hold_lines hl
         ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism
       WHERE l.id=NEW.source_entitlement_id AND l.recipient_id=NEW.account_user_id
         AND l.disposition='reward' AND l.amount_tahawy=NEW.amount_tahawy
         AND s.status='committed' AND h.status='held'
         AND hl.amount_tahawy=CASE l.source_mechanism
           WHEN 'vertical' THEN h.vertical_source_pool_tahawy ELSE h.horizontal_source_pool_tahawy END
     )
   )

 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation claim requires a held source entitlement'); END;

CREATE TRIGGER trg_tahawy_aggregation_claim_requires_fulfilled_order
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND NOT (
   EXISTS (
     SELECT 1 FROM orders o
     JOIN referral_tree_rewards r ON NEW.source_entitlement_type='referral_tree_reward'
       AND r.id=NEW.source_entitlement_id AND r.order_id=o.id
     WHERE o.status='fulfilled'
   )
   OR EXISTS (
     SELECT 1 FROM orders o
     JOIN association_reward_tahawy r ON NEW.source_entitlement_type='association_reward_tahawy'
       AND r.id=NEW.source_entitlement_id AND r.order_id=o.id
     WHERE o.status='fulfilled'
   )
   OR EXISTS (
     SELECT 1 FROM orders o
     JOIN commission_referral_v3_settlements s ON s.order_id=o.id
     JOIN commission_referral_v3_settlement_lines l ON l.settlement_id=s.id
     WHERE NEW.source_entitlement_type='referral_v3_settlement_line'
       AND l.id=NEW.source_entitlement_id AND l.disposition='reward'
       AND s.status='committed' AND o.status='fulfilled'
   )

   OR EXISTS (
     SELECT 1 FROM orders o
     JOIN commission_referral_v3_tahawy_only_settlements s ON s.order_id=o.id
     JOIN commission_referral_v3_tahawy_only_settlement_lines l ON l.settlement_id=s.id
     WHERE NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
       AND l.id=NEW.source_entitlement_id AND l.disposition='reward'
       AND s.status='committed' AND o.status='fulfilled'
   )

 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation claim requires a fulfilled source order'); END;

CREATE TRIGGER trg_tahawy_aggregation_claim_requires_source_amount
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND (
   NEW.source_amount_minor IS NULL
   OR NOT (
     (
       NEW.source_entitlement_type='referral_tree_reward'
       AND EXISTS (
         SELECT 1 FROM referral_tree_rewards r
         WHERE r.id=NEW.source_entitlement_id
           AND CAST(r.amount_minor AS TEXT)=NEW.source_amount_minor
           AND r.currency=NEW.source_currency
       )
     )
     OR
     (
       NEW.source_entitlement_type='association_reward_tahawy'
       AND EXISTS (
         SELECT 1 FROM association_reward_tahawy r
         JOIN association_pool_rewards p
           ON p.allocation_id=r.allocation_id AND p.order_id=r.order_id
          AND p.merchant_id=r.merchant_id AND p.currency=r.currency
         WHERE r.id=NEW.source_entitlement_id
           AND CAST(p.amount_minor AS TEXT)=NEW.source_amount_minor
           AND p.currency=NEW.source_currency
       )
     )
     OR
     (
       NEW.source_entitlement_type='referral_v3_settlement_line'
       AND EXISTS (
         SELECT 1 FROM commission_referral_v3_settlement_lines l
         JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
         WHERE l.id=NEW.source_entitlement_id
           AND l.disposition='reward'
           AND CAST(l.amount_minor AS TEXT)=NEW.source_amount_minor
           AND l.amount_tahawy=NEW.amount_tahawy
           AND s.currency=NEW.source_currency
       )
     )

     OR (
       NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
       AND NEW.source_amount_minor='0'
       AND EXISTS (
         SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l
         JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id
         WHERE l.id=NEW.source_entitlement_id AND l.disposition='reward'
           AND l.amount_tahawy=NEW.amount_tahawy AND s.currency=NEW.source_currency
           AND s.status='committed'
       )
     )

   )
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation claim must preserve its exact source minor amount and currency'); END;

CREATE TRIGGER trg_tahawy_v3_aggregation_locks_referral_reserve_update
BEFORE UPDATE OF status,amount_minor,bucket_key,reason,allocation_id ON commission_reserves
WHEN EXISTS (
  SELECT 1
  FROM commission_referral_v3_settlements s
  JOIN commission_referral_v3_settlement_lines l ON l.settlement_id=s.id
  JOIN tahawy_aggregation_book_entries b
    ON b.source_entitlement_type='referral_v3_settlement_line'
   AND b.source_entitlement_id=l.id
   AND b.entry_kind='claim'
  WHERE s.reserve_id=OLD.id
)
AND (
  NEW.status IS NOT 'reserved'
  OR NEW.bucket_key IS NOT 'referral'
  OR NEW.reason IS NOT 'held_for_review'
  OR NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.amount_minor IS NOT (
    SELECT s.vertical_source_pool_minor+s.horizontal_source_pool_minor
    FROM commission_referral_v3_settlements s
    WHERE s.reserve_id=OLD.id
  )
)
BEGIN
  SELECT RAISE(ABORT,'V3 referral reserve is locked by a TAHAWY aggregation claim; use a reviewed compensating workflow');
END;

CREATE TRIGGER trg_tahawy_v3_aggregation_locks_referral_reserve_delete
BEFORE DELETE ON commission_reserves
WHEN EXISTS (
  SELECT 1
  FROM commission_referral_v3_settlements s
  JOIN commission_referral_v3_settlement_lines l ON l.settlement_id=s.id
  JOIN tahawy_aggregation_book_entries b
    ON b.source_entitlement_type='referral_v3_settlement_line'
   AND b.source_entitlement_id=l.id
   AND b.entry_kind='claim'
  WHERE s.reserve_id=OLD.id
)
BEGIN
  SELECT RAISE(ABORT,'V3 referral reserve is locked by a TAHAWY aggregation claim and cannot be deleted');
END;

CREATE TRIGGER trg_tahawy_v3_aggregation_reserve_conservation
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND NEW.source_entitlement_type='referral_v3_settlement_line'
 AND NOT EXISTS (
   SELECT 1
   FROM commission_referral_v3_settlement_lines l
   JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
   JOIN commission_reserves r
     ON r.id=s.reserve_id
    AND r.allocation_id=s.allocation_id
    AND r.bucket_key='referral'
    AND r.reason='held_for_review'
    AND r.status='reserved'
    AND r.amount_minor=s.vertical_source_pool_minor+s.horizontal_source_pool_minor
   JOIN commission_referral_v3_tahawy_holds h
     ON h.id=s.tahawy_hold_id
    AND h.status='held'
    AND h.enrollment_id=s.enrollment_id
    AND h.evidence_snapshot_id=s.evidence_snapshot_id
    AND h.allocation_id=s.allocation_id
    AND h.order_id=s.order_id
    AND h.policy_version=s.policy_version
    AND h.vertical_source_pool_tahawy=s.vertical_source_pool_tahawy
    AND h.horizontal_source_pool_tahawy=s.horizontal_source_pool_tahawy
   JOIN commission_referral_v3_tahawy_hold_lines hl
     ON hl.hold_id=h.id
    AND hl.source_mechanism=l.source_mechanism_tahawy
    AND hl.amount_tahawy=CASE l.source_mechanism_tahawy
      WHEN 'vertical' THEN h.vertical_source_pool_tahawy
      ELSE h.horizontal_source_pool_tahawy
    END
   WHERE l.id=NEW.source_entitlement_id
     AND l.disposition='reward'
     AND l.recipient_id=NEW.account_user_id
     AND l.amount_tahawy=NEW.amount_tahawy
     AND CAST(l.amount_minor AS TEXT)=NEW.source_amount_minor
     AND s.currency=NEW.source_currency
     AND s.status='committed'
 )
BEGIN
  SELECT RAISE(ABORT,'V3 TAHAWY aggregation requires the exact held TAHAWY source pool and its conserved referral cash reserve');
END;

CREATE TRIGGER trg_tahawy_compensation_case_source_guard
BEFORE INSERT ON tahawy_aggregation_compensation_cases
WHEN NOT EXISTS (
  SELECT 1
  FROM tahawy_aggregation_book_entries b
  WHERE b.id=NEW.claim_entry_id
    AND b.entry_kind='claim'
    AND b.route_choice='swenetr_threshold'
    AND b.account_user_id=NEW.beneficiary_user_id
    AND b.account_user_id=NEW.requester_user_id
    AND b.source_entitlement_type=NEW.source_entitlement_type
    AND b.source_entitlement_id=NEW.source_entitlement_id
    AND b.amount_tahawy=NEW.amount_tahawy
    AND b.source_amount_minor=CAST(NEW.amount_minor AS TEXT)
    AND b.source_currency=NEW.source_currency
    AND b.source_minor_digits=NEW.source_minor_digits
    AND NOT EXISTS (
      SELECT 1 FROM tahawy_aggregation_book_entries rv
      WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=b.id
    )
    AND (
      (
        NEW.source_entitlement_type='referral_v3_settlement_line'
        AND EXISTS (
          SELECT 1
          FROM commission_referral_v3_settlement_lines l
          JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
          JOIN commission_reserves r ON r.id=s.reserve_id AND r.allocation_id=s.allocation_id
          JOIN commission_referral_v3_tahawy_holds h ON h.id=s.tahawy_hold_id
          JOIN commission_referral_v3_tahawy_hold_lines hl
            ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism_tahawy
          JOIN orders o ON o.id=s.order_id
          WHERE l.id=NEW.source_entitlement_id
            AND l.recipient_id=NEW.beneficiary_user_id
            AND l.disposition='reward'
            AND l.amount_tahawy=NEW.amount_tahawy
            AND l.amount_minor=NEW.amount_minor
            AND l.source_mechanism_minor=NEW.source_mechanism_minor
            AND l.source_mechanism_tahawy=NEW.source_mechanism_tahawy
            AND s.id=NEW.source_settlement_id
            AND s.enrollment_id=NEW.enrollment_id
            AND s.reserve_id=NEW.reserve_id
            AND s.tahawy_hold_id=NEW.hold_id
            AND s.status='committed'
            AND s.currency=NEW.source_currency
            AND r.bucket_key='referral' AND r.reason='held_for_review'
            AND r.status='reserved'
            AND r.amount_minor=s.vertical_source_pool_minor+s.horizontal_source_pool_minor
            AND h.status='held'
            AND h.enrollment_id=s.enrollment_id
            AND h.evidence_snapshot_id=s.evidence_snapshot_id
            AND h.allocation_id=s.allocation_id
            AND h.order_id=s.order_id
            AND hl.id=NEW.hold_line_id
            AND hl.amount_tahawy=CASE l.source_mechanism_tahawy
              WHEN 'vertical' THEN h.vertical_source_pool_tahawy
              ELSE h.horizontal_source_pool_tahawy
            END
            AND o.status='fulfilled'
        )
      )
      OR
      (
        NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
        AND EXISTS (
          SELECT 1
          FROM commission_referral_v3_tahawy_only_settlement_lines l
          JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id
          JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id
          JOIN commission_referral_v3_tahawy_hold_lines hl
            ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism
          JOIN orders o ON o.id=s.order_id
          WHERE l.id=NEW.source_entitlement_id
            AND l.recipient_id=NEW.beneficiary_user_id
            AND l.disposition='reward'
            AND l.amount_tahawy=NEW.amount_tahawy
            AND l.source_mechanism=NEW.source_mechanism_tahawy
            AND NEW.amount_minor=0
            AND NEW.source_mechanism_minor IS NULL
            AND NEW.reserve_id IS NULL
            AND s.id=NEW.source_settlement_id
            AND s.enrollment_id=NEW.enrollment_id
            AND s.hold_id=NEW.hold_id
            AND s.status='committed'
            AND s.currency=NEW.source_currency
            AND h.status='held'
            AND h.enrollment_id=s.enrollment_id
            AND h.evidence_snapshot_id=s.evidence_snapshot_id
            AND h.allocation_id=s.allocation_id
            AND h.order_id=s.order_id
            AND hl.id=NEW.hold_line_id
            AND hl.amount_tahawy=CASE l.source_mechanism
              WHEN 'vertical' THEN h.vertical_source_pool_tahawy
              ELSE h.horizontal_source_pool_tahawy
            END
            AND o.status='fulfilled'
            AND NOT EXISTS (
              SELECT 1 FROM commission_reserves cr
              WHERE cr.allocation_id=s.allocation_id AND cr.bucket_key='referral'
            )
        )
      )
    )
)
BEGIN
  SELECT RAISE(ABORT,'TAHAWY compensation case must bind one active beneficiary-owned V3 claim and its exact held source facts');
END;
