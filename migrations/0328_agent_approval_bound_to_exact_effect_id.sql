-- Bind each newly written approval to one immutable effect row.
-- Existing approval rows intentionally remain effect_id NULL: historical 0198
-- transitions may have fanned one digest-based approval across several rows,
-- so no safe retrospective backfill can be inferred. New approvals must carry
-- the exact effect identity. Unambiguous historical rows retain a guarded
-- compatibility path at later authorization/execution boundaries.
ALTER TABLE agent_approval_records
  ADD COLUMN effect_id TEXT REFERENCES agent_effect_intents(effect_id);

DROP INDEX IF EXISTS idx_agent_approval_one_decision_per_effect;
CREATE UNIQUE INDEX idx_agent_approval_one_decision_per_effect
  ON agent_approval_records(effect_id)
  WHERE effect_id IS NOT NULL;

-- effect_id was added after the historical 0197 immutability trigger.
-- Give the new identity column its own append-only guard; old approval rows
-- remain NULL and cannot be rebound after this migration.
CREATE TRIGGER trg_agent_approval_effect_identity_immutable
BEFORE UPDATE OF effect_id ON agent_approval_records
WHEN NEW.effect_id IS NOT OLD.effect_id
BEGIN
  SELECT RAISE(ABORT,'agent approval effect identity is immutable');
END;

-- Scope no-approval exclusion to the exact effect. A new approval for a
-- different effect with the same digest must not suppress this independent path.
-- An old NULL-effect-ID approval remains a conservative same-digest blocker
-- because its historical target cannot be proven.
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_insert_guard;
CREATE TRIGGER trg_agent_effect_no_approval_authorization_insert_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
  OR NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
    JOIN agent_task_leases l ON l.lease_id=e.lease_id
    JOIN agent_workload_identities w ON w.workload_id=e.workload_id
    JOIN agent_registry a ON a.agent_id=w.agent_id
    JOIN agent_capability_grants g ON g.grant_id=e.grant_id
    JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
    JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
    WHERE e.effect_id=NEW.effect_id AND e.status='prepared'
      AND e.approval_class='none' AND e.approval_id IS NULL
      AND e.workload_id=NEW.workload_id AND w.agent_id=NEW.agent_id
      AND e.lease_id=NEW.lease_id AND l.lease_generation=NEW.lease_generation
      AND e.effect_sha256=NEW.effect_sha256 AND e.payload_sha256=NEW.payload_sha256
      AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
      AND e.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND t.status='running' AND t.execution_started_at_epoch_seconds IS NOT NULL
      AND t.current_lease_id=e.lease_id AND t.assigned_agent_id=w.agent_id
      AND t.tenant_id=g.tenant_id AND t.required_capability_id=g.capability_id
      AND t.resource_type=e.resource_type AND t.resource_id=e.resource_id
      AND t.operation=e.operation AND t.policy_version=e.policy_version
      AND (t.deadline_epoch_seconds IS NULL OR t.deadline_epoch_seconds>=e.expires_at_epoch_seconds)
      AND d.task_id=t.task_id AND d.status='claimed' AND d.workload_id=e.workload_id
      AND d.grant_id=e.grant_id AND d.policy_decision_id=e.policy_decision_id
      AND d.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND d.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
      AND l.task_id=t.task_id AND l.dispatch_id=d.dispatch_id AND l.workload_id=e.workload_id
      AND l.released_at_epoch_seconds IS NULL
      AND l.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND l.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
      AND w.status='active' AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
      AND w.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND w.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
      AND a.lifecycle_state='active'
      AND g.workload_id=e.workload_id AND g.status='active'
      AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
      AND g.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND g.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
      AND g.resource_type=e.resource_type AND g.resource_id=e.resource_id
      AND g.operation=e.operation AND g.policy_version=e.policy_version
      AND c.status='active' AND c.approval_class='none'
      AND p.decision='allow' AND p.workload_id=e.workload_id
      AND p.grant_id=e.grant_id AND p.tenant_id=t.tenant_id
      AND p.capability_id=t.required_capability_id
      AND p.resource_type=e.resource_type AND p.resource_id=e.resource_id
      AND p.operation=e.operation AND p.policy_version=e.policy_version
      AND p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
      AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>=e.expires_at_epoch_seconds)
      AND NOT EXISTS (SELECT 1 FROM agent_approval_records approval WHERE approval.effect_id=e.effect_id OR (approval.effect_id IS NULL AND approval.effect_sha256=e.effect_sha256))
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization requires the exact live prepared effect and authority');
END;

