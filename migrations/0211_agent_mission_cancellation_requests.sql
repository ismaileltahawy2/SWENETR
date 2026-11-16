-- Durable mission cancellation requests and independent human decisions.
-- This migration stores intent and review only; it never changes mission/task state
-- or terminates dispatches, leases, or external effects.
CREATE TABLE agent_mission_cancellation_requests (
  request_id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL REFERENCES agent_missions(mission_id),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0 AND tenant_id<>'*'),
  requester_principal_type TEXT NOT NULL CHECK(requester_principal_type IN ('agent','service','user','system')),
  requester_principal_id TEXT NOT NULL CHECK(length(trim(requester_principal_id))>0),
  plan_version TEXT NOT NULL CHECK(length(trim(plan_version))>0),
  plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
  task_snapshot_sha256 TEXT NOT NULL CHECK(length(task_snapshot_sha256)=64 AND task_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  reason_details_json TEXT NOT NULL CHECK(json_valid(reason_details_json)),
  request_sha256 TEXT NOT NULL CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^0-9a-f]*'),
  schema_version TEXT NOT NULL CHECK(length(trim(schema_version))>0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  UNIQUE(request_id,mission_id,tenant_id)
);
CREATE INDEX idx_agent_mission_cancellation_requests_scope
  ON agent_mission_cancellation_requests(mission_id,tenant_id,created_at_epoch_seconds);

CREATE TABLE agent_mission_cancellation_decisions (
  decision_id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  mission_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  reviewer_grant_id TEXT NOT NULL REFERENCES agent_reviewer_grants(grant_id),
  decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  request_sha256 TEXT NOT NULL CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^0-9a-f]*'),
  plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
  task_snapshot_sha256 TEXT NOT NULL CHECK(length(task_snapshot_sha256)=64 AND task_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  FOREIGN KEY(request_id,mission_id,tenant_id)
    REFERENCES agent_mission_cancellation_requests(request_id,mission_id,tenant_id)
);
CREATE INDEX idx_agent_mission_cancellation_decisions_mission
  ON agent_mission_cancellation_decisions(mission_id,tenant_id,created_at_epoch_seconds);

CREATE TABLE agent_mission_cancellation_events (
  event_id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES agent_mission_cancellation_requests(request_id),
  decision_id TEXT REFERENCES agent_mission_cancellation_decisions(decision_id),
  mission_id TEXT NOT NULL REFERENCES agent_missions(mission_id),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0),
  event_type TEXT NOT NULL CHECK(event_type IN ('requested','approved','rejected')),
  actor_principal_type TEXT NOT NULL CHECK(actor_principal_type IN ('agent','service','user','system')),
  actor_principal_id TEXT NOT NULL CHECK(length(trim(actor_principal_id))>0),
  evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  CHECK((event_type='requested' AND decision_id IS NULL)
     OR (event_type IN ('approved','rejected') AND decision_id IS NOT NULL))
);

CREATE TRIGGER trg_agent_mission_cancellation_request_insert_guard
BEFORE INSERT ON agent_mission_cancellation_requests
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
 OR NOT EXISTS (
   SELECT 1 FROM agent_missions m
   WHERE m.mission_id=NEW.mission_id
     AND m.tenant_id=NEW.tenant_id
     AND m.requester_principal_type=NEW.requester_principal_type
     AND m.requester_principal_id=NEW.requester_principal_id
     AND m.plan_version=NEW.plan_version
     AND m.plan_sha256=NEW.plan_sha256
     AND m.status NOT IN ('succeeded','failed','cancelled','abstained')
 )
BEGIN
  SELECT RAISE(ABORT,'cancellation request must match the live mission requester, tenant and plan');
END;

