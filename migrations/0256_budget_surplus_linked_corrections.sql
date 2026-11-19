-- Owner-approved Budget Surplus correction policy.
-- Original surplus entries remain immutable. A correction is a separately
-- approved, source-linked debit record; cash and TAHAWY remain distinct.
CREATE TABLE IF NOT EXISTS budget_surplus_correction_cases (
  id TEXT PRIMARY KEY,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('cash_minor','tahawy')),
  source_entry_id TEXT NOT NULL,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  component_key TEXT NOT NULL,
  currency TEXT NOT NULL,
  source_amount_text TEXT NOT NULL CHECK (length(source_amount_text)>0 AND source_amount_text NOT GLOB '*[^0-9]*' AND source_amount_text NOT GLOB '0*'),
  correction_amount_text TEXT NOT NULL CHECK (length(correction_amount_text)>0 AND correction_amount_text NOT GLOB '*[^0-9]*' AND correction_amount_text NOT GLOB '0*'),
  requester_user_id TEXT NOT NULL,
  request_reason TEXT NOT NULL CHECK (length(trim(request_reason))>=10),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (source_kind,source_entry_id,id)
);

CREATE INDEX IF NOT EXISTS idx_budget_surplus_correction_source
  ON budget_surplus_correction_cases(source_kind,source_entry_id,created_at);

