-- One-shot execution start records. This migration does not connect or invoke adapters.
-- An execution attempt is created atomically with authorized -> executing.
CREATE TABLE agent_effect_execution_attempts (
  attempt_id TEXT PRIMARY KEY,
  effect_id TEXT NOT NULL UNIQUE REFERENCES agent_effect_intents(effect_id),
  workload_id TEXT NOT NULL REFERENCES agent_workload_identities(workload_id),
  lease_id TEXT NOT NULL REFERENCES agent_task_leases(lease_id),
  lease_generation INTEGER NOT NULL CHECK(lease_generation>=1),
  effect_sha256 TEXT NOT NULL CHECK(length(effect_sha256)=64 AND effect_sha256 NOT GLOB '*[^0-9a-f]*'),
  payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  status TEXT NOT NULL CHECK(status IN ('started','outcome_unknown','committed')),
  started_at_epoch_seconds INTEGER NOT NULL CHECK(started_at_epoch_seconds>=0),
  finished_at_epoch_seconds INTEGER,
  committed_external_reference TEXT,
  outcome_sha256 TEXT CHECK(outcome_sha256 IS NULL OR
    (length(outcome_sha256)=64 AND outcome_sha256 NOT GLOB '*[^0-9a-f]*')),
  CHECK((status='started' AND finished_at_epoch_seconds IS NULL
      AND committed_external_reference IS NULL AND outcome_sha256 IS NULL)
    OR (status='outcome_unknown' AND finished_at_epoch_seconds IS NOT NULL
      AND committed_external_reference IS NULL AND outcome_sha256 IS NOT NULL)
    OR (status='committed' AND finished_at_epoch_seconds IS NOT NULL
      AND committed_external_reference IS NOT NULL AND length(trim(committed_external_reference))>0
      AND outcome_sha256 IS NOT NULL))
);

CREATE INDEX idx_agent_effect_attempt_status
  ON agent_effect_execution_attempts(status,started_at_epoch_seconds);

-- The bounded execution-attempt insert guards are installed by migration 0218.
-- Do not create the legacy oversized expression here: SQLite parses it before
-- 0218 can retire it on a fresh database.

CREATE TRIGGER trg_agent_effect_attempt_update_guard
BEFORE UPDATE ON agent_effect_execution_attempts
WHEN NEW.attempt_id IS NOT OLD.attempt_id
  OR NEW.effect_id IS NOT OLD.effect_id
  OR NEW.workload_id IS NOT OLD.workload_id
  OR NEW.lease_id IS NOT OLD.lease_id
  OR NEW.lease_generation IS NOT OLD.lease_generation
  OR NEW.effect_sha256 IS NOT OLD.effect_sha256
  OR NEW.payload_sha256 IS NOT OLD.payload_sha256
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.started_at_epoch_seconds IS NOT OLD.started_at_epoch_seconds
  OR (NEW.finished_at_epoch_seconds IS NOT NULL
    AND NEW.finished_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER))
  OR NOT (
    (OLD.status='started' AND NEW.status='outcome_unknown'
      AND NEW.finished_at_epoch_seconds IS NOT NULL
      AND NEW.committed_external_reference IS NULL AND NEW.outcome_sha256 IS NOT NULL)
    OR
    (OLD.status IN ('started','outcome_unknown') AND NEW.status='committed'
      AND NEW.finished_at_epoch_seconds IS NOT NULL
      AND NEW.committed_external_reference IS NOT NULL AND length(trim(NEW.committed_external_reference))>0
      AND NEW.outcome_sha256 IS NOT NULL)
  )
BEGIN
  SELECT RAISE(ABORT,'execution attempt is immutable except evidence-backed terminal outcome transitions');
END;

CREATE TRIGGER trg_agent_effect_attempt_no_delete
BEFORE DELETE ON agent_effect_execution_attempts
BEGIN
  SELECT RAISE(ABORT,'execution attempts are retained as audit evidence');
END;
