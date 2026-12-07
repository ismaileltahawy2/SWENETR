-- Forward-only repair: 0333 referenced a non-existent source-revision table.
-- 0216 owns the canonical table name; retain the exact revision binding and fail closed.
DROP TRIGGER IF EXISTS trg_agent_cancellation_finalization_source_revision_guard;

CREATE TRIGGER trg_agent_cancellation_finalization_source_revision_guard
BEFORE INSERT ON agent_mission_cancellation_finalizations
WHEN NOT EXISTS (
  SELECT 1 FROM agent_mission_cancellation_request_source_revisions rev
  WHERE rev.mission_id=NEW.mission_id AND rev.tenant_id=NEW.tenant_id
    AND rev.source_revision=NEW.source_revision
)
BEGIN
  SELECT RAISE(ABORT,'mission cancellation finalization source revision is stale');
END;