CREATE TABLE IF NOT EXISTS budget_surplus_correction_approvals (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL UNIQUE REFERENCES budget_surplus_correction_cases(id),
  approver_user_id TEXT NOT NULL,
  approval_reason TEXT NOT NULL CHECK (length(trim(approval_reason))>=10),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS budget_surplus_correction_reversal_entries (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL UNIQUE REFERENCES budget_surplus_correction_cases(id),
  source_kind TEXT NOT NULL CHECK (source_kind IN ('cash_minor','tahawy')),
  source_entry_id TEXT NOT NULL,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  component_key TEXT NOT NULL,
  currency TEXT NOT NULL,
  amount_text TEXT NOT NULL CHECK (length(amount_text)>0 AND amount_text NOT GLOB '*[^0-9]*' AND amount_text NOT GLOB '0*'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_budget_surplus_correction_reversals_source
  ON budget_surplus_correction_reversal_entries(source_kind,source_entry_id,created_at);

CREATE TABLE IF NOT EXISTS budget_surplus_correction_events (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES budget_surplus_correction_cases(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('requested','approved','reversed')),
  actor_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_budget_surplus_correction_events_case
  ON budget_surplus_correction_events(case_id,created_at,id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_budget_surplus_correction_events_once
  ON budget_surplus_correction_events(case_id,event_type);

-- A request snapshots the exact original immutable surplus entry. No cross-ledger
-- correction, component substitution, or currency substitution is permitted.
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_case_source_snapshot
BEFORE INSERT ON budget_surplus_correction_cases
WHEN NOT (
  (NEW.source_kind='cash_minor' AND EXISTS (
    SELECT 1 FROM budget_surplus_entries s
    WHERE s.id=NEW.source_entry_id AND s.allocation_id=NEW.allocation_id
      AND s.bucket_key=NEW.component_key AND s.currency=NEW.currency
      AND CAST(s.amount_minor AS TEXT)=NEW.source_amount_text
  ))
  OR
  (NEW.source_kind='tahawy' AND EXISTS (
    SELECT 1 FROM budget_surplus_tahawy_entries s
    WHERE s.id=NEW.source_entry_id AND s.allocation_id=NEW.allocation_id
      AND s.component_key=NEW.component_key AND s.currency=NEW.currency
      AND s.amount_tahawy=NEW.source_amount_text
  ))
)
BEGIN
  SELECT RAISE(ABORT,'Budget Surplus correction must snapshot the exact immutable source entry');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_case_amount_within_source
BEFORE INSERT ON budget_surplus_correction_cases
WHEN length(NEW.correction_amount_text)>length(NEW.source_amount_text)
 OR (length(NEW.correction_amount_text)=length(NEW.source_amount_text)
     AND NEW.correction_amount_text>NEW.source_amount_text)
BEGIN
  SELECT RAISE(ABORT,'Budget Surplus correction amount cannot exceed its original source amount');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_approval_independent
BEFORE INSERT ON budget_surplus_correction_approvals
WHEN NOT EXISTS (
  SELECT 1 FROM budget_surplus_correction_cases c
  WHERE c.id=NEW.case_id AND c.requester_user_id<>NEW.approver_user_id
)
BEGIN
  SELECT RAISE(ABORT,'Budget Surplus correction requires approval by an actor independent from the requester');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_approval_requires_request
BEFORE INSERT ON budget_surplus_correction_approvals
WHEN NOT EXISTS (
  SELECT 1 FROM budget_surplus_correction_cases c
  JOIN budget_surplus_correction_events e
    ON e.case_id=c.id AND e.event_type='requested'
   AND e.actor_user_id=c.requester_user_id
  WHERE c.id=NEW.case_id
)
BEGIN
  SELECT RAISE(ABORT,'Budget Surplus correction approval requires a recorded request event');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_request_event_actor
BEFORE INSERT ON budget_surplus_correction_events
WHEN NEW.event_type='requested'
 AND NOT EXISTS (
   SELECT 1 FROM budget_surplus_correction_cases c
   WHERE c.id=NEW.case_id AND c.requester_user_id=NEW.actor_user_id
 )
BEGIN
  SELECT RAISE(ABORT,'Budget Surplus correction request event actor must match the requester');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_approval_event_actor
BEFORE INSERT ON budget_surplus_correction_events
WHEN NEW.event_type='approved'
 AND NOT EXISTS (
   SELECT 1 FROM budget_surplus_correction_approvals a
   WHERE a.case_id=NEW.case_id AND a.approver_user_id=NEW.actor_user_id
 )
BEGIN
  SELECT RAISE(ABORT,'Budget Surplus correction approval event actor must match the independent approver');
END;

-- Exact decimal-string aggregate cap; this works for both minor-unit and
-- arbitrary-precision TAHAWY values without SQLite integer/REAL overflow.
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_reversal_guard
BEFORE INSERT ON budget_surplus_correction_reversal_entries
WHEN NOT EXISTS (
  SELECT 1 FROM budget_surplus_correction_cases c
  JOIN budget_surplus_correction_approvals a ON a.case_id=c.id
  JOIN budget_surplus_correction_events approved
    ON approved.case_id=c.id AND approved.event_type='approved'
   AND approved.actor_user_id=a.approver_user_id
  WHERE c.id=NEW.case_id
    AND c.source_kind=NEW.source_kind
    AND c.source_entry_id=NEW.source_entry_id
    AND c.allocation_id=NEW.allocation_id
    AND c.component_key=NEW.component_key
    AND c.currency=NEW.currency
    AND c.correction_amount_text=NEW.amount_text
)
OR EXISTS (
  SELECT 1
  FROM budget_surplus_correction_cases c
  WHERE c.id=NEW.case_id
    AND c.source_kind=NEW.source_kind
    AND c.source_entry_id=NEW.source_entry_id
    AND c.allocation_id=NEW.allocation_id
    AND c.component_key=NEW.component_key
    AND c.currency=NEW.currency
    AND (
      WITH RECURSIVE
      items AS (
        SELECT row_number() OVER (ORDER BY id) AS rn, amount_text AS amount
        FROM (
          SELECT id,amount_text FROM budget_surplus_correction_reversal_entries
          WHERE source_kind=NEW.source_kind AND source_entry_id=NEW.source_entry_id
          UNION ALL SELECT NEW.id,NEW.amount_text
        )
      ),
      sum_state(rn,digit_pos,sum_text,carry,partial_text) AS (
        SELECT 1,1,'0',0,'' WHERE EXISTS (SELECT 1 FROM items)
        UNION ALL
        SELECT
          CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN s.rn+1 ELSE s.rn END,
          CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN 1 ELSE s.digit_pos+1 END,
          CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN s.partial_text ELSE s.sum_text END,
          CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN 0 ELSE (
            CAST(CASE WHEN s.digit_pos<=length(s.sum_text) THEN substr(s.sum_text,length(s.sum_text)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
            + CAST(CASE WHEN s.digit_pos<=length(i.amount) THEN substr(i.amount,length(i.amount)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
            + s.carry
          ) / 10 END,
          CASE WHEN s.digit_pos>max(length(s.sum_text),length(i.amount)) AND s.carry=0 THEN '' ELSE CAST((
            CAST(CASE WHEN s.digit_pos<=length(s.sum_text) THEN substr(s.sum_text,length(s.sum_text)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
            + CAST(CASE WHEN s.digit_pos<=length(i.amount) THEN substr(i.amount,length(i.amount)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
            + s.carry
          ) % 10 AS TEXT)||s.partial_text END
        FROM sum_state s JOIN items i ON i.rn=s.rn
      )
      SELECT 1 FROM sum_state
      WHERE rn=(SELECT count(*)+1 FROM items) AND digit_pos=1 AND carry=0 AND partial_text=''
        AND (
          length(sum_text)>length(c.source_amount_text)
          OR (length(sum_text)=length(c.source_amount_text) AND sum_text>c.source_amount_text)
        )
    )
)
BEGIN
  SELECT RAISE(ABORT,'Budget Surplus correction reversals exceed the exact remaining amount of the original source entry or lack independent approval');
END;

-- Only the approved, exact reversal can close a correction case.
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_reversed_event_guard
BEFORE INSERT ON budget_surplus_correction_events
WHEN NEW.event_type='reversed'
 AND NOT EXISTS (
   SELECT 1 FROM budget_surplus_correction_cases c
   JOIN budget_surplus_correction_approvals a ON a.case_id=c.id
   JOIN budget_surplus_correction_reversal_entries r ON r.case_id=c.id
   WHERE c.id=NEW.case_id AND NEW.actor_user_id=a.approver_user_id
     AND EXISTS (
       SELECT 1 FROM budget_surplus_correction_events approved
       WHERE approved.case_id=c.id AND approved.event_type='approved'
         AND approved.actor_user_id=a.approver_user_id
     )
     AND r.source_kind=c.source_kind AND r.source_entry_id=c.source_entry_id
     AND r.allocation_id=c.allocation_id AND r.component_key=c.component_key
     AND r.currency=c.currency AND r.amount_text=c.correction_amount_text
 )
BEGIN
  SELECT RAISE(ABORT,'Budget Surplus correction cannot complete without its independently approved exact linked reversal');
END;

-- Append-only audit evidence. Original source rows are never changed/deleted.
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_cases_immutable
BEFORE UPDATE ON budget_surplus_correction_cases
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction request facts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_cases_no_delete
BEFORE DELETE ON budget_surplus_correction_cases
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction requests cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_approvals_immutable
BEFORE UPDATE ON budget_surplus_correction_approvals
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction approvals are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_approvals_no_delete
BEFORE DELETE ON budget_surplus_correction_approvals
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction approvals cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_reversals_immutable
BEFORE UPDATE ON budget_surplus_correction_reversal_entries
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction reversals are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_reversals_no_delete
BEFORE DELETE ON budget_surplus_correction_reversal_entries
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction reversals cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_events_immutable
BEFORE UPDATE ON budget_surplus_correction_events
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction events are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_events_no_delete
BEFORE DELETE ON budget_surplus_correction_events
BEGIN SELECT RAISE(ABORT,'Budget Surplus correction events cannot be deleted'); END;
