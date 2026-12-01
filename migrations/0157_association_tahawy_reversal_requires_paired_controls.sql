-- Association earnings have two authoritative projections: minor-unit pool
-- rewards and TAHAWY precision rewards. Migration 0039 keeps the minor-unit
-- projection fail-closed until reviewed reconciliation controls exist, while
-- 0079 only protects claimed TAHAWY rows. Without a paired writer, even an
-- exact claim reversal could otherwise reverse only the TAHAWY projection.
--
-- Preserve historical terminal rows and the legacy claim/reversal facts, but
-- block every new first transition to reversed until both projections can be
-- compensated and transitioned atomically under a source-scoped contract.

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_no_unpaired_reversal
BEFORE UPDATE OF status ON association_reward_tahawy
WHEN NEW.status = 'reversed'
 AND OLD.status IS NOT NEW.status
BEGIN
  SELECT RAISE(ABORT, 'Association TAHAWY reversal requires paired minor-unit and TAHAWY reconciliation controls');
END;