-- Forward-only repair: bind each approval authority path to one exact effect row.
-- Migration 0326 split the shared approval guard into independent owner checks.
-- effect_sha256 is not unique on agent_effect_intents, so those guards could
-- match different rows with the same digest/policy and combine unrelated facts.
--
-- Migration 0198 defines two authority paths (owner and tenant-scoped human
-- reviewer). Preserve both correlated BEFORE INSERT proofs and replace both
-- AFTER INSERT transitions so they update only NEW.effect_id. Row-value
-- comparisons keep each predicate tree bounded for D1 SQLite.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_effect_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_grant_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_lease_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_policy_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_shape_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_human_reviewer_authority;

-- Retire the 0195 digest-wide transition before installing exact-effect transitions.
DROP TRIGGER IF EXISTS trg_agent_approval_decision_transitions_effect;
-- Every proof fragment below is keyed by the immutable effect_id added above.
-- This allows bounded D1 trigger expressions without reviving 0326's cross-row
-- flaw: every fragment must resolve the same unique agent_effect_intents row.

-- Keep owner approval shape/time checks as small independent guards.
-- D1's SQLite expression-depth limit is stricter than Bun SQLite for trigger
-- construction; the authority proof fragments below remain independently
-- correlated to the same immutable effect_id.
CREATE TRIGGER trg_agent_approval_owner_shape_identity_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND (
    NEW.effect_id IS NULL
    OR NEW.reviewer_grant_id IS NOT NULL
    OR NEW.requester_principal_type<>'agent'
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect identity');
END;

CREATE TRIGGER trg_agent_approval_owner_created_at_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect identity');
END;

CREATE TRIGGER trg_agent_approval_owner_expiry_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND (
    NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
    OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect identity');
END;

-- Keep the exact effect lookup separate from the shape guard above. D1's
-- SQLite expression-depth limit is sensitive to compound trigger predicates;
-- these independent guards preserve the same effect_id binding without
-- combining shape, identity, and time-window expressions in one tree.
CREATE TRIGGER trg_agent_approval_owner_effect_identity_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id
      AND e.effect_sha256=NEW.effect_sha256
      AND e.policy_version=NEW.policy_version
      AND e.approval_class='owner'
      AND e.status='approval_pending'
      AND e.approval_id IS NULL
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect identity');
END;

CREATE TRIGGER trg_agent_approval_owner_effect_window_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    WHERE e.effect_id=NEW.effect_id
      AND e.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
      AND e.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
      AND e.workload_id=NEW.requester_principal_id
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact owner effect identity');
END;

CREATE TRIGGER trg_agent_approval_owner_task_mission_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_missions m ON m.mission_id=t.mission_id
    WHERE e.effect_id=NEW.effect_id
      AND t.status='running'
      AND t.current_lease_id=e.lease_id
      AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=NEW.approver_user_id)
  )
BEGIN
  SELECT RAISE(ABORT,'owner approval requires the exact running task and non-self mission authority');
END;

CREATE TRIGGER trg_agent_approval_owner_lease_dispatch_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_task_leases l ON l.lease_id=e.lease_id
    JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
    WHERE e.effect_id=NEW.effect_id
      AND l.task_id=t.task_id
      AND l.dispatch_id=d.dispatch_id
      AND l.workload_id=e.workload_id
      AND l.released_at_epoch_seconds IS NULL
      AND l.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND d.task_id=t.task_id
      AND d.status='claimed'
      AND d.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
  )
BEGIN
  SELECT RAISE(ABORT,'owner approval requires the exact live lease and claimed dispatch');
END;

CREATE TRIGGER trg_agent_approval_owner_workload_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_workload_identities w ON w.workload_id=e.workload_id
    JOIN agent_registry a ON a.agent_id=w.agent_id
    WHERE e.effect_id=NEW.effect_id
      AND t.assigned_agent_id=w.agent_id
      AND w.status='active'
      AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
      AND w.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND a.lifecycle_state='active'
  )
BEGIN
  SELECT RAISE(ABORT,'owner approval requires the exact active workload and agent');
END;

