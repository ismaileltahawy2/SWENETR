-- Prevent INSERT OR REPLACE from resetting durable workload-secret quarantine history.
-- SQLite's REPLACE conflict algorithm may delete the old row without firing DELETE
-- triggers unless recursive_triggers is enabled; guard the conflicting insert directly.
CREATE TRIGGER trg_agent_workload_secret_quarantine_no_replace
BEFORE INSERT ON agent_workload_secret_quarantine
WHEN EXISTS (
  SELECT 1
  FROM agent_workload_secret_quarantine
  WHERE credential_reference=NEW.credential_reference
)
BEGIN
  SELECT RAISE(ABORT,'workload secret quarantine history cannot be replaced');
END;
