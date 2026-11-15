-- A revocation is accepted only while the effect is authorized and has
-- not crossed into execution. The transition is atomic and fail-closed.
CREATE TRIGGER trg_agent_approval_revoke_requires_authorized_effect
BEFORE INSERT ON agent_approval_events
WHEN NEW.event_type<>'revoked'
  OR NOT EXISTS (
    SELECT 1
    FROM agent_approval_records approval
    JOIN agent_effect_intents effect
      ON effect.approval_id=approval.approval_id
     AND effect.effect_sha256=approval.effect_sha256
     AND effect.policy_version=approval.policy_version
    WHERE approval.approval_id=NEW.approval_id
      AND approval.authority_class='owner'
      AND approval.decision='approved'
      AND effect.approval_class='owner'
      AND effect.status='authorized'
  )
BEGIN
  SELECT RAISE(ABORT,'only an authorized owner-approved effect can be revoked before execution');
END;

CREATE TRIGGER trg_agent_approval_revocation_rejects_effect
AFTER INSERT ON agent_approval_events
WHEN NEW.event_type='revoked'
BEGIN
  UPDATE agent_effect_intents
  SET status='rejected'
  WHERE approval_id=NEW.approval_id
    AND approval_class='owner'
    AND status='authorized';
END;
