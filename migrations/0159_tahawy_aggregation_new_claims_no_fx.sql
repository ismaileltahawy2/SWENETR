-- FX is not a valuation input for TAHAWY aggregation under the current owner policy.
-- New claims must preserve their source amount and source currency only. Historical
-- claims remain untouched; exact compensating reversals of historical claims remain
-- possible because this guard applies to new claims, not reversal entries.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_new_claim_no_fx
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND (
   NEW.source_fx_snapshot_id IS NOT NULL
   OR NEW.source_fx_rule_version IS NOT NULL
   OR NEW.source_fx_rate_source IS NOT NULL
   OR NEW.source_fx_effective_at IS NOT NULL
   OR NEW.source_fx_context IS NOT NULL
 )
BEGIN
  SELECT RAISE(ABORT, 'new TAHAWY aggregation claims cannot use FX evidence; preserve the source currency without conversion');
END;
