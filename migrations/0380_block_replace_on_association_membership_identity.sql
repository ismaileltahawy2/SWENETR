-- Membership status may change only through its authorized UPDATE workflow.
-- REPLACE must not erase a suspended/withdrawn membership and recreate it active.
CREATE TRIGGER trg_merchant_association_membership_reject_replacement
BEFORE INSERT ON merchant_association_memberships
WHEN EXISTS (
  SELECT 1 FROM merchant_association_memberships existing
  WHERE existing.merchant_id=NEW.merchant_id
)
BEGIN
  SELECT RAISE(ABORT,'merchant Association membership identity cannot be replaced');
END;

CREATE TRIGGER trg_merchant_association_membership_reject_delete
BEFORE DELETE ON merchant_association_memberships
BEGIN
  SELECT RAISE(ABORT,'merchant Association membership history is permanent; update membership status instead');
END;
