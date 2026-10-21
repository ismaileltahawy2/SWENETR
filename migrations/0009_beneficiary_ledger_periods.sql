-- Monthly roll-up records for the precision-aware beneficiary ledger.
-- This records accounting periods only; it does not initiate or authorize payouts.
CREATE TABLE IF NOT EXISTS beneficiary_ledger_periods (
  id TEXT PRIMARY KEY,
  beneficiary_id TEXT NOT NULL REFERENCES users(id),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  currency_minor_exponent INTEGER NOT NULL CHECK (currency_minor_exponent BETWEEN 0 AND 4),
  units_per_minor_unit TEXT NOT NULL DEFAULT '100000000'
    CHECK (units_per_minor_unit = '100000000'),
  scale_version TEXT NOT NULL DEFAULT 'internal-units-per-minor-v1',
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  opening_balance_units TEXT NOT NULL CHECK (
    opening_balance_units <> ''
    AND opening_balance_units NOT GLOB '*[^0-9]*'
    AND (opening_balance_units = '0' OR substr(opening_balance_units, 1, 1) BETWEEN '1' AND '9')
  ),
  earned_units TEXT NOT NULL CHECK (
    earned_units <> ''
    AND earned_units NOT GLOB '*[^0-9]*'
    AND (earned_units = '0' OR substr(earned_units, 1, 1) BETWEEN '1' AND '9')
  ),
  reversed_units TEXT NOT NULL CHECK (
    reversed_units <> ''
    AND reversed_units NOT GLOB '*[^0-9]*'
    AND (reversed_units = '0' OR substr(reversed_units, 1, 1) BETWEEN '1' AND '9')
  ),
  closing_balance_units TEXT NOT NULL CHECK (
    closing_balance_units <> ''
    AND closing_balance_units NOT GLOB '*[^0-9]*'
    AND (closing_balance_units = '0' OR substr(closing_balance_units, 1, 1) BETWEEN '1' AND '9')
  ),
  status TEXT NOT NULL CHECK (status IN ('open','closed','review_required')),
  rule_version TEXT NOT NULL,
  close_idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at TEXT,
  UNIQUE (beneficiary_id, currency, period_start, period_end),
  CHECK (period_start < period_end),
  CHECK ((status = 'closed' AND closed_at IS NOT NULL) OR status <> 'closed')
);

CREATE INDEX IF NOT EXISTS idx_beneficiary_ledger_periods_status
  ON beneficiary_ledger_periods(status, period_end);

CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_periods_no_delete
BEFORE DELETE ON beneficiary_ledger_periods
BEGIN
  SELECT RAISE(ABORT, 'ledger period records cannot be deleted; use a corrective period');
END;

CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_periods_closed_immutable
BEFORE UPDATE ON beneficiary_ledger_periods
WHEN OLD.status = 'closed'
BEGIN
  SELECT RAISE(ABORT, 'closed ledger periods are immutable; create a corrective period');
END;
