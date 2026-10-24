-- A reference + purpose + rate snapshot identifies one logical conversion.
-- Replaying the exact same request is a duplicate; reusing that identity with
-- different amounts, precision, rounding, or rule version is a conflict.
-- Both cases abort at the database boundary instead of silently accepting a
-- second, potentially inconsistent result.
CREATE TRIGGER IF NOT EXISTS trg_currency_conversion_reject_duplicate_identity
BEFORE INSERT ON currency_conversions
WHEN EXISTS (
  SELECT 1
  FROM currency_conversions existing
  WHERE existing.purpose = NEW.purpose
    AND existing.reference_type = NEW.reference_type
    AND existing.reference_id = NEW.reference_id
    AND existing.rate_snapshot_id = NEW.rate_snapshot_id
)
BEGIN
  SELECT RAISE(ABORT, 'currency conversion identity already exists; do not replay or mutate the same logical conversion');
END;

-- Conversion results must preserve the identity rate when both currencies are
-- the same. The table CHECK already binds amounts and precision; this trigger
-- additionally makes the expected snapshot rate explicit at the conversion boundary.
CREATE TRIGGER IF NOT EXISTS trg_currency_conversion_identity_snapshot_rate
BEFORE INSERT ON currency_conversions
WHEN NEW.source_currency = NEW.target_currency
  AND NOT EXISTS (
    SELECT 1
    FROM exchange_rate_snapshots s
    WHERE s.id = NEW.rate_snapshot_id
      AND s.rate_scaled = s.rate_scale
  )
BEGIN
  SELECT RAISE(ABORT, 'same-currency conversion requires an identity-rate snapshot');
END;
