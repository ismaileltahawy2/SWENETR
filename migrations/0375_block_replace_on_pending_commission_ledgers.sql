-- Pending commission/referral/Tahawy projection tables and held components are
-- append-only. Prevent SQLite REPLACE from deleting an earlier projection when
-- any declared primary, idempotency, or natural composite key collides.
CREATE TRIGGER trg_commission_pending_destination_lines_reject_replacement
BEFORE INSERT ON commission_pending_destination_lines
WHEN EXISTS (
  SELECT 1 FROM commission_pending_destination_lines existing
  WHERE (id=NEW.id)
     OR (idempotency_key=NEW.idempotency_key)
     OR (vault_id=NEW.vault_id AND existing.idempotency_key=NEW.idempotency_key)
     OR (vault_id=NEW.vault_id AND existing.line_index=NEW.line_index)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_destination_lines is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_budget_surplus_entries_reject_replacement
BEFORE INSERT ON commission_pending_budget_surplus_entries
WHEN EXISTS (
  SELECT 1 FROM commission_pending_budget_surplus_entries existing
  WHERE (id=NEW.id)
     OR (destination_line_id=NEW.destination_line_id)
     OR (idempotency_key=NEW.idempotency_key)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_budget_surplus_entries is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_destination_plan_commits_reject_replacement
BEFORE INSERT ON commission_pending_destination_plan_commits
WHEN EXISTS (
  SELECT 1 FROM commission_pending_destination_plan_commits existing
  WHERE (id=NEW.id)
     OR (vault_id=NEW.vault_id)
     OR (order_id=NEW.order_id)
     OR (idempotency_key=NEW.idempotency_key)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_destination_plan_commits is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_referral_v4_plans_reject_replacement
BEFORE INSERT ON commission_pending_referral_v4_plans
WHEN EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_plans existing
  WHERE (id=NEW.id)
     OR (idempotency_key=NEW.idempotency_key)
     OR (vault_id=NEW.vault_id AND existing.unit_domain=NEW.unit_domain)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_referral_v4_plans is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_referral_v4_lines_reject_replacement
BEFORE INSERT ON commission_pending_referral_v4_lines
WHEN EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_lines existing
  WHERE (id=NEW.id)
     OR (idempotency_key=NEW.idempotency_key)
     OR (plan_id=NEW.plan_id AND existing.line_index=NEW.line_index)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_referral_v4_lines is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_referral_v4_budget_surplus_entries_reject_replacement
BEFORE INSERT ON commission_pending_referral_v4_budget_surplus_entries
WHEN EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_budget_surplus_entries existing
  WHERE (id=NEW.id)
     OR (line_id=NEW.line_id)
     OR (idempotency_key=NEW.idempotency_key)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_referral_v4_budget_surplus_entries is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_referral_v4_plan_commits_reject_replacement
BEFORE INSERT ON commission_pending_referral_v4_plan_commits
WHEN EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_plan_commits existing
  WHERE (id=NEW.id)
     OR (plan_id=NEW.plan_id)
     OR (vault_id=NEW.vault_id)
     OR (order_id=NEW.order_id)
     OR (idempotency_key=NEW.idempotency_key)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_referral_v4_plan_commits is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_tahawy_lines_reject_replacement
BEFORE INSERT ON commission_pending_tahawy_lines
WHEN EXISTS (
  SELECT 1 FROM commission_pending_tahawy_lines existing
  WHERE (id=NEW.id)
     OR (idempotency_key=NEW.idempotency_key)
     OR (vault_id=NEW.vault_id AND existing.line_index=NEW.line_index)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_tahawy_lines is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_tahawy_plan_commits_reject_replacement
BEFORE INSERT ON commission_pending_tahawy_plan_commits
WHEN EXISTS (
  SELECT 1 FROM commission_pending_tahawy_plan_commits existing
  WHERE (id=NEW.id)
     OR (vault_id=NEW.vault_id)
     OR (idempotency_key=NEW.idempotency_key)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_tahawy_plan_commits is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_referral_v4_tahawy_plans_reject_replacement
BEFORE INSERT ON commission_pending_referral_v4_tahawy_plans
WHEN EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_tahawy_plans existing
  WHERE (id=NEW.id)
     OR (idempotency_key=NEW.idempotency_key)
     OR (vault_id=NEW.vault_id AND existing.unit_domain=NEW.unit_domain)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_referral_v4_tahawy_plans is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_referral_v4_tahawy_lines_reject_replacement
BEFORE INSERT ON commission_pending_referral_v4_tahawy_lines
WHEN EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_tahawy_lines existing
  WHERE (id=NEW.id)
     OR (idempotency_key=NEW.idempotency_key)
     OR (plan_id=NEW.plan_id AND existing.line_index=NEW.line_index)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_referral_v4_tahawy_lines is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_referral_v4_tahawy_budget_surplus_entries_reject_replacement
BEFORE INSERT ON commission_pending_referral_v4_tahawy_budget_surplus_entries
WHEN EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_tahawy_budget_surplus_entries existing
  WHERE (id=NEW.id)
     OR (line_id=NEW.line_id)
     OR (idempotency_key=NEW.idempotency_key)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_referral_v4_tahawy_budget_surplus_entries is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_pending_referral_v4_tahawy_plan_commits_reject_replacement
BEFORE INSERT ON commission_pending_referral_v4_tahawy_plan_commits
WHEN EXISTS (
  SELECT 1 FROM commission_pending_referral_v4_tahawy_plan_commits existing
  WHERE (id=NEW.id)
     OR (plan_id=NEW.plan_id)
     OR (vault_id=NEW.vault_id)
     OR (order_id=NEW.order_id)
     OR (idempotency_key=NEW.idempotency_key)
)
BEGIN
  SELECT RAISE(ABORT,'commission_pending_referral_v4_tahawy_plan_commits is append-only and cannot be replaced');
END;

CREATE TRIGGER trg_commission_referral_held_components_reject_replacement
BEFORE INSERT ON commission_referral_held_components
WHEN EXISTS (
  SELECT 1 FROM commission_referral_held_components existing
  WHERE (id=NEW.id)
     OR (idempotency_key=NEW.idempotency_key)
     OR (settlement_id=NEW.settlement_id AND existing.component_key=NEW.component_key)
)
BEGIN
  SELECT RAISE(ABORT,'commission_referral_held_components is append-only and cannot be replaced');
END;

