-- Association rewards are ledger entries: once recorded, their amount and
-- eligibility evidence must not be rewritten or erased. Status transitions stay
-- available to the controlled payout workflow.
CREATE TRIGGER IF NOT EXISTS trg_association_pool_rewards_financial_facts_immutable
BEFORE UPDATE OF allocation_id, order_id, merchant_id, matched_product_id, amount_minor, currency, eligibility_snapshot ON association_pool_rewards
WHEN NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.matched_product_id IS NOT OLD.matched_product_id
  OR NEW.amount_minor IS NOT OLD.amount_minor
  OR NEW.currency IS NOT OLD.currency
  OR NEW.eligibility_snapshot IS NOT OLD.eligibility_snapshot
BEGIN
  SELECT RAISE(ABORT, 'association reward financial facts are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_pool_rewards_no_delete
BEFORE DELETE ON association_pool_rewards
BEGIN
  SELECT RAISE(ABORT, 'association reward ledger entries cannot be deleted');
END;
