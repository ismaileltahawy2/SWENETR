-- Claim attempt events must correspond exactly to the current persisted claim.
CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_claim_event_matches_claim
BEFORE INSERT ON ai_mission_child_claim_events
WHEN NOT EXISTS (
  SELECT 1 FROM ai_mission_child_claims claim
  WHERE claim.task_id=NEW.task_id
    AND claim.attempt=NEW.attempt
    AND claim.worker_id=NEW.worker_id
    AND claim.task_version=NEW.task_version
    AND claim.parent_version=NEW.parent_version
    AND claim.claimed_at=NEW.occurred_at
    AND NEW.event_type=CASE WHEN claim.attempt=1 THEN 'claimed' ELSE 'reclaimed' END
)
BEGIN
  SELECT RAISE(ABORT, 'Mission child claim event does not match current claim');
END;
