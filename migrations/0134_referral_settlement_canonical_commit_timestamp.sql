-- Require a real, canonical SQLite timestamp when committing a referral settlement.
-- datetime() alone normalizes some impossible calendar dates (for example Feb 30)
-- instead of returning NULL; fractional seconds and suffixes must also be rejected.
CREATE TRIGGER trg_commission_referral_settlement_commit_timestamp_canonical
BEFORE UPDATE OF status ON commission_referral_settlements
WHEN OLD.status='preparing'
  AND NEW.status='committed'
  AND (
    NEW.committed_at IS NULL
    OR length(NEW.committed_at) <> 19
    OR datetime(NEW.committed_at) IS NULL
    OR datetime(NEW.committed_at) <> NEW.committed_at
  )
BEGIN
  SELECT RAISE(ABORT, 'referral settlement commit timestamp must be canonical');
END;
