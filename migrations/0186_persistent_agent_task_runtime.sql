-- SWENETR persistent agent mission/task runtime foundation.
-- Additive schema only. No queue, worker, credentials, effects or financial permissions.

CREATE TABLE agent_missions (
  mission_id TEXT PRIMARY KEY,
  mission_type TEXT NOT NULL CHECK(length(trim(mission_type))>0),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0),
  requester_principal_type TEXT NOT NULL CHECK(requester_principal_type IN ('agent','service','user','system')),
  requester_principal_id TEXT NOT NULL CHECK(length(trim(requester_principal_id))>0),
  input_schema_version TEXT NOT NULL CHECK(length(trim(input_schema_version))>0),
  input_json TEXT NOT NULL CHECK(json_valid(input_json)),
  input_sha256 TEXT NOT NULL CHECK(length(input_sha256)=64 AND input_sha256 NOT GLOB '*[^0-9a-f]*'),
  plan_version TEXT NOT NULL CHECK(length(trim(plan_version))>0),
  plan_json TEXT NOT NULL CHECK(json_valid(plan_json)),
  plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
  policy_version TEXT NOT NULL CHECK(length(trim(policy_version))>0),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK(status IN ('queued','planning','ready','running','needs_human_review','succeeded','failed','cancelled','abstained')),
  priority INTEGER NOT NULL DEFAULT 0 CHECK(priority BETWEEN -100 AND 100),
  deadline_epoch_seconds INTEGER CHECK(deadline_epoch_seconds IS NULL OR deadline_epoch_seconds>0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  updated_at_epoch_seconds INTEGER NOT NULL CHECK(updated_at_epoch_seconds>=created_at_epoch_seconds)
);

CREATE TABLE agent_mission_revisions (
  revision_id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL REFERENCES agent_missions(mission_id),
  revision_number INTEGER NOT NULL CHECK(revision_number>=1),
  plan_json TEXT NOT NULL CHECK(json_valid(plan_json)),
  plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
  author_principal_type TEXT NOT NULL CHECK(author_principal_type IN ('agent','service','user','system')),
  author_principal_id TEXT NOT NULL CHECK(length(trim(author_principal_id))>0),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  UNIQUE(mission_id,revision_number)
);

CREATE TABLE agent_tasks (
  task_id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL REFERENCES agent_missions(mission_id),
  parent_task_id TEXT REFERENCES agent_tasks(task_id),
  task_key TEXT NOT NULL CHECK(length(trim(task_key))>0),
  assigned_agent_id TEXT NOT NULL REFERENCES agent_registry(agent_id),
  required_capability_id TEXT NOT NULL REFERENCES agent_capability_definitions(capability_id),
  tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id))>0),
  resource_type TEXT NOT NULL CHECK(length(trim(resource_type))>0),
  resource_id TEXT NOT NULL CHECK(length(trim(resource_id))>0),
  operation TEXT NOT NULL CHECK(length(trim(operation))>0),
  policy_version TEXT NOT NULL CHECK(length(trim(policy_version))>0),
  input_json TEXT NOT NULL CHECK(json_valid(input_json)),
  input_sha256 TEXT NOT NULL CHECK(length(input_sha256)=64 AND input_sha256 NOT GLOB '*[^0-9a-f]*'),
  output_schema_version TEXT NOT NULL CHECK(length(trim(output_schema_version))>0),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK(status IN ('queued','policy_checked','dispatched','claimed','running','succeeded','failed','denied','expired','cancelled','abstained','needs_human_review')),
  attempt_number INTEGER NOT NULL DEFAULT 0 CHECK(attempt_number>=0),
  max_attempts INTEGER NOT NULL DEFAULT 1 CHECK(max_attempts BETWEEN 1 AND 10),
  not_before_epoch_seconds INTEGER NOT NULL CHECK(not_before_epoch_seconds>=0),
  deadline_epoch_seconds INTEGER CHECK(deadline_epoch_seconds IS NULL OR deadline_epoch_seconds>not_before_epoch_seconds),
  current_dispatch_id TEXT,
  current_lease_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  updated_at_epoch_seconds INTEGER NOT NULL CHECK(updated_at_epoch_seconds>=created_at_epoch_seconds),
  UNIQUE(mission_id,task_key),
  CHECK(parent_task_id IS NULL OR parent_task_id<>task_id)
);

CREATE INDEX idx_agent_tasks_ready
  ON agent_tasks(status,not_before_epoch_seconds,deadline_epoch_seconds);
CREATE INDEX idx_agent_tasks_mission
  ON agent_tasks(mission_id,status);

