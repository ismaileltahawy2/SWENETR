-- HR3k hardening: persist the exact grant and policy-decision references in the immutable authorization record.
ALTER TABLE agent_effect_no_approval_authorizations
  ADD COLUMN grant_id TEXT REFERENCES agent_capability_grants(grant_id);
ALTER TABLE agent_effect_no_approval_authorizations
  ADD COLUMN policy_decision_id TEXT REFERENCES agent_policy_decisions(decision_id);

CREATE TRIGGER trg_agent_effect_no_approval_authorization_authority_binding
BEFORE INSERT ON agent_effect_no_approval_authorizations
WHEN NEW.grant_id IS NULL OR NEW.policy_decision_id IS NULL
  OR NOT EXISTS (
    SELECT 1 FROM agent_effect_intents effect
    WHERE effect.effect_id=NEW.effect_id
      AND effect.grant_id=NEW.grant_id
      AND effect.policy_decision_id=NEW.policy_decision_id
      AND effect.workload_id=NEW.workload_id
      AND effect.lease_id=NEW.lease_id
      AND effect.effect_sha256=NEW.effect_sha256
      AND effect.payload_sha256=NEW.payload_sha256
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval authorization must persist the exact grant and policy decision');
END;

CREATE TRIGGER trg_agent_effect_no_approval_attempt_authority_binding
BEFORE INSERT ON agent_effect_execution_attempts
WHEN EXISTS (SELECT 1 FROM agent_effect_intents effect
  WHERE effect.effect_id=NEW.effect_id AND effect.approval_class='none')
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_intents effect
    JOIN agent_effect_no_approval_authorizations authorization
      ON authorization.effect_id=effect.effect_id
    WHERE effect.effect_id=NEW.effect_id
      AND authorization.grant_id=effect.grant_id
      AND authorization.policy_decision_id=effect.policy_decision_id
      AND authorization.workload_id=effect.workload_id
      AND authorization.lease_id=effect.lease_id
      AND authorization.lease_generation=NEW.lease_generation
      AND authorization.effect_sha256=effect.effect_sha256
      AND authorization.payload_sha256=effect.payload_sha256
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval execution attempt must bind to the exact persisted grant and policy decision');
END;

DROP TRIGGER trg_agent_effect_no_approval_audit_insert_guard;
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
      AND json_extract(NEW.details_json,'$.grantId')=authorization.grant_id
      AND json_extract(NEW.details_json,'$.policyDecisionId')=authorization.policy_decision_id
      AND json_extract(NEW.details_json,'$.effectSha256')=authorization.effect_sha256
      AND json_extract(NEW.details_json,'$.payloadSha256')=authorization.payload_sha256
      AND json_extract(NEW.details_json,'$.approvalClass')='none'
      AND json_extract(NEW.details_json,'$.adapterInvoked')=0
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval audit must match the exact authorization, grant and policy decision');
END;

DROP TRIGGER trg_agent_effect_no_approval_authorization_required;
CREATE TRIGGER trg_agent_effect_no_approval_authorization_required
BEFORE UPDATE OF status ON agent_effect_intents
WHEN OLD.status='prepared' AND NEW.status='authorized' AND OLD.approval_class='none'
  AND NOT EXISTS (
    SELECT 1 FROM agent_effect_no_approval_authorizations authorization
    JOIN agent_audit_events audit ON audit.entity_id=authorization.effect_id
    WHERE authorization.effect_id=OLD.effect_id
      AND authorization.workload_id=OLD.workload_id
      AND authorization.lease_id=OLD.lease_id
      AND authorization.grant_id=OLD.grant_id
      AND authorization.policy_decision_id=OLD.policy_decision_id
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
      AND json_extract(audit.details_json,'$.grantId')=authorization.grant_id
      AND json_extract(audit.details_json,'$.policyDecisionId')=authorization.policy_decision_id
      AND json_extract(audit.details_json,'$.effectSha256')=authorization.effect_sha256
      AND json_extract(audit.details_json,'$.payloadSha256')=authorization.payload_sha256
  )
BEGIN
  SELECT RAISE(ABORT,'no-approval effect requires matching immutable authorization and audit evidence');
END;