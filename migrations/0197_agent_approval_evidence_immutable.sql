-- Approval decisions and their revocation evidence are append-only.
CREATE TRIGGER trg_agent_approval_record_no_update
BEFORE UPDATE ON agent_approval_records
BEGIN
  SELECT RAISE(ABORT,'approval decisions are immutable');
END;

CREATE TRIGGER trg_agent_approval_record_no_delete
BEFORE DELETE ON agent_approval_records
BEGIN
  SELECT RAISE(ABORT,'approval decisions are retained as audit evidence');
END;

CREATE TRIGGER trg_agent_approval_event_no_update
BEFORE UPDATE ON agent_approval_events
BEGIN
  SELECT RAISE(ABORT,'approval events are immutable');
END;

CREATE TRIGGER trg_agent_approval_event_no_delete
BEFORE DELETE ON agent_approval_events
BEGIN
  SELECT RAISE(ABORT,'approval events are retained as audit evidence');
END;