CREATE TRIGGER trg_agent_mission_cancellation_decision_insert_guard
BEFORE INSERT ON agent_mission_cancellation_decisions
WHEN NEW.created_at_epoch_seconds>CAST(strftime('%s','now') AS INTEGER)
 OR NOT EXISTS (
   SELECT 1
   FROM agent_mission_cancellation_requests r
   JOIN agent_missions m ON m.mission_id=r.mission_id
   JOIN agent_reviewer_grants g ON g.grant_id=NEW.reviewer_grant_id
   JOIN agent_capability_definitions c ON c.capability_id=g.capability_id
   WHERE r.request_id=NEW.request_id
     AND r.mission_id=NEW.mission_id
     AND r.tenant_id=NEW.tenant_id
     AND r.request_sha256=NEW.request_sha256
     AND r.plan_sha256=NEW.plan_sha256
     AND r.task_snapshot_sha256=NEW.task_snapshot_sha256
     AND m.tenant_id=r.tenant_id
     AND m.plan_sha256=r.plan_sha256
     AND m.status NOT IN ('succeeded','failed','cancelled','abstained')
     -- Any task/dispatch/lease/effect-attempt mutation after request creation
     -- makes the reviewed task snapshot stale. Same-second writes fail closed.
     AND NOT EXISTS (
       SELECT 1 FROM agent_tasks t
       WHERE t.mission_id=r.mission_id
         AND (t.created_at_epoch_seconds>=r.created_at_epoch_seconds
           OR t.updated_at_epoch_seconds>=r.created_at_epoch_seconds)
     )
     AND NOT EXISTS (
       SELECT 1 FROM agent_task_dispatches d
       JOIN agent_tasks t ON t.task_id=d.task_id
       WHERE t.mission_id=r.mission_id
         AND d.issued_at_epoch_seconds>=r.created_at_epoch_seconds
     )
     AND NOT EXISTS (
       SELECT 1 FROM agent_task_leases l
       JOIN agent_tasks t ON t.task_id=l.task_id
       WHERE t.mission_id=r.mission_id
         AND (l.acquired_at_epoch_seconds>=r.created_at_epoch_seconds
           OR l.heartbeat_at_epoch_seconds>=r.created_at_epoch_seconds
           OR l.released_at_epoch_seconds>=r.created_at_epoch_seconds)
     )
     AND NOT EXISTS (
       SELECT 1 FROM agent_task_events e
       JOIN agent_tasks t ON t.task_id=e.task_id
       WHERE t.mission_id=r.mission_id
         AND e.created_at_epoch_seconds>=r.created_at_epoch_seconds
     )
     AND NOT EXISTS (
       SELECT 1 FROM agent_effect_execution_attempts a
       JOIN agent_effect_intents e ON e.effect_id=a.effect_id
       JOIN agent_tasks t ON t.task_id=e.task_id
       WHERE t.mission_id=r.mission_id
         AND (a.started_at_epoch_seconds>=r.created_at_epoch_seconds\n           OR a.finished_at_epoch_seconds>=r.created_at_epoch_seconds)
     )
     AND NOT (r.requester_principal_type='user'
       AND r.requester_principal_id=NEW.reviewer_user_id)
     AND g.reviewer_user_id=NEW.reviewer_user_id
     AND g.tenant_id=r.tenant_id
     AND g.resource_type='mission'
     AND g.resource_id=r.mission_id
     AND g.operation='approve_cancellation'
     AND g.policy_version=m.policy_version
     AND g.status='active'
     AND g.not_before_epoch_seconds<=NEW.created_at_epoch_seconds
     AND g.expires_at_epoch_seconds>NEW.created_at_epoch_seconds
     AND c.status='active'
     AND c.approval_class='human'
     AND c.resource_type='mission'
     AND c.operation='approve_cancellation'
     AND c.policy_version=m.policy_version
 )
BEGIN
  SELECT RAISE(ABORT,'cancellation decision requires the exact live independent mission reviewer grant and current request evidence');
END;

CREATE TRIGGER trg_agent_mission_cancellation_request_event
AFTER INSERT ON agent_mission_cancellation_requests
BEGIN
  INSERT INTO agent_mission_cancellation_events
    (event_id,request_id,mission_id,tenant_id,event_type,actor_principal_type,
     actor_principal_id,evidence_sha256,idempotency_key,created_at_epoch_seconds)
  VALUES
    ('cancel-request:'||NEW.request_id,NEW.request_id,NEW.mission_id,NEW.tenant_id,
     'requested',NEW.requester_principal_type,NEW.requester_principal_id,
     NEW.request_sha256,'cancel-request-event:'||NEW.idempotency_key,NEW.created_at_epoch_seconds);
END;

CREATE TRIGGER trg_agent_mission_cancellation_decision_event
AFTER INSERT ON agent_mission_cancellation_decisions
BEGIN
  INSERT INTO agent_mission_cancellation_events
    (event_id,request_id,decision_id,mission_id,tenant_id,event_type,actor_principal_type,
     actor_principal_id,evidence_sha256,idempotency_key,created_at_epoch_seconds)
  SELECT
    'cancel-decision:'||NEW.decision_id,NEW.request_id,NEW.decision_id,NEW.mission_id,
    NEW.tenant_id,NEW.decision,'user',NEW.reviewer_user_id,NEW.request_sha256,
    'cancel-decision-event:'||NEW.idempotency_key,NEW.created_at_epoch_seconds;
END;

CREATE TRIGGER trg_agent_mission_cancellation_requests_no_update
BEFORE UPDATE ON agent_mission_cancellation_requests
BEGIN SELECT RAISE(ABORT,'cancellation requests are immutable'); END;
CREATE TRIGGER trg_agent_mission_cancellation_requests_no_delete
BEFORE DELETE ON agent_mission_cancellation_requests
BEGIN SELECT RAISE(ABORT,'cancellation requests are retained as audit evidence'); END;
CREATE TRIGGER trg_agent_mission_cancellation_decisions_no_update
BEFORE UPDATE ON agent_mission_cancellation_decisions
BEGIN SELECT RAISE(ABORT,'cancellation decisions are immutable'); END;
CREATE TRIGGER trg_agent_mission_cancellation_decisions_no_delete
BEFORE DELETE ON agent_mission_cancellation_decisions
BEGIN SELECT RAISE(ABORT,'cancellation decisions are retained as audit evidence'); END;
CREATE TRIGGER trg_agent_mission_cancellation_events_no_update
BEFORE UPDATE ON agent_mission_cancellation_events
BEGIN SELECT RAISE(ABORT,'cancellation events are append-only'); END;
CREATE TRIGGER trg_agent_mission_cancellation_events_no_delete
BEFORE DELETE ON agent_mission_cancellation_events
BEGIN SELECT RAISE(ABORT,'cancellation events are append-only'); END;