CREATE TRIGGER trg_agent_approval_owner_grant_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_capability_grants g ON g.grant_id=e.grant_id
    JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
    WHERE e.effect_id=NEW.effect_id
      AND g.workload_id=e.workload_id
      AND g.status='active'
      AND g.resource_type=e.resource_type
      AND g.resource_id=e.resource_id
      AND g.operation=e.operation
      AND g.policy_version=e.policy_version
      AND g.tenant_id=t.tenant_id
      AND g.capability_id=t.required_capability_id
      AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
      AND g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND c.status='active'
      AND c.approval_class='owner'
  )
BEGIN
  SELECT RAISE(ABORT,'owner approval requires the exact active owner capability grant');
END;

CREATE TRIGGER trg_agent_approval_owner_policy_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
    WHERE e.effect_id=NEW.effect_id
      AND p.decision='allow'
      AND p.workload_id=e.workload_id
      AND p.grant_id=e.grant_id
      AND p.tenant_id=t.tenant_id
      AND p.capability_id=t.required_capability_id
      AND p.resource_type=e.resource_type
      AND p.resource_id=e.resource_id
      AND p.operation=e.operation
      AND p.policy_version=e.policy_version
      AND p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
      AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>NEW.created_at_epoch_seconds)
  )
BEGIN
  SELECT RAISE(ABORT,'owner approval requires the exact live allow policy decision');
END;

CREATE TRIGGER trg_agent_approval_requires_live_human_reviewer_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND (
    NEW.effect_id IS NULL
    OR NEW.reviewer_grant_id IS NULL
    OR NEW.authority_evidence_sha256 IS NOT NULL
    OR NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
    OR NEW.expires_at_epoch_seconds<=NEW.created_at_epoch_seconds
    OR NEW.expires_at_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
    OR NEW.requester_principal_type<>'agent'
    OR NOT EXISTS (
      SELECT 1 FROM agent_effect_intents e
      WHERE e.effect_id=NEW.effect_id
        AND e.effect_sha256=NEW.effect_sha256
        AND e.policy_version=NEW.policy_version
        AND e.approval_class='human'
        AND e.status='approval_pending'
        AND e.approval_id IS NULL
        AND e.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
        AND e.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
        AND e.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
        AND e.workload_id=NEW.requester_principal_id
    )
  )
BEGIN
  SELECT RAISE(ABORT,'approval requires a live exact human effect identity');
END;

CREATE TRIGGER trg_agent_approval_human_reviewer_grant_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_reviewer_grants rg ON rg.grant_id=NEW.reviewer_grant_id
    WHERE e.effect_id=NEW.effect_id
      AND rg.reviewer_user_id=NEW.approver_user_id
      AND rg.status='active'
      AND rg.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
      AND rg.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
      AND rg.tenant_id=t.tenant_id
      AND rg.capability_id=t.required_capability_id
      AND rg.resource_type=e.resource_type
      AND rg.resource_id=e.resource_id
      AND rg.operation=e.operation
      AND rg.policy_version=e.policy_version
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires the exact live reviewer grant');
END;

CREATE TRIGGER trg_agent_approval_human_task_mission_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_missions m ON m.mission_id=t.mission_id
    WHERE e.effect_id=NEW.effect_id
      AND t.status='running'
      AND t.current_lease_id=e.lease_id
      AND NOT (m.requester_principal_type='user' AND m.requester_principal_id=NEW.approver_user_id)
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires the exact running task and non-self mission authority');
END;

CREATE TRIGGER trg_agent_approval_human_lease_dispatch_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_task_leases l ON l.lease_id=e.lease_id
    JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
    WHERE e.effect_id=NEW.effect_id
      AND l.task_id=t.task_id
      AND l.dispatch_id=d.dispatch_id
      AND l.workload_id=e.workload_id
      AND l.released_at_epoch_seconds IS NULL
      AND l.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND d.task_id=t.task_id
      AND d.status='claimed'
      AND d.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires the exact live lease and claimed dispatch');
END;

CREATE TRIGGER trg_agent_approval_human_workload_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_workload_identities w ON w.workload_id=e.workload_id
    JOIN agent_registry a ON a.agent_id=w.agent_id
    WHERE e.effect_id=NEW.effect_id
      AND t.assigned_agent_id=w.agent_id
      AND w.status='active'
      AND w.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
      AND w.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND a.lifecycle_state='active'
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires the exact active workload and agent');
END;

