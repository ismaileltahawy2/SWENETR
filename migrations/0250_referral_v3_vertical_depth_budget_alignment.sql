-- Align the persisted vertical depth ceiling with the existing 1,024-edge operational evidence budget.
-- Weighting itself remains unbounded (BigInt); ancestry beyond the service read budget remains unverified.
-- Preserve all existing settlement lines and re-install the table-local guards after rebuilding the CHECK constraint.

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
