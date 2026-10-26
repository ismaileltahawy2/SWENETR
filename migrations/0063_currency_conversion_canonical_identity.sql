-- Logical conversion identities must be canonical to avoid whitespace variants
-- creating separate records for what callers intended as the same reference.
CREATE TRIGGER IF NOT EXISTS trg_currency_conversion_canonical_identity
BEFORE INSERT ON currency_conversions
WHEN NEW.reference_type <> trim(NEW.reference_type)
  OR NEW.reference_id <> trim(NEW.reference_id)
BEGIN
  SELECT RAISE(ABORT, 'currency conversion reference identity must not contain surrounding whitespace');
END;