CREATE TRIGGER trg_agent_approval_human_grant_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_capability_grants g ON g.grant_id=e.grant_id
    JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
    WHERE e.effect_id=NEW.effect_id
      AND g.workload_id=e.workload_id
      AND g.status='active'
      AND g.resource_type=e.resource_type
      AND g.resource_id=e.resource_id
      AND g.operation=e.operation
      AND g.policy_version=e.policy_version
      AND g.tenant_id=t.tenant_id
      AND g.capability_id=t.required_capability_id
      AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
      AND g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
      AND c.status='active'
      AND c.approval_class='human'
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires the exact active human capability grant');
END;

CREATE TRIGGER trg_agent_approval_human_policy_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_tasks t ON t.task_id=e.task_id
    JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
    WHERE e.effect_id=NEW.effect_id
      AND p.decision='allow'
      AND p.workload_id=e.workload_id
      AND p.grant_id=e.grant_id
      AND p.tenant_id=t.tenant_id
      AND p.capability_id=t.required_capability_id
      AND p.resource_type=e.resource_type
      AND p.resource_id=e.resource_id
      AND p.operation=e.operation
      AND p.policy_version=e.policy_version
      AND p.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
      AND (p.expires_at_epoch_seconds IS NULL OR p.expires_at_epoch_seconds>NEW.created_at_epoch_seconds)
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires the exact live allow policy decision');
END;


-- Approval insertion updates exactly the effect proven by the correlated guard.
DROP TRIGGER IF EXISTS trg_agent_approval_owner_decision_transitions_effect;
DROP TRIGGER IF EXISTS trg_agent_approval_human_decision_transitions_effect;

CREATE TRIGGER trg_agent_approval_owner_decision_transitions_effect
AFTER INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
BEGIN
  UPDATE agent_effect_intents
  SET status=CASE WHEN NEW.decision='approved' THEN 'authorized' ELSE 'rejected' END,
      approval_id=CASE WHEN NEW.decision='approved' THEN NEW.approval_id ELSE NULL END
  WHERE effect_id=NEW.effect_id
    AND effect_sha256=NEW.effect_sha256
    AND policy_version=NEW.policy_version
    AND approval_class='owner'
    AND status='approval_pending'
    AND approval_id IS NULL;
END;

CREATE TRIGGER trg_agent_approval_human_decision_transitions_effect
AFTER INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
BEGIN
  UPDATE agent_effect_intents
  SET status=CASE WHEN NEW.decision='approved' THEN 'authorized' ELSE 'rejected' END,
      approval_id=CASE WHEN NEW.decision='approved' THEN NEW.approval_id ELSE NULL END
  WHERE effect_id=NEW.effect_id
    AND effect_sha256=NEW.effect_sha256
    AND policy_version=NEW.policy_version
    AND approval_class='human'
    AND status='approval_pending'
    AND approval_id IS NULL;
END;

