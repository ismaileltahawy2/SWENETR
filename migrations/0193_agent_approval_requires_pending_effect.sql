-- Prevent detached or reusable approval records from being created.
-- A future approval workflow must first persist an exact approval_pending effect intent.
CREATE TRIGGER trg_agent_approval_record_requires_pending_effect
BEFORE INSERT ON agent_approval_records
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_effect_intents effect
  WHERE effect.effect_sha256=NEW.effect_sha256
    AND effect.policy_version=NEW.policy_version
    AND effect.approval_class=NEW.authority_class
    AND effect.status='approval_pending'
    AND effect.approval_id IS NULL
    AND effect.expires_at_epoch_seconds>=NEW.expires_at_epoch_seconds
    AND effect.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
    AND effect.created_at_epoch_seconds<=NEW.created_at_epoch_seconds
    AND NEW.requester_principal_type='agent'
    AND NEW.requester_principal_id=effect.workload_id
)
BEGIN
  SELECT RAISE(ABORT,'approval record must bind to an exact pending effect intent');
END;
