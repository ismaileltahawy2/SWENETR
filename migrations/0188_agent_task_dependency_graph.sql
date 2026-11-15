-- Explicit dependency edges for mission DAGs.
-- parent_task_id remains lineage/provenance; it is not a substitute for
-- arbitrary execution dependencies.

CREATE TABLE agent_task_dependencies (
  mission_id TEXT NOT NULL REFERENCES agent_missions(mission_id),
  task_id TEXT NOT NULL REFERENCES agent_tasks(task_id),
  depends_on_task_id TEXT NOT NULL REFERENCES agent_tasks(task_id),
  dependency_order INTEGER NOT NULL CHECK(dependency_order>=0),
  created_at_epoch_seconds INTEGER NOT NULL CHECK(created_at_epoch_seconds>=0),
  PRIMARY KEY(task_id,depends_on_task_id),
  UNIQUE(task_id,dependency_order),
  CHECK(task_id<>depends_on_task_id)
);

CREATE INDEX idx_agent_task_dependencies_mission
  ON agent_task_dependencies(mission_id,task_id);
CREATE INDEX idx_agent_task_dependencies_prerequisite
  ON agent_task_dependencies(mission_id,depends_on_task_id);

CREATE TRIGGER trg_agent_task_dependency_scope_guard
BEFORE INSERT ON agent_task_dependencies
WHEN NOT EXISTS (
  SELECT 1
  FROM agent_tasks task
  JOIN agent_tasks prerequisite
    ON prerequisite.task_id=NEW.depends_on_task_id
  WHERE task.task_id=NEW.task_id
    AND task.mission_id=NEW.mission_id
    AND prerequisite.mission_id=NEW.mission_id
)
OR EXISTS (
  WITH RECURSIVE reachable(task_id) AS (
    SELECT depends_on_task_id
    FROM agent_task_dependencies
    WHERE task_id=NEW.depends_on_task_id AND mission_id=NEW.mission_id
    UNION
    SELECT edge.depends_on_task_id
    FROM agent_task_dependencies edge
    JOIN reachable prior ON edge.task_id=prior.task_id
    WHERE edge.mission_id=NEW.mission_id
  )
  SELECT 1 FROM reachable WHERE task_id=NEW.task_id
)
BEGIN
  SELECT RAISE(ABORT,'task dependencies must connect distinct tasks in the same mission');
END;

CREATE TRIGGER trg_agent_task_dependency_no_update
BEFORE UPDATE ON agent_task_dependencies
BEGIN
  SELECT RAISE(ABORT,'mission task dependencies are immutable; create a new mission revision');
END;

CREATE TRIGGER trg_agent_task_dependency_no_delete
BEFORE DELETE ON agent_task_dependencies
BEGIN
  SELECT RAISE(ABORT,'mission task dependencies are retained as execution evidence');
END;
