-- An execution reservation must fit inside the exact claim attempt that
-- authorized its dispatch. Otherwise preparation could leave a stranded lease.
CREATE TRIGGER IF NOT EXISTS trg_ai_mission_child_execution_lease_claim_deadline_guard
BEFORE INSERT ON ai_mission_child_execution_leases
WHEN NOT EXISTS (
  SELECT 1
  FROM ai_mission_child_dispatches dispatch
  JOIN ai_mission_child_claims claim
    ON claim.task_id=dispatch.task_id
   AND claim.parent_task_id=dispatch.parent_task_id
   AND claim.tenant_id=dispatch.tenant_id
   AND claim.principal_id=dispatch.principal_id
   AND claim.worker_id=dispatch.worker_id
   AND claim.attempt=dispatch.claim_attempt
   AND claim.task_version=dispatch.task_version-1
   AND claim.parent_version=dispatch.parent_version
  WHERE dispatch.dispatch_id=NEW.dispatch_id
    AND dispatch.task_id=NEW.task_id
    AND julianday(claim.lease_expires_at)>julianday(NEW.started_at)
    AND julianday(NEW.lease_expires_at)<=julianday(claim.lease_expires_at)
)
BEGIN
  SELECT RAISE(ABORT, 'execution lease must fit within its active dispatch claim');
END;
