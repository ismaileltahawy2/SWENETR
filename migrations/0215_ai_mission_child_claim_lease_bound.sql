-- Enforce the five-minute lease ceiling in SQLite, not only in TypeScript.
CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_claim_lease_bound_insert
BEFORE INSERT ON ai_mission_child_claims
WHEN julianday(NEW.lease_expires_at)-julianday(NEW.claimed_at) > (5.0/1440.0)
  OR julianday(NEW.lease_expires_at) IS NULL
  OR julianday(NEW.claimed_at) IS NULL
BEGIN
  SELECT RAISE(ABORT, 'Mission child claim lease exceeds the five-minute bound');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_claim_lease_bound_update
BEFORE UPDATE ON ai_mission_child_claims
WHEN julianday(NEW.lease_expires_at)-julianday(NEW.claimed_at) > (5.0/1440.0)
  OR julianday(NEW.lease_expires_at) IS NULL
  OR julianday(NEW.claimed_at) IS NULL
BEGIN
  SELECT RAISE(ABORT, 'Mission child claim lease exceeds the five-minute bound');
END;
