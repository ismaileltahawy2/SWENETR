-- Forward-only D1 expression-depth repair for execution-attempt insertion.
-- The 0200 source now starts with these bounded guards for fresh databases.
-- This migration applies the same decomposition to databases that already
-- recorded 0200, preserving every original effect identity and lifetime check.

DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_effect_identity_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_digest_guard;
DROP TRIGGER IF EXISTS trg_agent_effect_attempt_insert_lifetime_guard;

CREATE TRIGGER trg_agent_effect_attempt_insert_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NEW.status<>'started'
  OR NEW.started_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_effect_identity_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id
    AND e.status='executing'
    AND e.workload_id=NEW.workload_id
    AND e.lease_id=NEW.lease_id
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_digest_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id
    AND e.effect_sha256=NEW.effect_sha256
    AND e.payload_sha256=NEW.payload_sha256
    AND e.approval_class IN ('none','human','owner')
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;

CREATE TRIGGER trg_agent_effect_attempt_insert_lifetime_guard
BEFORE INSERT ON agent_effect_execution_attempts
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  WHERE e.effect_id=NEW.effect_id
    AND e.expires_at_epoch_seconds>NEW.started_at_epoch_seconds
    AND e.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
)
BEGIN
  SELECT RAISE(ABORT,'execution attempt requires an authorized live effect and current approval');
END;
