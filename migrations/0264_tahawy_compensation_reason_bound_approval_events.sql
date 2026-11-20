-- Require a durable human reason and matching evidence digest for every new TAHAWY compensation approval.
-- Historical event rows remain untouched; new approval/completion events are held to the stricter contract.
DROP TRIGGER IF EXISTS trg_tahawy_compensation_case_event_order;

CREATE TRIGGER trg_tahawy_compensation_case_event_order
BEFORE INSERT ON tahawy_aggregation_compensation_case_events
WHEN NEW.sequence<>COALESCE((
    SELECT MAX(sequence)+1 FROM tahawy_aggregation_compensation_case_events WHERE case_id=NEW.case_id
  ),1)
  OR (
    NEW.event_type='opened'
    AND (NEW.sequence<>1 OR NEW.actor_user_id IS NOT (
      SELECT requester_user_id FROM tahawy_aggregation_compensation_cases WHERE id=NEW.case_id
    ))
  )
  OR (
    NEW.event_type='approved'
    AND (
      NEW.sequence<>2
      OR NOT EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_case_events e
        WHERE e.case_id=NEW.case_id AND e.sequence=1 AND e.event_type='opened'
      )
      OR NOT EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_approvals a
        WHERE a.case_id=NEW.case_id
          AND a.approver_user_id=NEW.actor_user_id
          AND json_extract(NEW.details_json,'$.evidenceSnapshotSha256')=a.evidence_snapshot_sha256
      )
      OR json_type(NEW.details_json,'$.approvalReason') IS NOT 'text'
      OR length(trim(json_extract(NEW.details_json,'$.approvalReason'))) NOT BETWEEN 10 AND 500
    )
  )
  OR (
    NEW.event_type='completed'
    AND (
      NEW.sequence<>3
      OR NOT EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_case_events e
        WHERE e.case_id=NEW.case_id AND e.sequence=2 AND e.event_type='approved'
          AND e.actor_user_id=NEW.actor_user_id
      )
      OR NOT EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_return_entries r
        WHERE r.case_id=NEW.case_id
      )
      OR json_extract(NEW.details_json,'$.approvalReason') IS NOT (
        SELECT json_extract(e.details_json,'$.approvalReason')
        FROM tahawy_aggregation_compensation_case_events e
        WHERE e.case_id=NEW.case_id AND e.sequence=2 AND e.event_type='approved'
      )
      OR json_extract(NEW.details_json,'$.evidenceSnapshotSha256') IS NOT (
        SELECT a.evidence_snapshot_sha256
        FROM tahawy_aggregation_compensation_approvals a WHERE a.case_id=NEW.case_id
      )
      OR json_extract(NEW.details_json,'$.reversalEntryId') IS NOT (
        SELECT b.id
        FROM tahawy_aggregation_book_entries b
        JOIN tahawy_aggregation_compensation_cases c ON c.id=NEW.case_id
        WHERE b.entry_kind='reversal' AND b.compensates_entry_id=c.claim_entry_id
      )
      OR json_type(NEW.details_json,'$.returnEntryIds') IS NOT 'array'
      OR json_array_length(NEW.details_json,'$.returnEntryIds')<>(
        SELECT COUNT(*) FROM tahawy_aggregation_compensation_return_entries r
        WHERE r.case_id=NEW.case_id
      )
      OR EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_return_entries r
        WHERE r.case_id=NEW.case_id
          AND NOT EXISTS (
            SELECT 1 FROM json_each(NEW.details_json,'$.returnEntryIds') j
            WHERE j.value=r.id
          )
      )
    )
  )
  OR (
    NEW.event_type='rejected'
    AND (
      NEW.sequence<>2
      OR NOT EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_case_events e
        WHERE e.case_id=NEW.case_id AND e.sequence=1 AND e.event_type='opened'
      )
      OR EXISTS (
        SELECT 1 FROM tahawy_aggregation_compensation_approvals a WHERE a.case_id=NEW.case_id
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY compensation events require ordered, independently approved, reason-bound evidence');
END;
