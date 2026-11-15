-- A previously unknown external effect can be resolved only by a new
-- immutable evidence record; the original unknown receipt is never rewritten.
CREATE TABLE IF NOT EXISTS ai_mission_child_effect_reconciliations (
  reconciliation_id TEXT PRIMARY KEY CHECK (length(trim(reconciliation_id)) BETWEEN 1 AND 200),
  effect_id TEXT NOT NULL UNIQUE REFERENCES ai_mission_child_effect_intents(effect_id),
  resolved_outcome TEXT NOT NULL CHECK (resolved_outcome IN ('succeeded','failed')),
  provider_receipt_id TEXT NOT NULL CHECK (length(trim(provider_receipt_id)) BETWEEN 1 AND 256),
  evidence_sha256 TEXT NOT NULL CHECK (length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  reconciled_at TEXT NOT NULL,
  reconciler_id TEXT NOT NULL CHECK (length(trim(reconciler_id)) BETWEEN 1 AND 128)
);

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_effect_reconciliation_insert_guard
BEFORE INSERT ON ai_mission_child_effect_reconciliations
WHEN NOT EXISTS (
  SELECT 1 FROM ai_mission_child_effect_outcomes unknown
  JOIN ai_mission_child_effect_intents intent ON intent.effect_id=unknown.effect_id
  WHERE unknown.effect_id=NEW.effect_id
    AND unknown.outcome='outcome_unknown'
    AND julianday(NEW.reconciled_at)>=julianday(unknown.observed_at)
    AND julianday(NEW.reconciled_at)>=julianday(intent.prepared_at)
)
BEGIN
  SELECT RAISE(ABORT, 'effect reconciliation requires a prior unknown outcome and later evidence');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_effect_reconciliation_no_update
BEFORE UPDATE ON ai_mission_child_effect_reconciliations
BEGIN
  SELECT RAISE(ABORT, 'effect reconciliation evidence is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_effect_reconciliation_no_delete
BEFORE DELETE ON ai_mission_child_effect_reconciliations
BEGIN
  SELECT RAISE(ABORT, 'effect reconciliation evidence is retained for audit');
END;
