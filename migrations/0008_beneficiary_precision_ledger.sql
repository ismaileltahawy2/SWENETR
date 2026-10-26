-- Additive schema for SWENETR's owner-approved precision-aware beneficiary ledger.
-- amount_units is canonical decimal TEXT: D1's JS binding does not accept BigInt,
-- and Number cannot safely represent all values at this scale. Never reinterpret *_minor.
CREATE TABLE IF NOT EXISTS beneficiary_ledger_entries (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  beneficiary_id TEXT NOT NULL REFERENCES users(id),
  mechanism TEXT NOT NULL CHECK (mechanism IN (
    'generation_tree',
    'merchant_reroute',
    'association',
    'project',
    'compensation'
  )),
  entry_kind TEXT NOT NULL CHECK (entry_kind IN ('earning','reversal','adjustment')),
  amount_units TEXT NOT NULL CHECK (
    amount_units <> ''
    AND amount_units <> '0'
    AND amount_units NOT GLOB '*[^0-9]*'
    AND (amount_units = '0' OR substr(amount_units, 1, 1) BETWEEN '1' AND '9')
  ),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  currency_minor_exponent INTEGER NOT NULL CHECK (currency_minor_exponent BETWEEN 0 AND 4),
  units_per_minor_unit TEXT NOT NULL DEFAULT '100000000'
    CHECK (units_per_minor_unit = '100000000'),
  scale_version TEXT NOT NULL DEFAULT 'internal-units-per-minor-v1',
  rule_version TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  reverses_entry_id TEXT REFERENCES beneficiary_ledger_entries(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (entry_kind = 'earning' AND reverses_entry_id IS NULL)
    OR entry_kind IN ('reversal','adjustment')
  )
);

CREATE INDEX IF NOT EXISTS idx_beneficiary_ledger_beneficiary_currency
  ON beneficiary_ledger_entries(beneficiary_id, currency, created_at);

CREATE INDEX IF NOT EXISTS idx_beneficiary_ledger_allocation
  ON beneficiary_ledger_entries(allocation_id, mechanism);

CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_entries_no_update
BEFORE UPDATE ON beneficiary_ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'beneficiary ledger entries are immutable; use compensating entries');
END;

CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_entries_no_delete
BEFORE DELETE ON beneficiary_ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'beneficiary ledger entries cannot be deleted; use compensating entries');
END;

-- A reversal must point to an existing earning for the same beneficiary and
-- currency scale. It cannot reverse another reversal or an unrelated ledger entry.
CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_reversal_valid
BEFORE INSERT ON beneficiary_ledger_entries
WHEN NEW.entry_kind = 'reversal'
BEGIN
  SELECT CASE
    WHEN NEW.reverses_entry_id IS NULL
      THEN RAISE(ABORT, 'reversal requires reverses_entry_id')
    WHEN NOT EXISTS (
      SELECT 1
      FROM beneficiary_ledger_entries original
      WHERE original.id = NEW.reverses_entry_id
        AND original.entry_kind = 'earning'
        AND original.beneficiary_id = NEW.beneficiary_id
        AND original.currency = NEW.currency
        AND original.currency_minor_exponent = NEW.currency_minor_exponent
        AND original.units_per_minor_unit = NEW.units_per_minor_unit
        AND original.scale_version = NEW.scale_version
      )
      THEN RAISE(ABORT, 'reversal must reference an earning for the same beneficiary and currency scale')
  END;
END;
