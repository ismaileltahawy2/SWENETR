-- D1 SQLite can persist the historical compound attempt guard but may fail
-- when a later migration reparses the schema. Retire it immediately after
-- migration 0218 and keep a minimal fail-closed bridge until migration 0335
-- installs every bounded context guard and both approval-class guards.
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_context_guard;

CREATE TRIGGER trg_agent_effect_attempt_context_guard
BEFORE INSERT ON agent_effect_execution_attempts
BEGIN
  SELECT RAISE(ABORT,'execution attempt context guards are being upgraded; retry after migration 0335');
END;
