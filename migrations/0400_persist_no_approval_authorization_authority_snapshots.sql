-- Persist the exact grant and policy decision on no-approval authorization evidence.
-- The service reads and writes these fields for idempotent replay verification.
-- Migration 0218 created this table without authority snapshot columns. This forward
-- migration adds the nullable FK columns, backfills legacy rows, and restores guards.
-- Migration 0218 created the table without these snapshots. Add nullable FK columns
-- before backfill so this migration also works on a database replaying the actual chain.
ALTER TABLE agent_effect_no_approval_authorizations
  ADD COLUMN grant_id TEXT REFERENCES agent_capability_grants(grant_id);
ALTER TABLE agent_effect_no_approval_authorizations
  ADD COLUMN policy_decision_id TEXT REFERENCES agent_policy_decisions(decision_id);

-- The authorization evidence is immutable. Temporarily retire that guard only
-- while backfilling the two newly introduced immutable snapshot columns.
DROP TRIGGER IF EXISTS trg_agent_effect_no_approval_authorization_no_update;

UPDATE agent_effect_no_approval_authorizations
SET grant_id = (
      SELECT effect.grant_id
      FROM agent_effect_intents effect
      WHERE effect.effect_id=agent_effect_no_approval_authorizations.effect_id
    ),
    policy_decision_id = (
      SELECT effect.policy_decision_id
      FROM agent_effect_intents effect
      WHERE effect.effect_id=agent_effect_no_approval_authorizations.effect_id
    );

CREATE TRIGGER trg_agent_effect_no_approval_authorization_authority_snapshot_insert_guard
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NEW.grant_id IS NULL
  OR NEW.policy_decision_id IS NULL
  OR NOT EXISTS (
    SELECT 1
    FROM agent_effect_intents effect
    WHERE effect.effect_id=NEW.effect_id
      AND effect.grant_id=NEW.grant_id
      AND effect.policy_decision_id=NEW.policy_decision_id
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization must snapshot the exact effect grant and policy decision');
END;

CREATE TRIGGER trg_agent_effect_no_approval_authorization_no_update
BEFORE UPDATE ON agent_effect_no_approval_authorizations
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization evidence is immutable');
END;
