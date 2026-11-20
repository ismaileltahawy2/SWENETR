-- Owner-approved Budget Surplus correction protocol.
-- Original entries remain immutable. A correction is a linked, full-amount
-- reversing entry and is effective in the balance only after independent audit.
CREATE TABLE IF NOT EXISTS budget_surplus_correction_requests (
  id TEXT PRIMARY KEY,
  original_entry_id TEXT NOT NULL REFERENCES budget_surplus_entries(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  requester_user_id TEXT NOT NULL REFERENCES users(id),
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor)='integer' AND amount_minor > 0 AND amount_minor <= 9007199254740991),
  currency TEXT NOT NULL,
  reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) > 0),
  reason_text TEXT NOT NULL CHECK (length(trim(reason_text)) > 0),
  evidence_refs_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(evidence_refs_json) AND json_type(evidence_refs_json)='array'),
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (id, original_entry_id)
);

CREATE INDEX IF NOT EXISTS idx_budget_surplus_correction_requests_status
  ON budget_surplus_correction_requests(status, created_at, id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_budget_surplus_correction_one_open_per_source
  ON budget_surplus_correction_requests(original_entry_id)
  WHERE status IN ('pending','approved');

CREATE TABLE IF NOT EXISTS budget_surplus_correction_approvals (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE REFERENCES budget_surplus_correction_requests(id),
  approver_user_id TEXT NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (decision IN ('approved','rejected')),
  decision_reason TEXT NOT NULL CHECK (length(trim(decision_reason)) > 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS budget_surplus_correction_entries (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE REFERENCES budget_surplus_correction_requests(id),
  approval_id TEXT NOT NULL UNIQUE REFERENCES budget_surplus_correction_approvals(id),
  original_entry_id TEXT NOT NULL UNIQUE REFERENCES budget_surplus_entries(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  bucket_key TEXT NOT NULL CHECK (bucket_key IN ('referral','association','other')),
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor)='integer' AND amount_minor > 0 AND amount_minor <= 9007199254740991),
  currency TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  executor_user_id TEXT NOT NULL REFERENCES users(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS budget_surplus_correction_audits (
  id TEXT PRIMARY KEY,
  correction_entry_id TEXT NOT NULL REFERENCES budget_surplus_correction_entries(id),
  audit_sequence INTEGER NOT NULL CHECK (typeof(audit_sequence)='integer' AND audit_sequence > 0),
  auditor_user_id TEXT NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (decision IN ('verified','exception')),
  audit_reason TEXT NOT NULL CHECK (length(trim(audit_reason)) > 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (correction_entry_id, audit_sequence)
);

CREATE INDEX IF NOT EXISTS idx_budget_surplus_correction_audits_latest
  ON budget_surplus_correction_audits(correction_entry_id, audit_sequence DESC);

-- Request must point to the exact original amount, currency, allocation and bucket.
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_request_matches_source
BEFORE INSERT ON budget_surplus_correction_requests
WHEN NOT EXISTS (
  SELECT 1 FROM budget_surplus_entries e
  JOIN commission_allocations a ON a.id=e.allocation_id
  JOIN orders o ON o.id=a.order_id
  JOIN users u ON u.id=NEW.requester_user_id
  WHERE e.id=NEW.original_entry_id
    AND e.allocation_id=NEW.allocation_id
    AND e.amount_minor=NEW.amount_minor
    AND e.currency=NEW.currency
    AND o.merchant_id=NEW.requester_user_id
    AND o.status='fulfilled'
    AND u.role='merchant'
)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction request must match the exact original entry amount, currency and allocation');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_request_no_replace
BEFORE INSERT ON budget_surplus_correction_requests
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_correction_requests r
  WHERE r.id=NEW.id OR r.idempotency_key=NEW.idempotency_key
)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction request identity cannot be replaced');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_request_update
BEFORE UPDATE ON budget_surplus_correction_requests
WHEN NEW.id IS NOT OLD.id
  OR NEW.original_entry_id IS NOT OLD.original_entry_id
  OR NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.requester_user_id IS NOT OLD.requester_user_id
  OR NEW.amount_minor IS NOT OLD.amount_minor
  OR NEW.currency IS NOT OLD.currency
  OR NEW.reason_code IS NOT OLD.reason_code
  OR NEW.reason_text IS NOT OLD.reason_text
  OR NEW.evidence_refs_json IS NOT OLD.evidence_refs_json
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.created_at IS NOT OLD.created_at
  OR OLD.status <> 'pending'
  OR NEW.status NOT IN ('approved','rejected')
  OR NOT EXISTS (
    SELECT 1 FROM budget_surplus_correction_approvals a
    WHERE a.request_id=OLD.id AND a.decision=NEW.status
  )
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction request permits only an approval-backed pending-to-terminal transition');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_request_no_delete
BEFORE DELETE ON budget_surplus_correction_requests
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction requests are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_approval_guards
BEFORE INSERT ON budget_surplus_correction_approvals
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_correction_approvals a
  WHERE a.id=NEW.id OR a.request_id=NEW.request_id OR a.idempotency_key=NEW.idempotency_key
)
OR NOT EXISTS (
  SELECT 1 FROM budget_surplus_correction_requests r
  WHERE r.id=NEW.request_id AND r.status='pending'
    AND r.requester_user_id<>NEW.approver_user_id
)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction approval requires a pending request and an independent approver');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_approval_no_update
BEFORE UPDATE ON budget_surplus_correction_approvals
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction approvals are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_approval_no_delete
BEFORE DELETE ON budget_surplus_correction_approvals
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction approvals cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_entry_guards
BEFORE INSERT ON budget_surplus_correction_entries
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_correction_entries c
  WHERE c.id=NEW.id OR c.request_id=NEW.request_id
     OR c.original_entry_id=NEW.original_entry_id
     OR c.approval_id=NEW.approval_id
     OR c.idempotency_key=NEW.idempotency_key
)
OR NOT EXISTS (
  SELECT 1
  FROM budget_surplus_correction_requests r
  JOIN budget_surplus_correction_approvals a ON a.request_id=r.id
  JOIN budget_surplus_entries e ON e.id=r.original_entry_id
  WHERE r.id=NEW.request_id
    AND a.id=NEW.approval_id
    AND a.decision='approved'
    AND r.status='approved'
    AND r.original_entry_id=NEW.original_entry_id
    AND r.allocation_id=NEW.allocation_id
    AND r.amount_minor=NEW.amount_minor
    AND r.currency=NEW.currency
    AND e.bucket_key=NEW.bucket_key
    AND r.reason_code=NEW.reason_code
    AND e.amount_minor=NEW.amount_minor
    AND e.currency=NEW.currency
    AND e.allocation_id=NEW.allocation_id
    AND r.requester_user_id<>a.approver_user_id
    AND NEW.executor_user_id<>r.requester_user_id
    AND NEW.executor_user_id<>a.approver_user_id
)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus reversal requires exact source matching, approved independent review and a separate executor');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_entry_no_update
BEFORE UPDATE ON budget_surplus_correction_entries
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction entries are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_entry_no_delete
BEFORE DELETE ON budget_surplus_correction_entries
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction entries cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_audit_guards
BEFORE INSERT ON budget_surplus_correction_audits
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_correction_audits a
  WHERE a.id=NEW.id OR a.idempotency_key=NEW.idempotency_key
)
OR NEW.audit_sequence <> (
  SELECT COALESCE(MAX(a.audit_sequence),0)+1
  FROM budget_surplus_correction_audits a
  WHERE a.correction_entry_id=NEW.correction_entry_id
)
OR NOT EXISTS (
  SELECT 1
  FROM budget_surplus_correction_entries c
  JOIN budget_surplus_correction_requests r ON r.id=c.request_id
  JOIN budget_surplus_correction_approvals a ON a.id=c.approval_id
  WHERE c.id=NEW.correction_entry_id
    AND NEW.auditor_user_id<>r.requester_user_id
    AND NEW.auditor_user_id<>a.approver_user_id
    AND NEW.auditor_user_id<>c.executor_user_id
)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction audit requires an independent auditor');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_audit_no_update
BEFORE UPDATE ON budget_surplus_correction_audits
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction audit records are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_correction_audit_no_delete
BEFORE DELETE ON budget_surplus_correction_audits
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus correction audit records cannot be deleted');
END;

-- This is the only balance-facing projection for a future correction-aware reader.
-- A reversal offsets the original only after an independent 'verified' audit.
CREATE VIEW IF NOT EXISTS budget_surplus_effective_entries AS
SELECT
  e.id AS entry_id,
  e.id AS original_entry_id,
  e.allocation_id,
  e.bucket_key,
  e.currency,
  e.amount_minor AS signed_amount_minor,
  'original' AS entry_kind,
  e.created_at
FROM budget_surplus_entries e
UNION ALL
SELECT
  c.id AS entry_id,
  c.original_entry_id,
  c.allocation_id,
  c.bucket_key,
  c.currency,
  -c.amount_minor AS signed_amount_minor,
  'verified_reversal' AS entry_kind,
  c.created_at
FROM budget_surplus_correction_entries c
JOIN budget_surplus_correction_audits a
  ON a.correction_entry_id=c.id
 AND a.audit_sequence=(
   SELECT MAX(latest.audit_sequence)
   FROM budget_surplus_correction_audits latest
   WHERE latest.correction_entry_id=c.id
 )
 AND a.decision='verified';
