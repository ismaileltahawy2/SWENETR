-- Approved owner rule (2026-10-20): amounts confirmed not owed to any party flow directly
-- to SWENETR budget surplus. Unresolved claims remain held for review, not treated as surplus.
CREATE TABLE IF NOT EXISTS budget_surplus_entries (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  source_bucket TEXT NOT NULL CHECK (source_bucket IN ('referral','association')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN (
    'no_verified_referral',
    'no_eligible_merchants',
    'fractional_minor_unit_remainder'
  )),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id, source_bucket, reason)
);

CREATE INDEX IF NOT EXISTS idx_budget_surplus_allocation
  ON budget_surplus_entries(allocation_id, source_bucket, created_at);

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_financial_facts_immutable
BEFORE UPDATE ON budget_surplus_entries
BEGIN
  SELECT RAISE(ABORT, 'budget surplus entries are immutable; use compensating entries');
END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_no_delete
BEFORE DELETE ON budget_surplus_entries
BEGIN
  SELECT RAISE(ABORT, 'budget surplus entries cannot be deleted; use compensating entries');
END;
