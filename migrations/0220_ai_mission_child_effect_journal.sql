-- Durable effect intent and one immutable outcome receipt per external effect.
-- An intent is recorded before any external call. Missing receipt after a crash
-- is ambiguous and must not be interpreted as permission to resend.
CREATE TABLE IF NOT EXISTS ai_mission_child_effect_intents (
  effect_id TEXT PRIMARY KEY CHECK (length(trim(effect_id)) BETWEEN 1 AND 200),
  execution_id TEXT NOT NULL REFERENCES ai_mission_child_execution_leases(execution_id),
  task_id TEXT NOT NULL REFERENCES ai_task_runs(task_id),
  agent_id TEXT NOT NULL CHECK (length(trim(agent_id)) BETWEEN 1 AND 128),
  attempt INTEGER NOT NULL CHECK (attempt > 0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) BETWEEN 1 AND 512),
  idempotency_mode TEXT NOT NULL CHECK (idempotency_mode IN ('provider_keyed','transactional','manual_no_retry')),
  target TEXT NOT NULL CHECK (length(trim(target)) BETWEEN 1 AND 200),
  operation TEXT NOT NULL CHECK (length(trim(operation)) BETWEEN 1 AND 128),
  effect_name TEXT NOT NULL CHECK (length(trim(effect_name)) BETWEEN 1 AND 128),
  payload_sha256 TEXT NOT NULL CHECK (length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
  prepared_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_mission_child_effect_intents_task
  ON ai_mission_child_effect_intents(task_id,prepared_at);

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_effect_intent_insert_guard
BEFORE INSERT ON ai_mission_child_effect_intents
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_mission_child_execution_leases execution
  JOIN ai_mission_child_dispatches dispatch
    ON dispatch.dispatch_id=execution.dispatch_id
   AND dispatch.task_id=execution.task_id
  JOIN ai_task_runs task ON task.task_id=execution.task_id
  JOIN ai_task_runs parent
    ON parent.task_id=dispatch.parent_task_id
   AND parent.tenant_id=dispatch.tenant_id
   AND parent.principal_kind='human'
   AND parent.principal_id=dispatch.principal_id
   AND parent.mode='read'
   AND parent.state='policy_checked'
   AND parent.version=dispatch.parent_version
  WHERE execution.execution_id=NEW.execution_id
    AND execution.task_id=NEW.task_id
    AND execution.status='claimed'
    AND execution.execution_phase='running'
    AND julianday(execution.lease_expires_at)>julianday(NEW.prepared_at)
    AND task.state='dispatched'
    AND dispatch.agent_id=NEW.agent_id
    AND dispatch.claim_attempt=NEW.attempt
    AND julianday(NEW.prepared_at)<=julianday(json_extract(task.envelope_json,'$.expiresAt'))
    AND julianday(NEW.prepared_at)<=julianday(json_extract(parent.envelope_json,'$.expiresAt'))
)
BEGIN
  SELECT RAISE(ABORT, 'effect intent requires the matching live running execution');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_effect_intent_no_update
BEFORE UPDATE ON ai_mission_child_effect_intents
BEGIN
  SELECT RAISE(ABORT, 'effect intents are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_effect_intent_no_delete
BEFORE DELETE ON ai_mission_child_effect_intents
BEGIN
  SELECT RAISE(ABORT, 'effect intents are retained for audit');
END;

CREATE TABLE IF NOT EXISTS ai_mission_child_effect_outcomes (
  outcome_id TEXT PRIMARY KEY CHECK (length(trim(outcome_id)) BETWEEN 1 AND 200),
  effect_id TEXT NOT NULL UNIQUE REFERENCES ai_mission_child_effect_intents(effect_id),
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded','failed','outcome_unknown')),
  provider_receipt_id TEXT,
  evidence_sha256 TEXT NOT NULL CHECK (length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  observed_at TEXT NOT NULL,
  CHECK (
    (outcome='succeeded' AND provider_receipt_id IS NOT NULL AND length(trim(provider_receipt_id))>0)
    OR
    (outcome='failed' AND provider_receipt_id IS NOT NULL AND length(trim(provider_receipt_id))>0)
    OR
    (outcome='outcome_unknown')
  )
);

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_effect_outcome_insert_guard
BEFORE INSERT ON ai_mission_child_effect_outcomes
WHEN NOT EXISTS (
  SELECT 1 FROM ai_mission_child_effect_intents intent
  JOIN ai_mission_child_execution_leases execution
    ON execution.execution_id=intent.execution_id
  WHERE intent.effect_id=NEW.effect_id
    AND julianday(NEW.observed_at)>=julianday(intent.prepared_at)
    AND (
      (NEW.outcome IN ('succeeded','failed')
        AND execution.execution_phase='running')
      OR
      (NEW.outcome='outcome_unknown'
        AND execution.execution_phase IN ('running','outcome_unknown','expired_before_start'))
    )
)
BEGIN
  SELECT RAISE(ABORT, 'effect outcome is not bound to a valid prepared intent');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_effect_outcome_no_update
BEFORE UPDATE ON ai_mission_child_effect_outcomes
BEGIN
  SELECT RAISE(ABORT, 'effect outcome receipts are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_effect_outcome_no_delete
BEFORE DELETE ON ai_mission_child_effect_outcomes
BEGIN
  SELECT RAISE(ABORT, 'effect outcome receipts are retained for audit');
END;
