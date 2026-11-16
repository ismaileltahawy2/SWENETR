-- A mission may return to ready when a dispatched batch finishes but queued
-- work remains (for example, maxDispatches deferred part of the DAG).
DROP TRIGGER IF EXISTS trg_agent_mission_status_transition_guard;
CREATE TRIGGER trg_agent_mission_status_transition_guard
BEFORE UPDATE OF status ON agent_missions
WHEN NEW.status IS NOT OLD.status
 AND NOT (
   (OLD.status='queued' AND NEW.status IN ('planning','ready','running','needs_human_review','succeeded','failed','cancelled','abstained'))
   OR (OLD.status='planning' AND NEW.status IN ('ready','running','needs_human_review','succeeded','failed','cancelled','abstained'))
   OR (OLD.status='ready' AND NEW.status IN ('running','needs_human_review','succeeded','failed','cancelled','abstained'))
   OR (OLD.status='running' AND NEW.status IN ('ready','needs_human_review','succeeded','failed','cancelled','abstained'))
   OR (OLD.status='needs_human_review' AND NEW.status IN ('running','ready','failed','cancelled','succeeded'))
 )
BEGIN SELECT RAISE(ABORT,'mission lifecycle transition is not permitted'); END;
