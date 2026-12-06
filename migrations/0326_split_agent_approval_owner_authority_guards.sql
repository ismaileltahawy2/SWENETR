-- D1-safe fail-closed bridge for exact-effect approval binding.
-- Migration 0195's broad owner proof cannot be compiled by D1 SQLite. The
-- initial migration now installs a small unconditional hold; retain that hold
-- here rather than opening approval through independent digest-correlated
-- fragments. Because effect_sha256 is not unique on agent_effect_intents,
-- separate proofs keyed only by digest/policy can combine facts from different
-- rows. Migration 0327 replaces this bridge hold atomically; 0328 installs the
-- final owner and human proof fragments, each bound to immutable effect_id.

DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_authority;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_shape_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_effect_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_lease_dispatch_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_workload_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_grant_guard;
DROP TRIGGER IF EXISTS trg_agent_approval_requires_live_owner_policy_guard;

CREATE TRIGGER trg_agent_approval_migration_0326_hold
BEFORE INSERT ON agent_approval_records
BEGIN
  SELECT RAISE(ABORT,'agent approvals are temporarily held until exact effect binding is installed');
END;
