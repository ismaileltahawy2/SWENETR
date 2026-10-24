-- Same-currency gold-reference conversions must be identities. A valuation
-- bridge must never alter an amount when source and target currency are equal.
CREATE TRIGGER IF NOT EXISTS trg_gold_reference_conversion_same_currency_identity
BEFORE INSERT ON gold_reference_conversions
WHEN NEW.source_currency = NEW.target_currency
  AND (
    NEW.source_amount_minor <> NEW.target_amount_minor
    OR NOT EXISTS (
      SELECT 1
      FROM gold_reference_price_snapshots source
      JOIN gold_reference_price_snapshots target
        ON target.id = NEW.target_price_snapshot_id
      WHERE source.id = NEW.source_price_snapshot_id
        AND source.currency = NEW.source_currency
        AND target.currency = NEW.target_currency
        AND source.minor_digits = target.minor_digits
        AND source.price_minor_per_gram_scaled = target.price_minor_per_gram_scaled
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'same-currency gold conversion must be an identity');
END;