CREATE TABLE agent_task_dispatches (
  dispatch_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES agent_tasks(task_id),
  workload_id TEXT NOT NULL REFERENCES agent_workload_identities(workload_id),
  grant_id TEXT NOT NULL REFERENCES agent_capability_grants(grant_id),
  policy_decision_id TEXT NOT NULL REFERENCES agent_policy_decisions(decision_id),
  dispatch_sequence INTEGER NOT NULL CHECK(dispatch_sequence>=1),
  status TEXT NOT NULL DEFAULT 'issued' CHECK(status IN ('issued','claimed','expired','revoked')),
  issued_at_epoch_seconds INTEGER NOT NULL CHECK(issued_at_epoch_seconds>=0),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>issued_at_epoch_seconds),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  UNIQUE(task_id,dispatch_sequence)
);
CREATE INDEX idx_agent_dispatches_workload_status
  ON agent_task_dispatches(workload_id,status,expires_at_epoch_seconds);

CREATE TABLE agent_task_leases (
  lease_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES agent_tasks(task_id),
  dispatch_id TEXT NOT NULL REFERENCES agent_task_dispatches(dispatch_id),
  workload_id TEXT NOT NULL REFERENCES agent_workload_identities(workload_id),
  lease_generation INTEGER NOT NULL CHECK(lease_generation>=1),
  lease_token_sha256 TEXT NOT NULL CHECK(length(lease_token_sha256)=64 AND lease_token_sha256 NOT GLOB '*[^0-9a-f]*'),
  acquired_at_epoch_seconds INTEGER NOT NULL CHECK(acquired_at_epoch_seconds>=0),
  heartbeat_at_epoch_seconds INTEGER NOT NULL CHECK(heartbeat_at_epoch_seconds>=acquired_at_epoch_seconds),
  expires_at_epoch_seconds INTEGER NOT NULL CHECK(expires_at_epoch_seconds>heartbeat_at_epoch_seconds),
  released_at_epoch_seconds INTEGER,
  terminal_reason TEXT,
  UNIQUE(task_id,lease_generation),
  CHECK(released_at_epoch_seconds IS NULL OR released_at_epoch_seconds>=acquired_at_epoch_seconds),
  CHECK((released_at_epoch_seconds IS NULL AND terminal_reason IS NULL)
    OR (released_at_epoch_seconds IS NOT NULL AND terminal_reason IS NOT NULL))
);
CREATE INDEX idx_agent_task_leases_active
  ON agent_task_leases(task_id,expires_at_epoch_seconds,released_at_epoch_seconds);

CREATE TABLE agent_task_events (
  event_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES agent_tasks(task_id),
  from_status TEXT,
  to_status TEXT NOT NULL CHECK(to_status IN ('queued','policy_checked','dispatched','claimed','running','succeeded','failed','denied','expired','cancelled','abstained','needs_human_review')),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  actor_principal_type TEXT NOT NULL CHECK(actor_principal_type IN ('agent','service','user','system')),
  actor_principal_id TEXT NOT NULL CHECK(length(trim(actor_principal_id))>0),
  evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  details_json TEXT NOT NULL CHECK(json_valid(details_json)),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0)
);
CREATE INDEX idx_agent_task_events_task_time
  ON agent_task_events(task_id,created_at_epoch_seconds);

-- Immutable authority scope and mission/task inputs; only status/progress metadata may change.
CREATE TRIGGER trg_agent_mission_immutable_intent
BEFORE UPDATE ON agent_missions
WHEN NEW.mission_id IS NOT OLD.mission_id
 OR NEW.mission_type IS NOT OLD.mission_type
 OR NEW.tenant_id IS NOT OLD.tenant_id
 OR NEW.requester_principal_type IS NOT OLD.requester_principal_type
 OR NEW.requester_principal_id IS NOT OLD.requester_principal_id
 OR NEW.input_schema_version IS NOT OLD.input_schema_version
 OR NEW.input_json IS NOT OLD.input_json
 OR NEW.input_sha256 IS NOT OLD.input_sha256
 OR NEW.plan_version IS NOT OLD.plan_version
 OR NEW.plan_json IS NOT OLD.plan_json
 OR NEW.plan_sha256 IS NOT OLD.plan_sha256
 OR NEW.policy_version IS NOT OLD.policy_version
 OR NEW.priority IS NOT OLD.priority
 OR NEW.deadline_epoch_seconds IS NOT OLD.deadline_epoch_seconds
 OR NEW.idempotency_key IS NOT OLD.idempotency_key
 OR NEW.created_at_epoch_seconds IS NOT OLD.created_at_epoch_seconds
BEGIN SELECT RAISE(ABORT,'mission intent is immutable; append a revision instead'); END;

CREATE TRIGGER trg_agent_mission_no_delete
BEFORE DELETE ON agent_missions
BEGIN SELECT RAISE(ABORT,'missions are retained as execution evidence'); END;

CREATE TRIGGER trg_agent_mission_revisions_no_update
BEFORE UPDATE ON agent_mission_revisions
BEGIN SELECT RAISE(ABORT,'mission plan revisions are append-only'); END;
CREATE TRIGGER trg_agent_mission_revisions_no_delete
BEFORE DELETE ON agent_mission_revisions
BEGIN SELECT RAISE(ABORT,'mission plan revisions are append-only'); END;

