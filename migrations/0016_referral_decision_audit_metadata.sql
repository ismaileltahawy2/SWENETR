CREATE TRIGGER IF NOT EXISTS trg_referral_entitlement_audit_metadata_nonempty
BEFORE INSERT ON referral_entitlement_decisions
WHEN length(trim(NEW.reason_code)) = 0
  OR length(trim(NEW.rule_version)) = 0
  OR length(trim(NEW.idempotency_key)) = 0
BEGIN
  SELECT RAISE(ABORT, 'referral decisions require nonempty reason, rule version, and idempotency key');
END;
