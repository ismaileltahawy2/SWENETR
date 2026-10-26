-- Terminal commission reserves are immutable financial evidence.
-- Status guards alone do not prevent changing the amount or reason after release/reversal.
CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_terminal_facts_immutable
BEFORE UPDATE OF allocation_id, bucket_key, amount_minor, reason ON commission_reserves
WHEN OLD.status IN ('released', 'reversed')
  AND (
    NEW.allocation_id IS NOT OLD.allocation_id
    OR NEW.bucket_key IS NOT OLD.bucket_key
    OR NEW.amount_minor IS NOT OLD.amount_minor
    OR NEW.reason IS NOT OLD.reason
  )
BEGIN
  SELECT RAISE(ABORT, 'terminal commission reserve financial facts are immutable');
END;
