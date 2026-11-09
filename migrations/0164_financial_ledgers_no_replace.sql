-- Prevent SQLite INSERT OR REPLACE from rewriting append-only financial
-- source, entitlement, reserve, surplus, aggregation, and audit facts when
-- recursive_triggers is disabled. These guards complement (not replace) the
-- existing UPDATE/DELETE immutability and conservation triggers.

CREATE TRIGGER IF NOT EXISTS trg_commission_allocations_no_replace
BEFORE INSERT ON commission_allocations
WHEN EXISTS (
  SELECT 1 FROM commission_allocations existing
  WHERE existing.id=NEW.id
     OR existing.order_id=NEW.order_id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT, 'commission allocation identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_association_pool_rewards_no_replace
BEFORE INSERT ON association_pool_rewards
WHEN EXISTS (
  SELECT 1 FROM association_pool_rewards existing
  WHERE existing.id=NEW.id
     OR (existing.order_id=NEW.order_id AND existing.merchant_id=NEW.merchant_id)
)
BEGIN SELECT RAISE(ABORT, 'Association reward identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_reserves_no_replace
BEFORE INSERT ON commission_reserves
WHEN EXISTS (
  SELECT 1 FROM commission_reserves existing
  WHERE existing.id=NEW.id
     OR (
       existing.allocation_id=NEW.allocation_id
       AND existing.bucket_key=NEW.bucket_key
       AND existing.reason=NEW.reason
     )
)
BEGIN SELECT RAISE(ABORT, 'commission reserve identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_entries_no_replace
BEFORE INSERT ON budget_surplus_entries
WHEN EXISTS (
  SELECT 1 FROM budget_surplus_entries existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (existing.allocation_id=NEW.allocation_id AND existing.bucket_key=NEW.bucket_key)
)
BEGIN SELECT RAISE(ABORT, 'Budget Surplus identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_no_replace
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1 FROM association_reward_tahawy existing
  WHERE existing.id=NEW.id
     OR (existing.allocation_id=NEW.allocation_id AND existing.merchant_id=NEW.merchant_id)
)
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association reward identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_tahawy_aggregation_book_no_replace
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN EXISTS (
  SELECT 1 FROM tahawy_aggregation_book_entries existing
  WHERE existing.id=NEW.id
     OR existing.idempotency_key=NEW.idempotency_key
     OR (
       NEW.entry_kind='claim'
       AND existing.entry_kind='claim'
       AND existing.source_entitlement_type=NEW.source_entitlement_type
       AND existing.source_entitlement_id=NEW.source_entitlement_id
     )
     OR (
       NEW.entry_kind='reversal'
       AND existing.entry_kind='reversal'
       AND existing.compensates_entry_id=NEW.compensates_entry_id
     )
)
BEGIN SELECT RAISE(ABORT, 'TAHAWY aggregation entry identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_commission_referral_settlement_audit_no_replace
BEFORE INSERT ON commission_referral_settlement_audit_events
WHEN EXISTS (
  SELECT 1 FROM commission_referral_settlement_audit_events existing
  WHERE existing.id=NEW.id
     OR existing.settlement_id=NEW.settlement_id
     OR existing.idempotency_key=NEW.idempotency_key
)
BEGIN SELECT RAISE(ABORT, 'referral settlement audit identities cannot be replaced'); END;


CREATE TRIGGER IF NOT EXISTS trg_referral_tree_rewards_no_replace
BEFORE INSERT ON referral_tree_rewards
WHEN EXISTS (
  SELECT 1 FROM referral_tree_rewards existing
  WHERE existing.id=NEW.id
     OR (existing.allocation_id=NEW.allocation_id
         AND existing.beneficiary_user_id=NEW.beneficiary_user_id)
)
BEGIN SELECT RAISE(ABORT, 'Referral Tree reward identities cannot be replaced'); END;

CREATE TRIGGER IF NOT EXISTS trg_transaction_referral_rewards_no_replace
BEFORE INSERT ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM transaction_referral_rewards existing
  WHERE existing.id=NEW.id
     OR (existing.allocation_id=NEW.allocation_id
         AND existing.beneficiary_merchant_id=NEW.beneficiary_merchant_id)
)
BEGIN SELECT RAISE(ABORT, 'Transaction Referral reward identities cannot be replaced'); END;
