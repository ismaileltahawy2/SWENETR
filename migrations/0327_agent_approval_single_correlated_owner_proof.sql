-- Transitional fail-closed boundary for the approval identity repair.
--
-- A digest/policy tuple is not a unique effect identity. Before effect_id is
-- added by migration 0328, a collection of smaller BEFORE INSERT triggers
-- cannot safely prove all authority facts against one and the same effect row.
-- The former single correlated proof exceeded SQLite/D1's expression-depth
-- limit during migration creation. Do not weaken the proof or split it across
-- independently matched effect rows.
--
-- Deny owner and human approvals during this short migration boundary. The
-- immediately following migration 0328 adds immutable effect_id, installs
-- bounded per-proof guards all keyed to that exact effect row, and replaces
-- these temporary deny triggers. If migration execution stops here, approvals
-- remain unavailable rather than being accepted on incomplete evidence.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_effect_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_grant_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_lease_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_policy_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_shape_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_human_reviewer_authority;

CREATE TRIGGER trg_agent_approval_requires_live_owner_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='owner'
BEGIN
  SELECT RAISE(ABORT,'owner approvals are unavailable until exact effect binding is installed');
END;

CREATE TRIGGER trg_agent_approval_requires_live_human_reviewer_authority
BEFORE INSERT ON agent_approval_records
WHEN NEW.authority_class='human'
BEGIN
  SELECT RAISE(ABORT,'human approvals are unavailable until exact effect binding is installed');
END;
