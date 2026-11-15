-- Independent verification evidence is mandatory before any effect/attempt can commit.
-- This migration adds a database-enforced evidence boundary; it does not invoke providers.
CREATE TABLE agent_effect_verification_evidence (
  verification_id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES agent_effect_execution_attempts(attempt_id),
  effect_id TEXT NOT NULL REFERENCES agent_effect_intents(effect_id),
  effect_sha256 TEXT NOT NULL CHECK(length(effect_sha256)=64 AND effect_sha256 NOT GLOB '*[^0-9a-f]*'),
  payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^0-9a-f]*'),
  verdict TEXT NOT NULL CHECK(verdict IN ('confirmed_applied','confirmed_not_applied','inconclusive')),
  verifier_id TEXT NOT NULL CHECK(length(trim(verifier_id))>0),
  verifier_version TEXT NOT NULL CHECK(length(trim(verifier_version))>0),
  source_system TEXT NOT NULL CHECK(length(trim(source_system))>0),
  external_reference TEXT,
  observed_at_epoch_seconds INTEGER NOT NULL CHECK(observed_at_epoch_seconds>=0),
  evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  CHECK(verdict<>'confirmed_applied' OR
    (external_reference IS NOT NULL AND length(trim(external_reference))>0)),
  CHECK(created_at_epoch_seconds>=observed_at_epoch_seconds)
);

CREATE INDEX idx_agent_effect_verification_attempt
  ON agent_effect_verification_evidence(attempt_id,created_at_epoch_seconds);

CREATE TRIGGER trg_agent_effect_verification_insert_guard
BEFORE INSERT ON agent_effect_verification_evidence
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NEW.observed_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NOT EXISTS (
    SELECT 1
    FROM agent_effect_execution_attempts attempt
    JOIN agent_effect_intents effect ON effect.effect_id=attempt.effect_id
    WHERE attempt.attempt_id=NEW.attempt_id
      AND effect.effect_id=NEW.effect_id
      AND attempt.effect_sha256=NEW.effect_sha256
      AND attempt.payload_sha256=NEW.payload_sha256
      AND effect.effect_sha256=NEW.effect_sha256
      AND effect.payload_sha256=NEW.payload_sha256
      AND attempt.status IN ('started','outcome_unknown')
      AND effect.status IN ('executing','outcome_unknown')
      AND NEW.observed_at_epoch_seconds>=attempt.started_at_epoch_seconds
  )
BEGIN
  SELECT RAISE(ABORT,'verification evidence must bind to the exact live execution attempt and effect digests');
END;

CREATE TRIGGER trg_agent_effect_verification_no_update
BEFORE UPDATE ON agent_effect_verification_evidence
BEGIN
  SELECT RAISE(ABORT,'verification evidence is immutable');
END;

CREATE TRIGGER trg_agent_effect_verification_no_delete
BEFORE DELETE ON agent_effect_verification_evidence
BEGIN
  SELECT RAISE(ABORT,'verification evidence is retained as audit evidence');
END;

-- A committed attempt must have independently recorded confirmed-applied evidence.
CREATE TRIGGER trg_agent_effect_attempt_commit_requires_evidence
BEFORE UPDATE OF status ON agent_effect_execution_attempts
WHEN NEW.status='committed'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_verification_evidence evidence
    WHERE evidence.attempt_id=NEW.attempt_id
      AND evidence.effect_id=NEW.effect_id
      AND evidence.effect_sha256=NEW.effect_sha256
      AND evidence.payload_sha256=NEW.payload_sha256
      AND evidence.verdict='confirmed_applied'
      AND evidence.external_reference=NEW.committed_external_reference
      AND evidence.evidence_sha256=NEW.outcome_sha256
  )
BEGIN
  SELECT RAISE(ABORT,'attempt commit requires exact independent confirmed-applied evidence');
END;

-- The effect and attempt must share the same exact verified result.
CREATE TRIGGER trg_agent_effect_intent_commit_requires_evidence
BEFORE UPDATE OF status ON agent_effect_intents
WHEN NEW.status='committed'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_execution_attempts attempt
    JOIN agent_effect_verification_evidence evidence ON evidence.attempt_id=attempt.attempt_id
    WHERE attempt.effect_id=NEW.effect_id
      AND attempt.status='committed'
      AND evidence.effect_id=NEW.effect_id
      AND evidence.effect_sha256=NEW.effect_sha256
      AND evidence.payload_sha256=NEW.payload_sha256
      AND evidence.verdict='confirmed_applied'
      AND evidence.external_reference=NEW.committed_external_reference
      AND evidence.evidence_sha256=NEW.outcome_sha256
      AND attempt.outcome_sha256=NEW.outcome_sha256
      AND attempt.committed_external_reference=NEW.committed_external_reference
  )
BEGIN
  SELECT RAISE(ABORT,'effect commit requires the exact committed attempt and independent verification evidence');
END;
