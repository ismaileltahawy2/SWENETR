-- Owner-approved reversal policy (2026-10-21): allow multiple partial reversals,
-- but never allow a single reversal to exceed its original earning. The complete
-- cumulative cap must also be enforced by the future transactional writer using
-- validateBeneficiaryLedgerReversals over the complete earning/reversal slice.
-- TEXT amounts are arbitrary-precision decimal strings; SQLite numeric SUM/CAST is
-- not safe for this purpose. No production payout path is enabled by this migration.
DROP TRIGGER IF EXISTS trg_beneficiary_ledger_reversal_full_once;

CREATE TRIGGER IF NOT EXISTS trg_beneficiary_ledger_reversal_not_above_earning
BEFORE INSERT ON beneficiary_ledger_entries
WHEN NEW.entry_kind = 'reversal'
BEGIN
  SELECT CASE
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
        AND (
          length(NEW.amount_units) < length(original.amount_units)
          OR (
            length(NEW.amount_units) = length(original.amount_units)
            AND NEW.amount_units <= original.amount_units COLLATE BINARY
          )
        )
    )
      THEN RAISE(ABORT, 'reversal must not exceed and must match the original earning beneficiary and currency scale')
  END;
END;
