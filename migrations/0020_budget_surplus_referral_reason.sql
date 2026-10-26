-- Expand the immutable surplus ledger's reason vocabulary to cover the referral
-- disposition used by fulfillment when both referral mechanisms are conclusively
-- ineligible. Preserve every existing entry and recreate its indexes/triggers.
-- This is a schema-only correction; it does not establish eligibility or authorize payout.

CREATE TABLE budget_surplus_entries_replacement (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  source_bucket TEXT NOT NULL CHECK (source_bucket IN ('referral','association')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN (
    'no_verified_referral',
    'no_qualifying_referral_mechanism',
    'no_eligible_merchants',
    'fractional_minor_unit_remainder'
  )),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id, source_bucket, reason)
);

INSERT INTO budget_surplus_entries_replacement
  (id, allocation_id, source_bucket, amount_minor, currency, reason, created_at)
SELECT id, allocation_id, source_bucket, amount_minor, currency, reason, created_at
FROM budget_surplus_entries;

DROP TABLE budget_surplus_entries;

ALTER TABLE budget_surplus_entries_replacement RENAME TO budget_surplus_entries;

CREATE INDEX idx_budget_surplus_allocation
  ON budget_surplus_entries(allocation_id, source_bucket, created_at);

CREATE TRIGGER trg_budget_surplus_financial_facts_immutable
BEFORE UPDATE ON budget_surplus_entries
BEGIN
  SELECT RAISE(ABORT, 'budget surplus entries are immutable; use compensating entries');
END;

CREATE TRIGGER trg_budget_surplus_no_delete
BEFORE DELETE ON budget_surplus_entries
BEGIN
  SELECT RAISE(ABORT, 'budget surplus entries cannot be deleted; use compensating entries');
END;
