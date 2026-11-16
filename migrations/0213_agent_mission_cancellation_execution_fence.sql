-- An approved cancellation decision atomically fences admission of new mission work.
-- Existing running workers may still heartbeat, finish and release their own leases.
CREATE TABLE agent_mission_cancellation_execution_fences (
  fence_id TEXT PRIMARY KEY,
  decision_id TEXT NOT NULL UNIQUE REFERENCES agent_mission_cancellation_decisions(decision_id),
  request_id TEXT NOT NULL,
  mission_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  request_sha256 TEXT NOT NULL CHECK(length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^0-9a-f]*'),
  plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
  task_snapshot_sha256 TEXT NOT NULL CHECK(length(task_snapshot_sha256)=64 AND task_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  UNIQUE(mission_id),
  FOREIGN KEY(request_id,mission_id,tenant_id)
    REFERENCES agent_mission_cancellation_requests(request_id,mission_id,tenant_id)
);

CREATE INDEX idx_agent_mission_cancellation_fences_scope
  ON agent_mission_cancellation_execution_fences(mission_id,tenant_id);

CREATE TRIGGER trg_agent_cancellation_fence_no_update
BEFORE UPDATE ON agent_mission_cancellation_execution_fences
BEGIN SELECT RAISE(ABORT,'mission cancellation execution fences are immutable'); END;

CREATE TRIGGER trg_agent_cancellation_fence_no_delete
BEFORE DELETE ON agent_mission_cancellation_execution_fences
BEGIN SELECT RAISE(ABORT,'mission cancellation execution fences are retained'); END;

-- The fence is created in the same statement/transaction as the approved decision.
-- If a fence cannot be persisted, the approval itself must fail.
CREATE TRIGGER trg_agent_cancellation_approved_decision_creates_fence
AFTER INSERT ON agent_mission_cancellation_decisions
WHEN NEW.decision='approved'
BEGIN
  INSERT INTO agent_mission_cancellation_execution_fences
    (fence_id,decision_id,request_id,mission_id,tenant_id,request_sha256,
     plan_sha256,task_snapshot_sha256,created_at_epoch_seconds)
  SELECT 'mission-cancel-fence:'||lower(hex(randomblob(16))),NEW.decision_id,
    r.request_id,r.mission_id,r.tenant_id,r.request_sha256,r.plan_sha256,
    r.task_snapshot_sha256,NEW.created_at_epoch_seconds
  FROM agent_mission_cancellation_requests r
  JOIN agent_missions m ON m.mission_id=r.mission_id
  WHERE r.request_id=NEW.request_id
    AND r.mission_id=NEW.mission_id
    AND r.tenant_id=NEW.tenant_id
    AND r.request_sha256=NEW.request_sha256
    AND r.plan_sha256=NEW.plan_sha256
    AND r.task_snapshot_sha256=NEW.task_snapshot_sha256
    AND m.tenant_id=r.tenant_id
    AND m.plan_sha256=r.plan_sha256;
  SELECT CASE WHEN changes()<>1
    THEN RAISE(ABORT,'approved cancellation decision requires one exact mission execution fence')
  END;
END;

-- A fenced mission cannot admit new tasks, dispatches, claims or task starts.
CREATE TRIGGER trg_agent_cancellation_fence_rejects_new_task
BEFORE INSERT ON agent_tasks
WHEN EXISTS (
  SELECT 1 FROM agent_mission_cancellation_execution_fences f
  WHERE f.mission_id=NEW.mission_id AND f.tenant_id=NEW.tenant_id
)
BEGIN SELECT RAISE(ABORT,'mission is fenced for cancellation; new tasks are not admitted'); END;

CREATE TRIGGER trg_agent_cancellation_fence_rejects_new_dispatch
BEFORE INSERT ON agent_task_dispatches
WHEN EXISTS (
  SELECT 1 FROM agent_tasks t
  JOIN agent_mission_cancellation_execution_fences f
    ON f.mission_id=t.mission_id AND f.tenant_id=t.tenant_id
  WHERE t.task_id=NEW.task_id
)
BEGIN SELECT RAISE(ABORT,'mission is fenced for cancellation; new dispatches are not admitted'); END;

CREATE TRIGGER trg_agent_cancellation_fence_rejects_dispatch_claim
BEFORE UPDATE OF status ON agent_task_dispatches
WHEN NEW.status='claimed' AND OLD.status IS NOT 'claimed'
 AND EXISTS (
  SELECT 1 FROM agent_tasks t
  JOIN agent_mission_cancellation_execution_fences f
    ON f.mission_id=t.mission_id AND f.tenant_id=t.tenant_id
  WHERE t.task_id=NEW.task_id
)
BEGIN SELECT RAISE(ABORT,'mission is fenced for cancellation; dispatch claims are not admitted'); END;

CREATE TRIGGER trg_agent_cancellation_fence_rejects_new_lease
BEFORE INSERT ON agent_task_leases
WHEN EXISTS (
  SELECT 1 FROM agent_tasks t
  JOIN agent_mission_cancellation_execution_fences f
    ON f.mission_id=t.mission_id AND f.tenant_id=t.tenant_id
  WHERE t.task_id=NEW.task_id
)
BEGIN SELECT RAISE(ABORT,'mission is fenced for cancellation; new task leases are not admitted'); END;

CREATE TRIGGER trg_agent_cancellation_fence_rejects_new_claim_or_start
BEFORE UPDATE OF status ON agent_tasks
WHEN NEW.status IN ('claimed','running') AND OLD.status IS NOT NEW.status
 AND EXISTS (
  SELECT 1 FROM agent_mission_cancellation_execution_fences f
  WHERE f.mission_id=NEW.mission_id AND f.tenant_id=NEW.tenant_id
)
BEGIN SELECT RAISE(ABORT,'mission is fenced for cancellation; new claims and starts are not admitted'); END;
