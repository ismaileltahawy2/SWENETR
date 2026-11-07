-- Append-only V3 settlement-plan ledger. No reward posting, reserve release, or payout.
-- Separate source-mechanism columns preserve minor-unit and TAHAWY origin independently after a pool transfer.
CREATE TABLE commission_referral_v3_settlements (
  id TEXT PRIMARY KEY,
  enrollment_id TEXT NOT NULL UNIQUE REFERENCES commission_referral_v3_policy_enrollments(id),
  evidence_snapshot_id TEXT NOT NULL UNIQUE REFERENCES commission_referral_v3_evidence_snapshots(id),
  reserve_id TEXT NOT NULL UNIQUE REFERENCES commission_reserves(id),
  allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  policy_version TEXT NOT NULL CHECK(policy_version='referral-channel-v3-sole-available-mechanism-transfer'),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency NOT GLOB '*[^A-Z]*'),
  vertical_source_pool_minor INTEGER NOT NULL CHECK(typeof(vertical_source_pool_minor)='integer' AND vertical_source_pool_minor BETWEEN 0 AND 9007199254740991),
  horizontal_source_pool_minor INTEGER NOT NULL CHECK(typeof(horizontal_source_pool_minor)='integer' AND horizontal_source_pool_minor BETWEEN 0 AND 9007199254740991),
  vertical_source_pool_tahawy TEXT NOT NULL CHECK(length(vertical_source_pool_tahawy)>0 AND vertical_source_pool_tahawy NOT GLOB '*[^0-9]*' AND (vertical_source_pool_tahawy='0' OR substr(vertical_source_pool_tahawy,1,1)<>'0')),
  horizontal_source_pool_tahawy TEXT NOT NULL CHECK(length(horizontal_source_pool_tahawy)>0 AND horizontal_source_pool_tahawy NOT GLOB '*[^0-9]*' AND (horizontal_source_pool_tahawy='0' OR substr(horizontal_source_pool_tahawy,1,1)<>'0')),
  plan_json TEXT NOT NULL CHECK(json_valid(plan_json)),
  plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing','committed')),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  committed_at TEXT,
  CHECK(vertical_source_pool_minor+horizontal_source_pool_minor<=9007199254740991)
);

CREATE TRIGGER trg_referral_v3_settlement_insert_guard
BEFORE INSERT ON commission_referral_v3_settlements
WHEN NEW.idempotency_key<>'referral-v3-settlement:' || NEW.allocation_id
  OR NEW.status<>'preparing' OR NEW.committed_at IS NOT NULL
  OR NOT EXISTS (
    SELECT 1 FROM commission_referral_v3_policy_enrollments e
    JOIN commission_referral_v3_evidence_snapshots s ON s.enrollment_id=e.id
    JOIN commission_allocations a ON a.id=e.allocation_id
    JOIN commission_reserves r ON r.id=NEW.reserve_id AND r.allocation_id=a.id
    JOIN orders o ON o.id=e.order_id
    WHERE e.id=NEW.enrollment_id AND s.id=NEW.evidence_snapshot_id
      AND e.allocation_id=NEW.allocation_id AND e.order_id=NEW.order_id
      AND e.policy_version=NEW.policy_version AND a.currency=NEW.currency
      AND r.bucket_key='referral' AND r.reason='held_for_review' AND r.status='reserved'
      AND r.amount_minor=NEW.vertical_source_pool_minor+NEW.horizontal_source_pool_minor
      AND a.referral_share_minor=NEW.vertical_source_pool_minor+NEW.horizontal_source_pool_minor
      AND NOT EXISTS (SELECT 1 FROM commission_referral_settlements legacy WHERE legacy.allocation_id=a.id)
      AND NOT EXISTS (SELECT 1 FROM commission_reserve_reclassifications legacy WHERE legacy.allocation_id=a.id)
      AND NOT EXISTS (SELECT 1 FROM referral_tree_rewards legacy WHERE legacy.allocation_id=a.id)
      AND NOT EXISTS (SELECT 1 FROM transaction_referral_rewards legacy WHERE legacy.allocation_id=a.id)
      AND NOT EXISTS (SELECT 1 FROM budget_surplus_entries legacy WHERE legacy.allocation_id=a.id AND legacy.bucket_key='referral')
      AND NOT EXISTS (SELECT 1 FROM budget_surplus_tahawy_entries legacy WHERE legacy.allocation_id=a.id AND legacy.component_key IN ('referral_tree','transaction_referral'))
      AND e.vertical_source_pool_minor=NEW.vertical_source_pool_minor
      AND e.horizontal_source_pool_minor=NEW.horizontal_source_pool_minor
      AND e.vertical_source_pool_tahawy=NEW.vertical_source_pool_tahawy
      AND e.horizontal_source_pool_tahawy=NEW.horizontal_source_pool_tahawy
      AND o.status='fulfilled'
      AND json_extract(NEW.plan_json,'$.ruleVersion')=NEW.policy_version
      AND json_extract(NEW.plan_json,'$.orderId')=NEW.order_id
      AND json_extract(NEW.plan_json,'$.allocationId')=NEW.allocation_id
      AND json_extract(NEW.plan_json,'$.enrollmentId')=NEW.enrollment_id
      AND json_extract(NEW.plan_json,'$.evidenceSnapshotId')=NEW.evidence_snapshot_id
      AND json_extract(NEW.plan_json,'$.reserveId')=NEW.reserve_id
      AND json_extract(NEW.plan_json,'$.evidenceSnapshotSha256')=s.snapshot_sha256
      AND json_extract(NEW.plan_json,'$.treeWeightingRuleVersion')=e.tree_weighting_rule_version
      AND json_extract(NEW.plan_json,'$.sourcePools.verticalMinor')=NEW.vertical_source_pool_minor
      AND json_extract(NEW.plan_json,'$.sourcePools.horizontalMinor')=NEW.horizontal_source_pool_minor
      AND json_extract(NEW.plan_json,'$.sourcePools.verticalTahawy')=NEW.vertical_source_pool_tahawy
      AND json_extract(NEW.plan_json,'$.sourcePools.horizontalTahawy')=NEW.horizontal_source_pool_tahawy
  )
