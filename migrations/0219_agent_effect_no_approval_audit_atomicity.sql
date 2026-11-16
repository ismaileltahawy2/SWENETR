-- HR3k hardening: bind the immutable authorization record and its audit event to the same atomic transition.
DROP TRIGGER trg_agent_effect_no_approval_authorization_required;

CREATE TRIGGER trg_agent_effect_no_approval_audit_insert_guard
BEFORE INSERT ON agent_audit_events
WHEN NEW.event_type='agent.effect.authorized_without_approval'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_no_approval_authorizations authorization
    JOIN agent_effect_intents effect ON effect.effect_id=authorization.effect_id
    WHERE authorization.effect_id=NEW.entity_id
      AND effect.status='prepared' AND effect.approval_class='none' AND effect.approval_id IS NULL
      AND NEW.actor_principal_type='agent'
      AND NEW.actor_principal_id=authorization.workload_id
      AND NEW.entity_type='agent_effect_intent'
      AND NEW.idempotency_key=authorization.idempotency_key || ':audit'
      AND json_valid(NEW.details_json)
      AND json_extract(NEW.details_json,'$.event')='agent.effect.authorized_without_approval'
      AND json_extract(NEW.details_json,'$.authorizationId')=authorization.authorization_id
      AND json_extract(NEW.details_json,'$.effectId')=authorization.effect_id
      AND json_extract(NEW.details_json,'$.workloadId')=authorization.workload_id
      AND json_extract(NEW.details_json,'$.agentId')=authorization.agent_id
      AND json_extract(NEW.details_json,'$.leaseId')=authorization.lease_id
      AND json_extract(NEW.details_json,'$.leaseGeneration')=authorization.lease_generation
      AND json_extract(NEW.details_json,'$.effectSha256')=authorization.effect_sha256
      AND json_extract(NEW.details_json,'$.payloadSha256')=authorization.payload_sha256
      AND json_extract(NEW.details_json,'$.approvalClass')='none'
      AND json_extract(NEW.details_json,'$.adapterInvoked')=0
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization audit must match its immutable live authorization record');
END;

CREATE TRIGGER trg_agent_effect_no_approval_authorization_required
BEFORE UPDATE OF status ON agent_effect_intents
WHEN OLD.status='prepared' AND NEW.status='authorized' AND OLD.approval_class='none'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_no_approval_authorizations authorization
    JOIN agent_audit_events audit ON audit.entity_id=authorization.effect_id
    WHERE authorization.effect_id=OLD.effect_id
      AND authorization.workload_id=OLD.workload_id
      AND authorization.lease_id=OLD.lease_id
      AND authorization.effect_sha256=OLD.effect_sha256
      AND authorization.payload_sha256=OLD.payload_sha256
      AND audit.event_type='agent.effect.authorized_without_approval'
      AND audit.entity_type='agent_effect_intent'
      AND audit.actor_principal_type='agent'
      AND audit.actor_principal_id=authorization.workload_id
      AND audit.idempotency_key=authorization.idempotency_key || ':audit'
      AND json_valid(audit.details_json)
      AND json_extract(audit.details_json,'$.authorizationId')=authorization.authorization_id
      AND json_extract(audit.details_json,'$.effectId')=authorization.effect_id
      AND json_extract(audit.details_json,'$.effectSha256')=authorization.effect_sha256
      AND json_extract(audit.details_json,'$.payloadSha256')=authorization.payload_sha256
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval effect requires matching immutable authorization and audit evidence');
END;