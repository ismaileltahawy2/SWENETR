-- Auditable fine-gold reference prices for the last-resort FX bridge.
-- Prices are quoted as currency minor units per gram of fine gold, scaled by 1e8.
-- This is a valuation bridge, not a claim that settlement occurs in physical gold.
CREATE TABLE IF NOT EXISTS gold_reference_price_snapshots (
  id TEXT PRIMARY KEY,
  currency TEXT NOT NULL CHECK (
    length(currency) = 3 AND currency GLOB '[A-Z][A-Z][A-Z]'
  ),
  minor_digits INTEGER NOT NULL CHECK (minor_digits BETWEEN 0 AND 4),
  gold_purity_ppm INTEGER NOT NULL DEFAULT 999999 CHECK (gold_purity_ppm = 999999),
  price_minor_per_gram_scaled INTEGER NOT NULL CHECK (price_minor_per_gram_scaled > 0),
  price_scale INTEGER NOT NULL DEFAULT 100000000 CHECK (price_scale = 100000000),
  rate_source TEXT NOT NULL CHECK (length(trim(rate_source)) > 0),
  source_reference TEXT,
  effective_at TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(currency, effective_at, rate_source)
);

CREATE INDEX IF NOT EXISTS idx_gold_reference_price_currency_time
  ON gold_reference_price_snapshots(currency, effective_at);

CREATE TRIGGER IF NOT EXISTS trg_gold_reference_prices_no_update
BEFORE UPDATE ON gold_reference_price_snapshots
BEGIN
  SELECT RAISE(ABORT, 'gold reference price snapshots are immutable; capture a new snapshot');
END;

CREATE TRIGGER IF NOT EXISTS trg_gold_reference_prices_no_delete
BEFORE DELETE ON gold_reference_price_snapshots
BEGIN
  SELECT RAISE(ABORT, 'gold reference price snapshots cannot be deleted');
END;

-- Both currency gold-price snapshots must be captured from documented sources
-- for the same effective instant before the application may use this fallback.
CREATE TABLE IF NOT EXISTS gold_reference_conversions (
  id TEXT PRIMARY KEY,
  source_price_snapshot_id TEXT NOT NULL REFERENCES gold_reference_price_snapshots(id),
  target_price_snapshot_id TEXT NOT NULL REFERENCES gold_reference_price_snapshots(id),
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
  rounding_rule TEXT NOT NULL CHECK (rounding_rule IN ('half_up','half_even','down')),
  conversion_rule_version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(purpose, reference_type, reference_id, source_price_snapshot_id, target_price_snapshot_id)
);

CREATE TRIGGER IF NOT EXISTS trg_gold_reference_conversion_matches_snapshots
BEFORE INSERT ON gold_reference_conversions
WHEN NOT EXISTS (
  SELECT 1
  FROM gold_reference_price_snapshots source
  JOIN gold_reference_price_snapshots target
  WHERE source.id = NEW.source_price_snapshot_id
    AND target.id = NEW.target_price_snapshot_id
    AND source.currency = NEW.source_currency
    AND target.currency = NEW.target_currency
    AND source.minor_digits BETWEEN 0 AND 4
    AND target.minor_digits BETWEEN 0 AND 4
    AND source.effective_at = target.effective_at
)
BEGIN
  SELECT RAISE(ABORT, 'gold fallback requires matching currencies and same effective timestamp');
END;

CREATE TRIGGER IF NOT EXISTS trg_gold_reference_conversions_no_update
BEFORE UPDATE ON gold_reference_conversions
BEGIN
  SELECT RAISE(ABORT, 'gold reference conversions are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_gold_reference_conversions_no_delete
BEFORE DELETE ON gold_reference_conversions
BEGIN
  SELECT RAISE(ABORT, 'gold reference conversions cannot be deleted');
END;
