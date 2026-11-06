-- The current commerce and TAHAWY aggregation claim writer is EGP-only.
-- Mirror that application gate in SQL so direct inserts cannot create claims
-- using unsupported foreign-currency or non-2-digit source precision.
-- Historical claims remain unchanged; this applies only to new claims, never reversals.
CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_new_claim_egp_precision_only
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind = 'claim'
 AND (
   NEW.source_currency IS NOT 'EGP'
   OR NEW.source_minor_digits IS NOT 2
 )
BEGIN
  SELECT RAISE(ABORT, 'new TAHAWY aggregation claims require EGP source currency and two minor digits');
END;
