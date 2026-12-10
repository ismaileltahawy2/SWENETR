-- Require every approval authority to remain valid for the full approved effect lifetime.
-- 0328's exact-effect guards checked several credentials only at approval creation.
-- Keep these independent triggers small for D1 SQLite expression-depth limits.
-- The existing effect-window guard already requires e.expires_at_epoch_seconds
-- not to exceed the exact effect's immutable expiry.

CREATE TRIGGER trg_agent_approval_lease_lifetime_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_task_leases l ON l.lease_id=e.lease_id
  WHERE e.effect_id=NEW.effect_id
    AND l.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'approval authority must cover the complete effect lifetime');
END;

CREATE TRIGGER trg_agent_approval_dispatch_lifetime_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_task_dispatches d ON d.dispatch_id=e.dispatch_id
  WHERE e.effect_id=NEW.effect_id
    AND d.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'approval authority must cover the complete effect lifetime');
END;

CREATE TRIGGER trg_agent_approval_workload_lifetime_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_workload_identities w ON w.workload_id=e.workload_id
  WHERE e.effect_id=NEW.effect_id
    AND w.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'approval authority must cover the complete effect lifetime');
END;

CREATE TRIGGER trg_agent_approval_capability_grant_lifetime_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_capability_grants g ON g.grant_id=e.grant_id
  WHERE e.effect_id=NEW.effect_id
    AND g.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
)
BEGIN
  SELECT RAISE(ABORT,'approval authority must cover the complete effect lifetime');
END;

CREATE TRIGGER trg_agent_approval_policy_lifetime_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_policy_decisions p ON p.decision_id=e.policy_decision_id
  WHERE e.effect_id=NEW.effect_id
    AND (p.expires_at_epoch_seconds IS NULL
      OR p.expires_at_epoch_seconds>=e.expires_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'approval authority must cover the complete effect lifetime');
END;

CREATE TRIGGER trg_agent_approval_task_deadline_lifetime_guard
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents e
  JOIN agent_tasks t ON t.task_id=e.task_id
  WHERE e.effect_id=NEW.effect_id
    AND (t.deadline_epoch_seconds IS NULL
      OR t.deadline_epoch_seconds>=e.expires_at_epoch_seconds)
)
BEGIN
  SELECT RAISE(ABORT,'approval authority must cover the complete effect lifetime');
END;

-- Human approval also depends on a tenant reviewer grant, which must outlive the effect.

CREATE TRIGGER trg_agent_approval_reviewer_grant_lifetime_guard
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
  AND NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents e
    JOIN agent_reviewer_grants reviewer ON reviewer.grant_id=NEW.reviewer_grant_id
    WHERE e.effect_id=NEW.effect_id
      AND reviewer.expires_at_epoch_seconds>=e.expires_at_epoch_seconds
  )
BEGIN
  SELECT RAISE(ABORT,'approval authority must cover the complete effect lifetime');
END;
