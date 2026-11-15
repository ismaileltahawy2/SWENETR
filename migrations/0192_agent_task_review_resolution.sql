-- Immutable human resolution records for quarantined task outcomes.
CREATE TABLE agent_task_review_resolutions (
  review_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL UNIQUE REFERENCES agent_tasks(task_id),
  mission_id TEXT NOT NULL REFERENCES agent_missions(mission_id),
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  resolution TEXT NOT NULL CHECK(resolution IN ('failed','cancelled')),
  reason_code TEXT NOT NULL CHECK(length(trim(reason_code))>0),
  reconciliation_evidence_id TEXT NOT NULL CHECK(length(trim(reconciliation_evidence_id))>0),
  reconciliation_evidence_sha256 TEXT NOT NULL CHECK(
    length(reconciliation_evidence_sha256)=64
    AND reconciliation_evidence_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0)
);

CREATE INDEX idx_agent_task_review_resolutions_mission
  ON agent_task_review_resolutions(mission_id,created_at_epoch_seconds);

CREATE TRIGGER trg_agent_task_review_resolution_insert_guard
BEFORE INSERT ON agent_task_review_resolutions
WHEN NOT EXISTS (
  SELECT 1 FROM agent_tasks t
  JOIN agent_missions m ON m.mission_id=t.mission_id
  WHERE t.task_id=NEW.task_id
    AND t.mission_id=NEW.mission_id
    AND t.status='needs_human_review'
    AND NOT EXISTS (
      SELECT 1 FROM agent_task_leases l
      WHERE l.task_id=t.task_id AND l.released_at_epoch_seconds IS NULL
    )
)
BEGIN
  SELECT RAISE(ABORT,'human review resolution requires a quarantined task with no active lease');
END;

CREATE TRIGGER trg_agent_task_review_resolutions_no_update
BEFORE UPDATE ON agent_task_review_resolutions
BEGIN
  SELECT RAISE(ABORT,'human review resolutions are immutable');
END;

CREATE TRIGGER trg_agent_task_review_resolutions_no_delete
BEFORE DELETE ON agent_task_review_resolutions
BEGIN
  SELECT RAISE(ABORT,'human review resolutions are retained as execution evidence');
END;

CREATE TRIGGER trg_agent_task_review_resolution_status_guard
BEFORE UPDATE OF status ON agent_tasks
WHEN OLD.status='needs_human_review'
  AND NEW.status IN ('failed','cancelled')
  AND NOT EXISTS (
    SELECT 1 FROM agent_task_review_resolutions review
    WHERE review.task_id=NEW.task_id AND review.resolution=NEW.status
  )
BEGIN
  SELECT RAISE(ABORT,'quarantined task requires an immutable matching human review resolution');
END;

CREATE TRIGGER trg_agent_task_review_resume_disabled
BEFORE UPDATE OF status ON agent_tasks
WHEN OLD.status='needs_human_review' AND NEW.status='dispatched'
BEGIN
  SELECT RAISE(ABORT,'task resumption requires a separate approved re-dispatch workflow');
END;
