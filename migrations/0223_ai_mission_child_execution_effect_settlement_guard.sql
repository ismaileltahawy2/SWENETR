-- A handler run cannot be settled as completed/failed while any prepared
-- external effect lacks a terminal receipt or evidence-based reconciliation.
CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_execution_settlement_effects_guard
BEFORE UPDATE ON ai_mission_child_execution_leases
WHEN OLD.execution_phase='running'
 AND NEW.execution_phase IN ('completed','failed')
 AND EXISTS (
   SELECT 1
   FROM ai_mission_child_effect_intents intent
   LEFT JOIN ai_mission_child_effect_outcomes outcome
     ON outcome.effect_id=intent.effect_id
   LEFT JOIN ai_mission_child_effect_reconciliations reconciliation
     ON reconciliation.effect_id=intent.effect_id
   WHERE intent.execution_id=OLD.execution_id
     AND (
       outcome.effect_id IS NULL
       OR (
         outcome.outcome='outcome_unknown'
         AND reconciliation.effect_id IS NULL
       )
     )
 )
BEGIN
  SELECT RAISE(ABORT, 'execution settlement requires resolved external effect receipts');
END;
