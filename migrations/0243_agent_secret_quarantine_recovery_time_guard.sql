-- Recovery timestamps must not predate the first durable cleanup failure.
CREATE TRIGGER trg_agent_workload_secret_quarantine_recovery_time_guard
BEFORE UPDATE OF status,recovered_at_epoch_seconds ON agent_workload_secret_quarantine
WHEN NEW.status='recovered'
  AND NEW.recovered_at_epoch_seconds<OLD.first_failure_epoch_seconds
BEGIN
  SELECT RAISE(ABORT,'workload secret quarantine recovery timestamp predates first failure');
END;

CREATE TRIGGER trg_agent_verifier_secret_quarantine_recovery_time_guard
BEFORE UPDATE OF status,recovered_at_epoch_seconds ON agent_verifier_secret_quarantine
WHEN NEW.status='recovered'
  AND NEW.recovered_at_epoch_seconds<OLD.first_failure_epoch_seconds
BEGIN
  SELECT RAISE(ABORT,'verifier secret quarantine recovery timestamp predates first failure');
END;