CREATE TRIGGER trg_agent_task_scope_immutable
BEFORE UPDATE ON agent_tasks
WHEN NEW.task_id IS NOT OLD.task_id
 OR NEW.mission_id IS NOT OLD.mission_id
 OR NEW.parent_task_id IS NOT OLD.parent_task_id
 OR NEW.task_key IS NOT OLD.task_key
 OR NEW.assigned_agent_id IS NOT OLD.assigned_agent_id
 OR NEW.required_capability_id IS NOT OLD.required_capability_id
 OR NEW.tenant_id IS NOT OLD.tenant_id
 OR NEW.resource_type IS NOT OLD.resource_type
 OR NEW.resource_id IS NOT OLD.resource_id
 OR NEW.operation IS NOT OLD.operation
 OR NEW.policy_version IS NOT OLD.policy_version
 OR NEW.input_json IS NOT OLD.input_json
 OR NEW.input_sha256 IS NOT OLD.input_sha256
 OR NEW.output_schema_version IS NOT OLD.output_schema_version
 OR NEW.max_attempts IS NOT OLD.max_attempts
 OR NEW.not_before_epoch_seconds IS NOT OLD.not_before_epoch_seconds
 OR NEW.deadline_epoch_seconds IS NOT OLD.deadline_epoch_seconds
 OR NEW.idempotency_key IS NOT OLD.idempotency_key
 OR NEW.created_at_epoch_seconds IS NOT OLD.created_at_epoch_seconds
 OR NEW.attempt_number < OLD.attempt_number
BEGIN SELECT RAISE(ABORT,'task authority scope and input are immutable'); END;

CREATE TRIGGER trg_agent_task_no_delete
BEFORE DELETE ON agent_tasks
BEGIN SELECT RAISE(ABORT,'tasks are retained as execution evidence'); END;

CREATE TRIGGER trg_agent_dispatch_immutable
BEFORE UPDATE ON agent_task_dispatches
WHEN NEW.dispatch_id IS NOT OLD.dispatch_id
 OR NEW.task_id IS NOT OLD.task_id
 OR NEW.workload_id IS NOT OLD.workload_id
 OR NEW.grant_id IS NOT OLD.grant_id
 OR NEW.policy_decision_id IS NOT OLD.policy_decision_id
 OR NEW.dispatch_sequence IS NOT OLD.dispatch_sequence
 OR NEW.issued_at_epoch_seconds IS NOT OLD.issued_at_epoch_seconds
 OR NEW.expires_at_epoch_seconds IS NOT OLD.expires_at_epoch_seconds
 OR NEW.idempotency_key IS NOT OLD.idempotency_key
 OR NOT (OLD.status='issued' AND NEW.status IN ('claimed','expired','revoked'))
BEGIN SELECT RAISE(ABORT,'dispatch facts are immutable; only one-way status changes are allowed'); END;
CREATE TRIGGER trg_agent_dispatch_no_delete
BEFORE DELETE ON agent_task_dispatches
BEGIN SELECT RAISE(ABORT,'dispatches are retained as execution evidence'); END;

CREATE TRIGGER trg_agent_lease_facts_immutable
BEFORE UPDATE ON agent_task_leases
WHEN NEW.lease_id IS NOT OLD.lease_id
 OR NEW.task_id IS NOT OLD.task_id
 OR NEW.dispatch_id IS NOT OLD.dispatch_id
 OR NEW.workload_id IS NOT OLD.workload_id
 OR NEW.lease_generation IS NOT OLD.lease_generation
 OR NEW.lease_token_sha256 IS NOT OLD.lease_token_sha256
 OR NEW.acquired_at_epoch_seconds IS NOT OLD.acquired_at_epoch_seconds
 OR NEW.heartbeat_at_epoch_seconds < OLD.heartbeat_at_epoch_seconds
 OR NEW.expires_at_epoch_seconds < OLD.expires_at_epoch_seconds
 OR (OLD.released_at_epoch_seconds IS NOT NULL AND NEW.released_at_epoch_seconds IS NOT OLD.released_at_epoch_seconds)
 OR (OLD.released_at_epoch_seconds IS NULL AND NEW.released_at_epoch_seconds IS NOT NULL AND NEW.terminal_reason IS NULL)
BEGIN SELECT RAISE(ABORT,'lease identity is immutable and lease release is one-way'); END;
CREATE TRIGGER trg_agent_lease_no_delete
BEFORE DELETE ON agent_task_leases
BEGIN SELECT RAISE(ABORT,'lease history is retained as execution evidence'); END;

CREATE TRIGGER trg_agent_task_events_no_update
BEFORE UPDATE ON agent_task_events
BEGIN SELECT RAISE(ABORT,'task events are append-only'); END;
CREATE TRIGGER trg_agent_task_events_no_delete
BEFORE DELETE ON agent_task_events
BEGIN SELECT RAISE(ABORT,'task events are append-only'); END;