BEGIN SELECT RAISE(ABORT,'V3 settlement must bind one fulfilled enrolled allocation and its immutable evidence snapshot'); END;

CREATE TABLE commission_referral_v3_pool_transfers (
  id TEXT PRIMARY KEY,
  settlement_id TEXT NOT NULL REFERENCES commission_referral_v3_settlements(id),
  source_mechanism TEXT NOT NULL CHECK(source_mechanism IN ('vertical','horizontal')),
  destination_mechanism TEXT NOT NULL CHECK(destination_mechanism IN ('vertical','horizontal') AND destination_mechanism<>source_mechanism),
  amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>=0 AND amount_minor<=9007199254740991),
  amount_tahawy TEXT NOT NULL CHECK(length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*' AND (amount_tahawy='0' OR substr(amount_tahawy,1,1)<>'0')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(settlement_id,source_mechanism),
  CHECK(amount_minor>0 OR amount_tahawy<>'0'),
  CHECK(idempotency_key='referral-v3-transfer:' || settlement_id || ':' || source_mechanism)
);

CREATE TABLE commission_referral_v3_settlement_lines (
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
  depth_from_root INTEGER CHECK(depth_from_root IS NULL OR depth_from_root BETWEEN 0 AND 64),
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

CREATE INDEX idx_referral_v3_settlement_lines_settlement
  ON commission_referral_v3_settlement_lines(settlement_id,source_mechanism_minor,source_mechanism_tahawy,effective_mechanism);

CREATE TRIGGER trg_referral_v3_transfer_insert_guard
BEFORE INSERT ON commission_referral_v3_pool_transfers
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_referral_v3_settlements s
  JOIN commission_referral_v3_evidence_snapshots e ON e.id=s.evidence_snapshot_id
  WHERE s.id=NEW.settlement_id AND s.status='preparing'
    AND NEW.amount_minor=CASE NEW.source_mechanism
      WHEN 'vertical' THEN s.vertical_source_pool_minor
      ELSE s.horizontal_source_pool_minor END
    AND NEW.amount_tahawy=CASE NEW.source_mechanism
      WHEN 'vertical' THEN s.vertical_source_pool_tahawy
      ELSE s.horizontal_source_pool_tahawy END
    AND (
      (NEW.source_mechanism='vertical'
        AND json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='verified_absent'
        AND json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='verified_absent'
        AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')<>'verified_absent')
      OR
      (NEW.source_mechanism='horizontal'
        AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_absent'
        AND (
          json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')<>'verified_absent'
          OR json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')<>'verified_absent'
        ))
    )
)
BEGIN SELECT RAISE(ABORT,'V3 pool transfer must move the complete original pool only when the source mechanism is authoritatively absent and the destination remains available or unresolved'); END;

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

CREATE TRIGGER trg_referral_v3_settlement_commit_guard
BEFORE UPDATE OF status ON commission_referral_v3_settlements
WHEN OLD.status='preparing' AND NEW.status='committed'
 AND (
   NEW.committed_at IS NULL
   OR COALESCE((SELECT SUM(amount_minor) FROM commission_referral_v3_settlement_lines WHERE settlement_id=NEW.id AND source_mechanism_minor='vertical'),0)<>NEW.vertical_source_pool_minor
   OR COALESCE((SELECT SUM(amount_minor) FROM commission_referral_v3_settlement_lines WHERE settlement_id=NEW.id AND source_mechanism_minor='horizontal'),0)<>NEW.horizontal_source_pool_minor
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
BEGIN SELECT RAISE(ABORT,'V3 settlement commit requires exact minor-unit source-pool conservation and transfer-origin consistency; TAHAWY transfer-origin consistency is checked against the same transfer record, while exact TAHAWY conservation is verified by the writer before commit'); END;

CREATE TRIGGER trg_referral_v3_settlement_facts_immutable
BEFORE UPDATE ON commission_referral_v3_settlements
WHEN OLD.status<>'preparing' OR NEW.status<>'committed'
 OR NEW.id IS NOT OLD.id OR NEW.enrollment_id IS NOT OLD.enrollment_id
 OR NEW.evidence_snapshot_id IS NOT OLD.evidence_snapshot_id
 OR NEW.reserve_id IS NOT OLD.reserve_id
 OR NEW.allocation_id IS NOT OLD.allocation_id OR NEW.order_id IS NOT OLD.order_id
 OR NEW.policy_version IS NOT OLD.policy_version OR NEW.currency IS NOT OLD.currency
 OR NEW.vertical_source_pool_minor IS NOT OLD.vertical_source_pool_minor
 OR NEW.horizontal_source_pool_minor IS NOT OLD.horizontal_source_pool_minor
 OR NEW.vertical_source_pool_tahawy IS NOT OLD.vertical_source_pool_tahawy
 OR NEW.horizontal_source_pool_tahawy IS NOT OLD.horizontal_source_pool_tahawy
 OR NEW.plan_json IS NOT OLD.plan_json OR NEW.plan_sha256 IS NOT OLD.plan_sha256
 OR NEW.idempotency_key IS NOT OLD.idempotency_key OR NEW.created_at IS NOT OLD.created_at
 OR NEW.committed_at IS NULL
BEGIN SELECT RAISE(ABORT,'V3 settlement header facts are immutable'); END;

CREATE TRIGGER trg_referral_v3_transfer_immutable
BEFORE UPDATE ON commission_referral_v3_pool_transfers
BEGIN SELECT RAISE(ABORT,'V3 pool transfer facts are immutable'); END;
CREATE TRIGGER trg_referral_v3_transfer_no_delete
BEFORE DELETE ON commission_referral_v3_pool_transfers
BEGIN SELECT RAISE(ABORT,'V3 pool transfers are append-only'); END;
CREATE TRIGGER trg_referral_v3_line_immutable
BEFORE UPDATE ON commission_referral_v3_settlement_lines
BEGIN SELECT RAISE(ABORT,'V3 settlement line facts are immutable'); END;
CREATE TRIGGER trg_referral_v3_line_no_delete
BEFORE DELETE ON commission_referral_v3_settlement_lines
BEGIN SELECT RAISE(ABORT,'V3 settlement lines are append-only'); END;
CREATE TRIGGER trg_referral_v3_settlement_no_delete
BEFORE DELETE ON commission_referral_v3_settlements
BEGIN SELECT RAISE(ABORT,'V3 settlements are append-only'); END;


-- Once an allocation is enrolled in the V3 settlement ledger, legacy V2
-- settlement/reclassification and reward writers must not consume the same pool.
CREATE TRIGGER trg_referral_v3_blocks_legacy_settlement_insert
BEFORE INSERT ON commission_referral_settlements
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_settlements v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot enter the legacy V2 settlement ledger'); END;

CREATE TRIGGER trg_referral_v3_blocks_legacy_reclassification_insert
BEFORE INSERT ON commission_reserve_reclassifications
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_settlements v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot use legacy V2 reserve reclassification'); END;

CREATE TRIGGER trg_referral_v3_blocks_legacy_tree_reward_insert
BEFORE INSERT ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_settlements v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot post a legacy V2 tree reward'); END;

CREATE TRIGGER trg_referral_v3_blocks_legacy_transaction_reward_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_referral_v3_settlements v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot post a legacy V2 transaction reward'); END;

CREATE TRIGGER trg_referral_v3_blocks_legacy_referral_surplus_insert
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='referral' AND EXISTS (
  SELECT 1 FROM commission_referral_v3_settlements v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot post legacy V2 referral surplus'); END;

CREATE TRIGGER trg_referral_v3_blocks_legacy_referral_tahawy_surplus_insert
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN NEW.component_key IN ('referral_tree','transaction_referral') AND EXISTS (
  SELECT 1 FROM commission_referral_v3_settlements v3
  WHERE v3.allocation_id=NEW.allocation_id
)
BEGIN SELECT RAISE(ABORT,'V3 enrolled referral pool cannot post legacy V2 TAHAWY referral surplus'); END;

CREATE TRIGGER trg_referral_v3_locks_legacy_referral_reserve_update
BEFORE UPDATE ON commission_reserves
WHEN (OLD.bucket_key='referral' OR NEW.bucket_key='referral')
 AND EXISTS (
  SELECT 1 FROM commission_referral_v3_settlements v3
  WHERE v3.allocation_id=OLD.allocation_id
 )
BEGIN SELECT RAISE(ABORT,'V3 referral settlement keeps the legacy referral reserve locked'); END;

CREATE TRIGGER trg_referral_v3_locks_legacy_referral_reserve_delete
BEFORE DELETE ON commission_reserves
WHEN OLD.bucket_key='referral'
 AND EXISTS (
  SELECT 1 FROM commission_referral_v3_settlements v3
  WHERE v3.allocation_id=OLD.allocation_id
 )
BEGIN SELECT RAISE(ABORT,'V3 referral settlement keeps the legacy referral reserve append-only'); END;
