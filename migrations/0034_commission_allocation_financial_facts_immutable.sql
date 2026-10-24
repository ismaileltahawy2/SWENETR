-- A commission allocation is the authoritative financial snapshot for a sale.
-- Its amounts and pool limits must never be rewritten after insertion, and the
-- ledger row itself must not be deleted to erase the accounting basis.
CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_identity_and_financial_facts_immutable_v2
BEFORE UPDATE OF id, order_id, idempotency_key, currency, gross_minor, commission_minor, project_share_minor, referral_share_minor, association_pool_minor, referral_user_id, rule_version ON commission_allocations
WHEN NEW.id IS NOT OLD.id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.currency IS NOT OLD.currency
  OR NEW.gross_minor IS NOT OLD.gross_minor
  OR NEW.commission_minor IS NOT OLD.commission_minor
  OR NEW.project_share_minor IS NOT OLD.project_share_minor
  OR NEW.referral_share_minor IS NOT OLD.referral_share_minor
  OR NEW.association_pool_minor IS NOT OLD.association_pool_minor
  OR NEW.referral_user_id IS NOT OLD.referral_user_id
  OR NEW.rule_version IS NOT OLD.rule_version
BEGIN
  SELECT RAISE(ABORT, 'commission allocation financial facts are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_delete
BEFORE DELETE ON commission_allocations
BEGIN
  SELECT RAISE(ABORT, 'commission allocation ledger entries cannot be deleted');
END;
