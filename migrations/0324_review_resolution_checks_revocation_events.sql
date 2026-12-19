-- Defense-in-depth repair: reviewer revocation events are authoritative.
-- A terminal review resolution must fail closed if any revocation event exists,
-- even if a denormalized grant status was not updated by its propagation trigger.

DROP TRIGGER IF EXISTS trg_agent_task_review_resolution_requires_current_snapshot;

CREATE TRIGGER trg_agent_task_review_resolution_requires_current_snapshot
BEFORE INSERT ON agent_task_review_resolutions
WHEN NEW.created_at_epoch_seconds > CAST(strftime('%s','now') AS INTEGER)
  OR NEW.resolution='cancelled'
  OR NEW.reconciliation_case_id IS NULL
  OR NEW.reconciliation_evidence_version IS NULL
  OR NEW.reconciliation_evidence_version<1
  OR NEW.reviewer_grant_id IS NULL
  OR NOT EXISTS (
    SELECT 1
    FROM agent_task_reconciliation_cases c
    JOIN agent_task_reconciliation_evidence_snapshots s
      ON s.case_id=c.case_id
     AND s.evidence_version=c.current_evidence_version
    JOIN agent_tasks t ON t.task_id=c.task_id
    JOIN agent_missions m ON m.mission_id=c.mission_id
    JOIN agent_reviewer_grants g ON g.grant_id=NEW.reviewer_grant_id
    JOIN agent_capability_definitions capability
      ON capability.capability_id=g.capability_id
    WHERE c.case_id=NEW.reconciliation_case_id
      AND c.task_id=NEW.task_id
      AND c.mission_id=NEW.mission_id
      AND c.status='ready_for_review'
      AND c.current_evidence_version=NEW.reconciliation_evidence_version
      AND c.current_evidence_sha256=NEW.reconciliation_evidence_sha256
      AND s.evidence_version=NEW.reconciliation_evidence_version
      AND s.evidence_sha256=NEW.reconciliation_evidence_sha256
      AND s.aggregate_classification IN ('no_effect_proven','no_effects_prepared')
      AND t.status='needs_human_review'
      AND t.tenant_id=c.tenant_id
      AND m.tenant_id=c.tenant_id
      AND NOT EXISTS (
        SELECT 1 FROM agent_task_leases l
        WHERE l.task_id=t.task_id AND l.released_at_epoch_seconds IS NULL
      )
      AND NOT (m.requester_principal_type='user'
        AND m.requester_principal_id=NEW.reviewer_user_id)
      AND g.reviewer_user_id=NEW.reviewer_user_id
      AND g.tenant_id=c.tenant_id
      AND g.capability_id=t.required_capability_id
      AND g.resource_type=t.resource_type
      AND g.resource_id=t.resource_id
      AND g.operation=t.operation
      AND g.policy_version=t.policy_version
      AND g.status='active'
      -- The append-only revocation event is authoritative even if a platform
      -- trigger failed to propagate the denormalized grant status.
      AND NOT EXISTS (
        SELECT 1 FROM agent_reviewer_grant_events revoked
        WHERE revoked.grant_id=g.grant_id
          AND revoked.event_type='revoked'
      )
      AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
      AND g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND capability.status='active'
      AND capability.approval_class='human'
      AND capability.resource_type=g.resource_type
      AND capability.operation=g.operation
      AND capability.policy_version=g.policy_version
  )
BEGIN
  SELECT RAISE(ABORT,'task review resolution requires current no-effect evidence and an exact live human reviewer grant');
END;