-- Validate the approval/effect identity again on every authorization and
-- execution transition. Legacy NULL effect_id records are readable only when
-- exactly one effect has the original digest/policy/class tuple; ambiguous
-- historical fan-out records fail closed.
CREATE TRIGGER trg_agent_effect_intent_exact_approval_binding
BEFORE UPDATE OF status,approval_id ON agent_effect_intents
WHEN NEW.approval_class IN ('owner','human')
  AND NEW.status IN ('authorized','executing')
  AND NOT EXISTS (
    SELECT 1
    FROM agent_approval_records approval
    WHERE approval.approval_id=NEW.approval_id
      AND approval.decision='approved'
      AND approval.authority_class=NEW.approval_class
      AND approval.effect_sha256=NEW.effect_sha256
      AND approval.policy_version=NEW.policy_version
      AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND approval.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
      AND (
        approval.effect_id=NEW.effect_id
        OR (
          approval.effect_id IS NULL
          AND (SELECT COUNT(*)
               FROM agent_effect_intents legacy
               WHERE legacy.effect_sha256=NEW.effect_sha256
                 AND legacy.policy_version=NEW.policy_version
                 AND legacy.approval_class=NEW.approval_class)=1
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM agent_approval_events revoked
        WHERE revoked.approval_id=approval.approval_id AND revoked.event_type='revoked'
      )
      AND (
        NEW.approval_class<>'human'
        OR EXISTS (
          SELECT 1 FROM agent_reviewer_grants reviewer
          WHERE reviewer.grant_id=approval.reviewer_grant_id
            AND reviewer.status='active'
            AND reviewer.not_before_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
            AND reviewer.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
            AND reviewer.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
            AND NOT EXISTS (
              SELECT 1 FROM agent_reviewer_grant_events revoked
              WHERE revoked.grant_id=reviewer.grant_id AND revoked.event_type='revoked'
            )
        )
      )
  )
BEGIN
  SELECT RAISE(ABORT,'agent effect approval must be bound to this exact effect and live authority');
END;


-- Independent verification may finalize an already-started or outcome-unknown
-- effect after the original approval expires. It must still prove that the
-- approval belongs to this exact effect. Historical NULL-effect-ID approvals
-- are accepted here only when their digest/policy/class identifies one effect.
CREATE TRIGGER trg_agent_effect_intent_exact_approval_commit_binding
BEFORE UPDATE OF status ON agent_effect_intents
WHEN NEW.status='committed'
  AND NEW.approval_class IN ('owner','human')
  AND NOT EXISTS (
    SELECT 1
    FROM agent_approval_records approval
    WHERE approval.approval_id=NEW.approval_id
      AND approval.decision='approved'
      AND approval.authority_class=NEW.approval_class
      AND approval.effect_sha256=NEW.effect_sha256
      AND approval.policy_version=NEW.policy_version
      AND (
        approval.effect_id=NEW.effect_id
        OR (
          approval.effect_id IS NULL
          AND (SELECT COUNT(*)
               FROM agent_effect_intents legacy
               WHERE legacy.effect_sha256=NEW.effect_sha256
                 AND legacy.policy_version=NEW.policy_version
                 AND legacy.approval_class=NEW.approval_class)=1
        )
      )
  )
BEGIN
  SELECT RAISE(ABORT,'effect finalization requires an exact or unambiguous legacy approval binding');
END;

-- The 0198 execution-start reviewer check also requires exact approval/effect
-- identity, with the same single-candidate fallback for unambiguous legacy rows.
DROP TRIGGER IF EXISTS trg_agent_human_effect_requires_live_reviewer_grant;
CREATE TRIGGER trg_agent_human_effect_requires_live_reviewer_grant
BEFORE UPDATE OF status ON agent_effect_intents
WHEN NEW.status='executing'
  AND NEW.approval_class='human'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_approval_records approval
    JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=approval.reviewer_grant_id
    WHERE approval.approval_id=NEW.approval_id
      AND approval.authority_class='human'
      AND approval.decision='approved'
      AND approval.effect_sha256=NEW.effect_sha256
      AND approval.policy_version=NEW.policy_version
      AND approval.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND approval.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
      AND (
        approval.effect_id=NEW.effect_id
        OR (
          approval.effect_id IS NULL
          AND (SELECT COUNT(*)
               FROM agent_effect_intents legacy
               WHERE legacy.effect_sha256=NEW.effect_sha256
                 AND legacy.policy_version=NEW.policy_version
                 AND legacy.approval_class='human')=1
        )
      )
      AND reviewer.status='active'
      AND reviewer.not_before_epoch_seconds<=CAST(strftime('%s','now') AS INTEGER)
      AND reviewer.expires_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
      AND reviewer.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
      AND NOT EXISTS (
        SELECT 1 FROM agent_approval_events revoked
        WHERE revoked.approval_id=approval.approval_id AND revoked.event_type='revoked'
      )
      AND NOT EXISTS (
        SELECT 1 FROM agent_reviewer_grant_events revoked
        WHERE revoked.grant_id=reviewer.grant_id AND revoked.event_type='revoked'
      )
  )
BEGIN
  SELECT RAISE(ABORT,'human approval requires an exact effect-bound live reviewer grant at execution start');
END;


-- Release both migration holds only after all exact-effect approval guards
-- and effect-bound transition checks above are installed. The 0326 drop is
-- defensive for databases that applied the bridge before this migration was
-- updated; 0327 normally retires it before reaching this point.
DROP TRIGGER IF EXISTS trg_agent_approval_migration_0326_hold;
DROP TRIGGER IF EXISTS trg_agent_approval_migration_0327_hold;
