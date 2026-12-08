-- D1 expression-depth repair for review-resolution authorization.
-- Migration 0324 placed the complete evidence, lease, reviewer-grant,
-- revocation-event and capability checks inside one deeply nested NOT EXISTS.
-- Keep the exact fail-closed policy, but evaluate each independent invariant
-- in its own BEFORE INSERT trigger so D1 never compiles the monolithic tree.

DROP TRIGGER IF EXISTS trg_agent_task_review_resolution_requires_current_snapshot;
-- Remove the temporary bounded guards installed by migration 0324; this
-- migration replaces them with the canonical seven independently scoped guards.
DROP TRIGGER IF EXISTS trg_agent_task_review_resolution_requires_live_reviewer_grant;
DROP TRIGGER IF EXISTS trg_agent_task_review_resolution_rejects_revoked_grant;

CREATE TRIGGER trg_agent_task_review_resolution_shape_guard
BEFORE INSERT ON agent_task_review_resolutions
WHEN NEW.created_at_epoch_seconds > CAST(strftime('%s','now') AS INTEGER)
  OR NEW.resolution='cancelled'
  OR NEW.reconciliation_case_id IS NULL
  OR NEW.reconciliation_evidence_version IS NULL
  OR NEW.reconciliation_evidence_version<1
  OR NEW.reviewer_grant_id IS NULL
BEGIN
  SELECT RAISE(ABORT,'task review resolution requires current no-effect evidence and an exact live human reviewer grant');
END;

CREATE TRIGGER trg_agent_task_review_resolution_evidence_guard
BEFORE INSERT ON agent_task_review_resolutions
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_task_reconciliation_cases c
  JOIN agent_task_reconciliation_evidence_snapshots s
    ON s.case_id=c.case_id
   AND s.evidence_version=c.current_evidence_version
  JOIN agent_tasks t ON t.task_id=c.task_id
  JOIN agent_missions m ON m.mission_id=c.mission_id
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
)
BEGIN
  SELECT RAISE(ABORT,'task review resolution requires current no-effect evidence and an exact live human reviewer grant');
END;

CREATE TRIGGER trg_agent_task_review_resolution_lease_guard
BEFORE INSERT ON agent_task_review_resolutions
WHEN EXISTS (
  SELECT 1
  FROM agent_task_leases l
  WHERE l.task_id=NEW.task_id
    AND l.released_at_epoch_seconds IS NULL
)
BEGIN
  SELECT RAISE(ABORT,'task review resolution cannot proceed while a task lease is active');
END;

CREATE TRIGGER trg_agent_task_review_resolution_requester_guard
BEFORE INSERT ON agent_task_review_resolutions
WHEN EXISTS (
  SELECT 1
  FROM agent_task_reconciliation_cases c
  JOIN agent_missions m ON m.mission_id=c.mission_id
  WHERE c.case_id=NEW.reconciliation_case_id
    AND m.requester_principal_type='user'
    AND m.requester_principal_id=NEW.reviewer_user_id
)
BEGIN
  SELECT RAISE(ABORT,'task requester cannot review its own task');
END;

CREATE TRIGGER trg_agent_task_review_resolution_grant_guard
BEFORE INSERT ON agent_task_review_resolutions
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_reviewer_grants g
  JOIN agent_task_reconciliation_cases c ON c.tenant_id=g.tenant_id
  JOIN agent_tasks t ON t.task_id=NEW.task_id
  WHERE g.grant_id=NEW.reviewer_grant_id
    AND c.case_id=NEW.reconciliation_case_id
    AND g.reviewer_user_id=NEW.reviewer_user_id
    AND g.tenant_id=c.tenant_id
    AND g.capability_id=t.required_capability_id
    AND g.resource_type=t.resource_type
    AND g.resource_id=t.resource_id
    AND g.operation=t.operation
    AND g.policy_version=t.policy_version
    AND g.status='active'
    AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
    AND g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'task review resolution requires an exact live human reviewer grant');
END;

CREATE TRIGGER trg_agent_task_review_resolution_revocation_guard
BEFORE INSERT ON agent_task_review_resolutions
WHEN EXISTS (
  SELECT 1
  FROM agent_reviewer_grant_events revoked
  WHERE revoked.grant_id=NEW.reviewer_grant_id
    AND revoked.event_type='revoked'
)
BEGIN
  SELECT RAISE(ABORT,'revoked reviewer grants cannot authorize task review resolution');
END;

CREATE TRIGGER trg_agent_task_review_resolution_capability_guard
BEFORE INSERT ON agent_task_review_resolutions
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_reviewer_grants g
  JOIN agent_capability_definitions capability
    ON capability.capability_id=g.capability_id
  WHERE g.grant_id=NEW.reviewer_grant_id
    AND capability.status='active'
    AND capability.approval_class='human'
    AND capability.resource_type=g.resource_type
    AND capability.operation=g.operation
    AND capability.policy_version=g.policy_version
)
BEGIN
  SELECT RAISE(ABORT,'task review resolution requires an active human capability definition');
END;
