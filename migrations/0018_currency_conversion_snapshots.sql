-- Immutable, auditable exchange-rate snapshots for cross-currency reporting and settlement.
-- Rates are stored as target major units per one source major unit, scaled by 1e8.
-- Conversion arithmetic must use integer/rational helpers and each currency's minor-unit exponent.
CREATE TABLE IF NOT EXISTS exchange_rate_snapshots (
  id TEXT PRIMARY KEY,
  source_currency TEXT NOT NULL CHECK (
    length(source_currency) = 3 AND source_currency GLOB '[A-Z][A-Z][A-Z]'
  ),
  target_currency TEXT NOT NULL CHECK (
    length(target_currency) = 3 AND target_currency GLOB '[A-Z][A-Z][A-Z]'
  ),
  rate_scaled INTEGER NOT NULL CHECK (rate_scaled > 0),
  rate_scale INTEGER NOT NULL DEFAULT 100000000 CHECK (rate_scale = 100000000),
  rate_source TEXT NOT NULL CHECK (length(trim(rate_source)) > 0),
  source_reference TEXT,
  effective_at TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (source_currency <> target_currency OR rate_scaled = rate_scale)
);

CREATE INDEX IF NOT EXISTS idx_exchange_rate_snapshots_pair_time
  ON exchange_rate_snapshots(source_currency, target_currency, effective_at);

-- A conversion record binds a particular amount to the exact rate snapshot used.
-- No FX record itself moves money; settlement remains a separate controlled workflow.
CREATE TABLE IF NOT EXISTS currency_conversions (
  id TEXT PRIMARY KEY,
  rate_snapshot_id TEXT NOT NULL REFERENCES exchange_rate_snapshots(id),
  purpose TEXT NOT NULL CHECK (purpose IN ('reporting','comparison','settlement')),
  reference_type TEXT NOT NULL CHECK (length(trim(reference_type)) > 0),
  reference_id TEXT NOT NULL CHECK (length(trim(reference_id)) > 0),
  source_amount_minor INTEGER NOT NULL CHECK (source_amount_minor >= 0),
  source_currency TEXT NOT NULL CHECK (
    length(source_currency) = 3 AND source_currency GLOB '[A-Z][A-Z][A-Z]'
  ),
  target_amount_minor INTEGER NOT NULL CHECK (target_amount_minor >= 0),
  target_currency TEXT NOT NULL CHECK (
    length(target_currency) = 3 AND target_currency GLOB '[A-Z][A-Z][A-Z]'
  ),
  source_minor_digits INTEGER NOT NULL CHECK (source_minor_digits BETWEEN 0 AND 4),
  target_minor_digits INTEGER NOT NULL CHECK (target_minor_digits BETWEEN 0 AND 4),
  rounding_rule TEXT NOT NULL CHECK (rounding_rule IN ('half_up','half_even','down')),
  conversion_rule_version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (source_currency <> target_currency OR (
    source_amount_minor = target_amount_minor
    AND source_minor_digits = target_minor_digits
  )),
  UNIQUE (purpose, reference_type, reference_id, rate_snapshot_id)
);

CREATE INDEX IF NOT EXISTS idx_currency_conversions_reference
  ON currency_conversions(reference_type, reference_id, purpose);

CREATE TRIGGER IF NOT EXISTS trg_exchange_rate_snapshots_no_update
BEFORE UPDATE ON exchange_rate_snapshots
BEGIN
  SELECT RAISE(ABORT, 'exchange rate snapshots are immutable; capture a new snapshot');
END;

CREATE TRIGGER IF NOT EXISTS trg_exchange_rate_snapshots_no_delete
BEFORE DELETE ON exchange_rate_snapshots
BEGIN
  SELECT RAISE(ABORT, 'exchange rate snapshots cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_currency_conversions_no_update
BEFORE UPDATE ON currency_conversions
BEGIN
  SELECT RAISE(ABORT, 'currency conversion records are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_currency_conversions_no_delete
BEFORE DELETE ON currency_conversions
BEGIN
  SELECT RAISE(ABORT, 'currency conversion records cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_currency_conversion_matches_snapshot
BEFORE INSERT ON currency_conversions
WHEN NOT EXISTS (
  SELECT 1
  FROM exchange_rate_snapshots s
  WHERE s.id = NEW.rate_snapshot_id
    AND s.source_currency = NEW.source_currency
    AND s.target_currency = NEW.target_currency
)
BEGIN
  SELECT RAISE(ABORT, 'currency conversion must match its exchange-rate snapshot');
END;
