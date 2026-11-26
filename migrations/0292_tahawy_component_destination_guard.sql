-- Enforce the component-to-destination contract at the database boundary,
-- not only in the TypeScript pending-ledger writer.
CREATE TRIGGER trg_commission_pending_tahawy_line_semantic_guard
BEFORE INSERT ON commission_pending_tahawy_lines
WHEN NOT (
  (NEW.component='project'
    AND NEW.destination='project' AND NEW.recipient_id='swenetr_project'
    AND NEW.disposition='retained' AND NEW.reason='project_share'
    AND NEW.depth_from_root IS NULL)
  OR
  (NEW.component='association' AND (
    (NEW.destination='association' AND NEW.depth_from_root IS NULL AND (
      (NEW.disposition='reward' AND NEW.reason='eligible_beneficiary'
        AND NEW.recipient_id IS NOT NULL AND NEW.recipient_id<>'')
      OR
      (NEW.disposition='held' AND NEW.reason='evidence_unverified'
        AND NEW.recipient_id IS NULL)
    ))
    OR
    (NEW.destination='budget_surplus' AND NEW.disposition='budget_surplus'
      AND NEW.reason IN ('verified_absent','fractional_remainder')
      AND NEW.recipient_id IS NULL AND NEW.depth_from_root IS NULL)
  ))
  OR
  (NEW.component='vertical' AND (
    (NEW.destination IN ('vertical_merchant','vertical_customer') AND (
      (NEW.disposition='reward' AND NEW.reason='eligible_beneficiary'
        AND NEW.recipient_id IS NOT NULL AND NEW.recipient_id<>''
        AND typeof(NEW.depth_from_root)='integer' AND NEW.depth_from_root>=0)
      OR
      (NEW.disposition='held' AND NEW.reason='evidence_unverified'
        AND NEW.recipient_id IS NULL AND NEW.depth_from_root IS NULL)
    ))
    OR
    (NEW.destination='budget_surplus' AND NEW.disposition='budget_surplus'
      AND NEW.reason IN ('verified_absent','fractional_remainder')
      AND NEW.recipient_id IS NULL AND NEW.depth_from_root IS NULL)
  ))
  OR
  (NEW.component='horizontal' AND (
    (NEW.destination='horizontal_merchant' AND NEW.depth_from_root IS NULL AND (
      (NEW.disposition='reward' AND NEW.reason='eligible_beneficiary'
        AND NEW.recipient_id IS NOT NULL AND NEW.recipient_id<>'')
      OR
      (NEW.disposition='held' AND NEW.reason='evidence_unverified'
        AND NEW.recipient_id IS NULL)
    ))
    OR
    (NEW.destination='budget_surplus' AND NEW.disposition='budget_surplus'
      AND NEW.reason IN ('verified_absent','fractional_remainder')
      AND NEW.recipient_id IS NULL AND NEW.depth_from_root IS NULL)
  ))
)
BEGIN
 SELECT RAISE(ABORT,'TAHAWY component, destination, recipient and disposition must be consistent');
END;
