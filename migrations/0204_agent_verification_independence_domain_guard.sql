-- Reject evidence from a verifier that shares the executor's declared trust domain.
-- This is an additional database guard; it does not authenticate the verifier process.
CREATE TRIGGER trg_agent_effect_verification_independence_domain_guard
BEFORE INSERT ON agent_effect_verification_evidence
WHEN EXISTS (
  SELECT 1
  FROM agent_effect_execution_attempts attempt
  JOIN agent_workload_identities workload ON workload.workload_id=attempt.workload_id
  JOIN agent_registry executing_agent ON executing_agent.agent_id=workload.agent_id
  JOIN agent_verifier_registry verifier
    ON verifier.verifier_id=NEW.verifier_id
    AND verifier.verifier_version=NEW.verifier_version
    AND verifier.source_system=NEW.source_system
  WHERE attempt.attempt_id=NEW.attempt_id
    AND verifier.independence_domain=executing_agent.domain_key
)
BEGIN
  SELECT RAISE(ABORT,'verification evidence requires a verifier in a separate independence domain');
END;
