-- Require a real, canonical SQLite timestamp when committing a referral settlement.
-- datetime() alone normalizes some impossible calendar dates (for example Feb 30)
-- rather than returning NULL, so round-trip equality is also required.
CREATE TRIGGER trg_commission_referral_settlement_commit_timestamp_canonical
BEFORE UPDATE OF status ON commission_referral_settlements
WHEN OLD.status='preparing'
  AND NEW.status='committed'
  AND (
    NEW.committed_at IS NULL
    OR datetime(NEW.committed_at) IS NULL
    OR datetime(NEW.committed_at) <> substr(NEW.committed_at, 1, 19)
  )
BEGIN
  SELECT RAISE(ABORT, 'referral settlement commit timestamp must be canonical');
END;
