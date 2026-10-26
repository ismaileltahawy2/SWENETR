-- An audit event may only describe a transition from the setting's current
-- state/version. This prevents stale or fabricated audit rows from satisfying
-- the setting-update guard.
CREATE TRIGGER IF NOT EXISTS trg_owner_policy_audit_matches_current_state
BEFORE INSERT ON owner_policy_audit_events
WHEN NOT EXISTS (
  SELECT 1
  FROM owner_policy_settings s
  WHERE s.policy_key = NEW.policy_key
    AND s.enabled = NEW.previous_enabled
    AND s.version = NEW.previous_version
    AND NEW.next_version = s.version + 1
)
BEGIN
  SELECT RAISE(ABORT, 'owner policy audit event does not match current setting state');
END;
