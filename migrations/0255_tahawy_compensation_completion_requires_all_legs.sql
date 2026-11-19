-- A compensation case is complete only when its exact reversal and every
-- positive instrument return leg are present. The application batches these writes;
-- this trigger makes the completion invariant database-enforced as well.
CREATE TRIGGER trg_tahawy_compensation_completed_requires_all_return_legs
BEFORE INSERT ON tahawy_aggregation_compensation_case_events
WHEN NEW.event_type='completed'
 AND NOT EXISTS (
   SELECT 1
   FROM tahawy_aggregation_compensation_cases c
   JOIN tahawy_aggregation_compensation_approvals a
     ON a.case_id=c.id
   JOIN tahawy_aggregation_book_entries claim
     ON claim.id=c.claim_entry_id AND claim.entry_kind='claim'
   JOIN tahawy_aggregation_book_entries reversal
     ON reversal.entry_kind='reversal'
    AND reversal.compensates_entry_id=claim.id
   WHERE c.id=NEW.case_id
     AND a.approver_user_id<>c.requester_user_id
     AND NEW.actor_user_id=a.approver_user_id
     AND EXISTS (
       SELECT 1 FROM tahawy_aggregation_compensation_case_events approved
       WHERE approved.case_id=c.id AND approved.event_type='approved'
         AND approved.actor_user_id=a.approver_user_id
     )
     AND EXISTS (
       SELECT 1 FROM tahawy_aggregation_compensation_return_entries tahawy
       WHERE tahawy.case_id=c.id
         AND tahawy.approval_id=a.id
         AND tahawy.claim_entry_id=claim.id
         AND tahawy.reversal_entry_id=reversal.id
         AND tahawy.instrument_kind='tahawy_source_pool'
         AND tahawy.amount_tahawy=c.amount_tahawy
         AND tahawy.source_entitlement_type=c.source_entitlement_type
         AND tahawy.source_entitlement_id=c.source_entitlement_id
         AND tahawy.beneficiary_user_id=c.beneficiary_user_id
         AND tahawy.hold_line_id=c.hold_line_id
         AND tahawy.source_mechanism=c.source_mechanism_tahawy
     )
     AND (
       (c.amount_minor>0 AND EXISTS (
         SELECT 1 FROM tahawy_aggregation_compensation_return_entries cash
         WHERE cash.case_id=c.id
           AND cash.approval_id=a.id
           AND cash.claim_entry_id=claim.id
           AND cash.reversal_entry_id=reversal.id
           AND cash.instrument_kind='cash_entitlement'
           AND cash.amount_minor=c.amount_minor
           AND cash.source_entitlement_type=c.source_entitlement_type
           AND cash.source_entitlement_id=c.source_entitlement_id
           AND cash.beneficiary_user_id=c.beneficiary_user_id
           AND cash.source_mechanism=c.source_mechanism_minor
       ))
       OR
       (c.amount_minor=0 AND NOT EXISTS (
         SELECT 1 FROM tahawy_aggregation_compensation_return_entries cash
         WHERE cash.case_id=c.id AND cash.instrument_kind='cash_entitlement'
       ))
     )
     AND (
       SELECT COUNT(*) FROM tahawy_aggregation_compensation_return_entries e
       WHERE e.case_id=c.id
     ) = CASE WHEN c.amount_minor>0 THEN 2 ELSE 1 END
 )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY compensation case cannot complete until its exact reversal and every positive return leg are persisted');
END;
