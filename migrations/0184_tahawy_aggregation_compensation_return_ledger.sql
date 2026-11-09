-- Owner-approved TAHAWY V3 compensation workflow.
-- The beneficiary requests; the configured owner approves; the exact claim reversal
-- and source-line return entries are written atomically. This is not a payout,
-- wallet credit, FX conversion, TAHAWY issuance, or Budget Surplus posting.

CREATE TABLE tahawy_aggregation_compensation_cases (
  id TEXT PRIMARY KEY,
  claim_entry_id TEXT NOT NULL UNIQUE REFERENCES tahawy_aggregation_book_entries(id),
  source_entitlement_type TEXT NOT NULL CHECK(source_entitlement_type IN (
    'referral_v3_settlement_line',
    'referral_v3_tahawy_only_settlement_line'
  )),
  source_entitlement_id TEXT NOT NULL CHECK(length(trim(source_entitlement_id))>0),
  beneficiary_user_id TEXT NOT NULL REFERENCES users(id),
  requester_user_id TEXT NOT NULL REFERENCES users(id),
  source_settlement_id TEXT NOT NULL CHECK(length(trim(source_settlement_id))>0),
  enrollment_id TEXT NOT NULL CHECK(length(trim(enrollment_id))>0),
  reserve_id TEXT REFERENCES commission_reserves(id),
  hold_id TEXT NOT NULL REFERENCES commission_referral_v3_tahawy_holds(id),
  hold_line_id TEXT NOT NULL REFERENCES commission_referral_v3_tahawy_hold_lines(id),
  source_mechanism_minor TEXT CHECK(source_mechanism_minor IS NULL OR source_mechanism_minor IN ('vertical','horizontal')),
  source_mechanism_tahawy TEXT NOT NULL CHECK(source_mechanism_tahawy IN ('vertical','horizontal')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>=0),
  amount_tahawy TEXT NOT NULL CHECK(
    length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*'
    AND amount_tahawy NOT GLOB '0*'
  ),
  source_currency TEXT NOT NULL CHECK(source_currency='EGP'),
  source_minor_digits INTEGER NOT NULL CHECK(source_minor_digits=2),
  reason_code TEXT NOT NULL CHECK(reason_code IN (
    'user_requested','incorrect_route_choice','source_data_correction','other'
  )),
  evidence_snapshot_json TEXT NOT NULL CHECK(length(evidence_snapshot_json)>1 AND json_valid(evidence_snapshot_json)),
  evidence_snapshot_sha256 TEXT NOT NULL CHECK(
    length(evidence_snapshot_sha256)=64 AND evidence_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  CHECK(
    (source_entitlement_type='referral_v3_settlement_line'
      AND reserve_id IS NOT NULL AND source_mechanism_minor IS NOT NULL)
    OR
    (source_entitlement_type='referral_v3_tahawy_only_settlement_line'
      AND reserve_id IS NULL AND source_mechanism_minor IS NULL AND amount_minor=0)
  )
);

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

CREATE TABLE tahawy_aggregation_compensation_case_events (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES tahawy_aggregation_compensation_cases(id),
  sequence INTEGER NOT NULL CHECK(sequence>=1),
  event_type TEXT NOT NULL CHECK(event_type IN ('opened','approved','completed','rejected')),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  details_json TEXT NOT NULL CHECK(json_valid(details_json)),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(case_id,sequence)
);

CREATE TABLE tahawy_aggregation_compensation_approvals (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL UNIQUE REFERENCES tahawy_aggregation_compensation_cases(id),
  approver_user_id TEXT NOT NULL REFERENCES users(id),
  evidence_snapshot_sha256 TEXT NOT NULL CHECK(
    length(evidence_snapshot_sha256)=64 AND evidence_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  policy_version TEXT NOT NULL CHECK(policy_version='tahawy-v3-compensation-owner-approval-v1'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  approved_at TEXT NOT NULL
);

CREATE TRIGGER trg_tahawy_compensation_approval_guard
BEFORE INSERT ON tahawy_aggregation_compensation_approvals
WHEN NOT EXISTS (
  SELECT 1 FROM tahawy_aggregation_compensation_cases c
  WHERE c.id=NEW.case_id
    AND c.requester_user_id<>NEW.approver_user_id
    AND c.evidence_snapshot_sha256=NEW.evidence_snapshot_sha256
    AND EXISTS (
      SELECT 1 FROM tahawy_aggregation_compensation_case_events opened
      WHERE opened.case_id=c.id AND opened.sequence=1 AND opened.event_type='opened'
    )
    AND NOT EXISTS (
      SELECT 1 FROM tahawy_aggregation_compensation_case_events e
      WHERE e.case_id=c.id AND e.event_type IN ('approved','completed','rejected')
    )
    AND NOT EXISTS (
      SELECT 1 FROM tahawy_aggregation_book_entries rv
      WHERE rv.entry_kind='reversal' AND rv.compensates_entry_id=c.claim_entry_id
    )
)
BEGIN
  SELECT RAISE(ABORT,'TAHAWY compensation approval must be independent and match the immutable request snapshot');
END;

CREATE TABLE tahawy_aggregation_compensation_return_entries (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES tahawy_aggregation_compensation_cases(id),
  approval_id TEXT NOT NULL REFERENCES tahawy_aggregation_compensation_approvals(id),
  claim_entry_id TEXT NOT NULL REFERENCES tahawy_aggregation_book_entries(id),
  reversal_entry_id TEXT NOT NULL REFERENCES tahawy_aggregation_book_entries(id),
  source_entitlement_type TEXT NOT NULL CHECK(source_entitlement_type IN (
    'referral_v3_settlement_line',
    'referral_v3_tahawy_only_settlement_line'
  )),
  source_entitlement_id TEXT NOT NULL,
  beneficiary_user_id TEXT NOT NULL REFERENCES users(id),
  source_settlement_id TEXT NOT NULL,
  enrollment_id TEXT NOT NULL,
  reserve_id TEXT REFERENCES commission_reserves(id),
  hold_id TEXT NOT NULL REFERENCES commission_referral_v3_tahawy_holds(id),
  hold_line_id TEXT NOT NULL REFERENCES commission_referral_v3_tahawy_hold_lines(id),
  instrument_kind TEXT NOT NULL CHECK(instrument_kind IN ('cash_entitlement','tahawy_source_pool')),
  source_mechanism TEXT NOT NULL CHECK(source_mechanism IN ('vertical','horizontal')),
  amount_minor INTEGER,
  amount_tahawy TEXT,
  source_currency TEXT NOT NULL CHECK(source_currency='EGP'),
  source_minor_digits INTEGER NOT NULL CHECK(source_minor_digits=2),
  destination_key TEXT NOT NULL CHECK(length(trim(destination_key))>0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(claim_entry_id,instrument_kind),
  UNIQUE(source_entitlement_type,source_entitlement_id,instrument_kind),
  CHECK(
    (instrument_kind='cash_entitlement'
      AND amount_minor IS NOT NULL AND amount_minor>0
      AND amount_tahawy IS NULL
      AND source_entitlement_type='referral_v3_settlement_line'
      AND reserve_id IS NOT NULL)
    OR
    (instrument_kind='tahawy_source_pool'
      AND amount_minor IS NULL
      AND amount_tahawy IS NOT NULL
      AND length(amount_tahawy)>0
      AND amount_tahawy NOT GLOB '*[^0-9]*'
      AND amount_tahawy NOT GLOB '0*')
  )
);

CREATE TRIGGER trg_tahawy_compensation_case_event_order
BEFORE INSERT ON tahawy_aggregation_compensation_case_events
WHEN NEW.sequence<>COALESCE((
    SELECT MAX(sequence)+1 FROM tahawy_aggregation_compensation_case_events WHERE case_id=NEW.case_id
  ),1)
  OR (
    NEW.event_type='opened'
    AND (NEW.sequence<>1 OR NEW.actor_user_id IS NOT (
      SELECT requester_user_id FROM tahawy_aggregation_compensation_cases WHERE id=NEW.case_id
    ))
  )
  OR (
    NEW.event_type='approved'
    AND (
      NEW.sequence<>2
      OR NOT EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_case_events e
        WHERE e.case_id=NEW.case_id AND e.sequence=1 AND e.event_type='opened'
      )
      OR NOT EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_approvals a
        WHERE a.case_id=NEW.case_id AND a.approver_user_id=NEW.actor_user_id
      )
    )
  )
  OR (
    NEW.event_type='completed'
    AND (
      NEW.sequence<>3
      OR NOT EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_case_events e
        WHERE e.case_id=NEW.case_id AND e.sequence=2 AND e.event_type='approved'
      )
      OR NOT EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_return_entries r
        WHERE r.case_id=NEW.case_id
      )
    )
  )
  OR (
    NEW.event_type='rejected'
    AND (
      NEW.sequence<>2
      OR NOT EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_case_events e
        WHERE e.case_id=NEW.case_id AND e.sequence=1 AND e.event_type='opened'
      )
      OR EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_approvals a WHERE a.case_id=NEW.case_id
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY compensation case events must follow the guarded append-only lifecycle');
END;


CREATE TRIGGER trg_tahawy_compensation_return_guard
BEFORE INSERT ON tahawy_aggregation_compensation_return_entries
WHEN NOT EXISTS (
  SELECT 1
  FROM tahawy_aggregation_compensation_cases c
  JOIN tahawy_aggregation_compensation_approvals a ON a.case_id=c.id
  JOIN tahawy_aggregation_book_entries claim ON claim.id=c.claim_entry_id
  JOIN tahawy_aggregation_book_entries reversal
    ON reversal.id=NEW.reversal_entry_id
   AND reversal.entry_kind='reversal'
   AND reversal.compensates_entry_id=claim.id
  JOIN tahawy_aggregation_compensation_case_events approved_event
    ON approved_event.case_id=c.id
   AND approved_event.event_type='approved'
   AND approved_event.actor_user_id=a.approver_user_id
  WHERE c.id=NEW.case_id
    AND a.id=NEW.approval_id
    AND claim.entry_kind='claim'
    AND NEW.claim_entry_id=claim.id
    AND NEW.source_entitlement_type=c.source_entitlement_type
    AND NEW.source_entitlement_id=c.source_entitlement_id
    AND NEW.beneficiary_user_id=c.beneficiary_user_id
    AND NEW.source_settlement_id=c.source_settlement_id
    AND NEW.enrollment_id=c.enrollment_id
    AND NEW.reserve_id IS c.reserve_id
    AND NEW.hold_id=c.hold_id
    AND NEW.hold_line_id=c.hold_line_id
    AND NEW.source_currency=c.source_currency
    AND NEW.source_minor_digits=c.source_minor_digits
    AND (
      (
        NEW.instrument_kind='cash_entitlement'
        AND c.source_entitlement_type='referral_v3_settlement_line'
        AND c.amount_minor>0
        AND NEW.amount_minor=c.amount_minor
        AND NEW.amount_tahawy IS NULL
        AND NEW.source_mechanism=c.source_mechanism_minor
        AND NEW.destination_key='cash-entitlement:' || c.beneficiary_user_id || ':' || c.source_entitlement_id
      )
      OR
      (
        NEW.instrument_kind='tahawy_source_pool'
        AND NEW.amount_minor IS NULL
        AND NEW.amount_tahawy=c.amount_tahawy
        AND NEW.source_mechanism=c.source_mechanism_tahawy
        AND NEW.destination_key='tahawy-source-pool:' || c.enrollment_id || ':' || c.source_mechanism_tahawy
      )
    )
)
BEGIN
  SELECT RAISE(ABORT,'TAHAWY compensation return must match an independently approved exact claim reversal and source destination');
END;

CREATE TRIGGER trg_tahawy_compensation_cash_return_cap
BEFORE INSERT ON tahawy_aggregation_compensation_return_entries
WHEN NEW.instrument_kind='cash_entitlement'
 AND (
   SELECT COALESCE(SUM(e.amount_minor),0)
   FROM tahawy_aggregation_compensation_return_entries e
   WHERE e.reserve_id=NEW.reserve_id
     AND e.instrument_kind='cash_entitlement'
     AND e.source_mechanism=NEW.source_mechanism
 ) + NEW.amount_minor > (
   SELECT CASE NEW.source_mechanism
     WHEN 'vertical' THEN s.vertical_source_pool_minor
     ELSE s.horizontal_source_pool_minor
   END
   FROM commission_referral_v3_settlements s
   WHERE s.reserve_id=NEW.reserve_id
 )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY compensation cash returns exceed the exact original source mechanism pool');
END;

CREATE TRIGGER trg_tahawy_compensation_case_immutable
BEFORE UPDATE ON tahawy_aggregation_compensation_cases
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation case facts are immutable'); END;
CREATE TRIGGER trg_tahawy_compensation_case_no_delete
BEFORE DELETE ON tahawy_aggregation_compensation_cases
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation cases are append-only'); END;

CREATE TRIGGER trg_tahawy_compensation_case_event_immutable
BEFORE UPDATE ON tahawy_aggregation_compensation_case_events
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation case events are append-only'); END;
CREATE TRIGGER trg_tahawy_compensation_case_event_no_delete
BEFORE DELETE ON tahawy_aggregation_compensation_case_events
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation case events are append-only'); END;

CREATE TRIGGER trg_tahawy_compensation_approval_immutable
BEFORE UPDATE ON tahawy_aggregation_compensation_approvals
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation approvals are append-only'); END;
CREATE TRIGGER trg_tahawy_compensation_approval_no_delete
BEFORE DELETE ON tahawy_aggregation_compensation_approvals
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation approvals are append-only'); END;

CREATE TRIGGER trg_tahawy_compensation_return_immutable
BEFORE UPDATE ON tahawy_aggregation_compensation_return_entries
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation return entries are append-only'); END;
CREATE TRIGGER trg_tahawy_compensation_return_no_delete
BEFORE DELETE ON tahawy_aggregation_compensation_return_entries
BEGIN SELECT RAISE(ABORT,'TAHAWY compensation return entries are append-only'); END;

CREATE VIEW commission_referral_v3_compensation_cash_entitlements AS
SELECT id,case_id,claim_entry_id,reversal_entry_id,source_entitlement_id,
  beneficiary_user_id,source_mechanism,amount_minor,source_currency,source_minor_digits,
  destination_key,created_at
FROM tahawy_aggregation_compensation_return_entries
WHERE instrument_kind='cash_entitlement';

CREATE VIEW commission_referral_v3_compensation_tahawy_pool_return_entries AS
SELECT id,case_id,claim_entry_id,reversal_entry_id,source_entitlement_type,
  source_entitlement_id,enrollment_id,hold_id,hold_line_id,source_mechanism,
  amount_tahawy,destination_key,created_at
FROM tahawy_aggregation_compensation_return_entries
WHERE instrument_kind='tahawy_source_pool';

CREATE INDEX idx_tahawy_compensation_cases_requester
  ON tahawy_aggregation_compensation_cases(requester_user_id,created_at,id);
CREATE INDEX idx_tahawy_compensation_returns_reserve
  ON tahawy_aggregation_compensation_return_entries(reserve_id,source_mechanism,instrument_kind);
CREATE INDEX idx_tahawy_compensation_returns_hold
  ON tahawy_aggregation_compensation_return_entries(hold_id,source_mechanism,instrument_kind);

CREATE VIEW commission_referral_v3_compensation_reserve_balances AS
SELECT
  r.id AS reserve_id,
  s.id AS settlement_id,
  r.amount_minor AS original_reserved_minor,
  COALESCE(SUM(CASE WHEN e.source_mechanism='vertical' THEN e.amount_minor ELSE 0 END),0) AS vertical_returned_minor,
  COALESCE(SUM(CASE WHEN e.source_mechanism='horizontal' THEN e.amount_minor ELSE 0 END),0) AS horizontal_returned_minor,
  s.vertical_source_pool_minor-COALESCE(SUM(CASE WHEN e.source_mechanism='vertical' THEN e.amount_minor ELSE 0 END),0) AS vertical_remaining_minor,
  s.horizontal_source_pool_minor-COALESCE(SUM(CASE WHEN e.source_mechanism='horizontal' THEN e.amount_minor ELSE 0 END),0) AS horizontal_remaining_minor,
  r.amount_minor-COALESCE(SUM(e.amount_minor),0) AS remaining_reserved_minor
FROM commission_reserves r
JOIN commission_referral_v3_settlements s ON s.reserve_id=r.id
LEFT JOIN tahawy_aggregation_compensation_return_entries e
  ON e.reserve_id=r.id AND e.instrument_kind='cash_entitlement'
GROUP BY r.id,s.id,r.amount_minor;
