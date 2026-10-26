-- Dedicated, separate accounting line for clearly unearned commission components.
CREATE TABLE IF NOT EXISTS budget_surplus_entries (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  bucket_key TEXT NOT NULL CHECK (bucket_key IN ('referral','association','other')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('no_referral_attribution','no_eligible_merchants','fractional_minor_unit_remainder','unclaimed_commission_share')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id, bucket_key)
);
CREATE INDEX IF NOT EXISTS idx_budget_surplus_entries_allocation ON budget_surplus_entries(allocation_id, bucket_key, created_at);

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_currency_matches_allocation
BEFORE INSERT ON budget_surplus_entries
WHEN NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency)
BEGIN SELECT RAISE(ABORT, 'Budget Surplus entry currency must match its commission allocation'); END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_reason_bucket_consistency
BEFORE INSERT ON budget_surplus_entries
WHEN NOT ((NEW.bucket_key='referral' AND NEW.reason='no_referral_attribution')
 OR (NEW.bucket_key='association' AND NEW.reason IN ('no_eligible_merchants','fractional_minor_unit_remainder'))
 OR (NEW.bucket_key='other' AND NEW.reason='unclaimed_commission_share'))
BEGIN SELECT RAISE(ABORT, 'Budget Surplus reason does not match its source bucket'); END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_referral_cap
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='referral'
 AND COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
 + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0)
 + NEW.amount_minor > COALESCE((SELECT referral_share_minor FROM commission_allocations WHERE id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'Budget Surplus referral amount exceeds unallocated referral share'); END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_association_cap
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='association'
 AND COALESCE((SELECT SUM(amount_minor) FROM association_pool_rewards WHERE allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
 + COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=NEW.allocation_id AND bucket_key='association'),0)
 + NEW.amount_minor > COALESCE((SELECT association_pool_minor FROM commission_allocations WHERE id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'Budget Surplus Association amount exceeds remaining Association pool'); END;

CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_facts_immutable
BEFORE UPDATE ON budget_surplus_entries
BEGIN SELECT RAISE(ABORT, 'Budget Surplus entries are immutable'); END;
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_no_delete
BEFORE DELETE ON budget_surplus_entries
BEGIN SELECT RAISE(ABORT, 'Budget Surplus entries cannot be deleted; use reviewed compensating entries'); END;

DROP TRIGGER IF EXISTS trg_association_reward_pool_cap;
CREATE TRIGGER trg_association_reward_pool_cap BEFORE INSERT ON association_pool_rewards
WHEN COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'),0)
 + NEW.amount_minor > COALESCE((SELECT a.association_pool_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'association reward exceeds remaining association pool'); END;

DROP TRIGGER IF EXISTS trg_association_reserve_pool_cap;
CREATE TRIGGER trg_association_reserve_pool_cap BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key='association'
 AND COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association'),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'),0)
 + NEW.amount_minor > COALESCE((SELECT a.association_pool_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'association reserve exceeds remaining association pool'); END;

DROP TRIGGER IF EXISTS trg_association_reserve_pool_cap_update;
CREATE TRIGGER trg_association_reserve_pool_cap_update BEFORE UPDATE OF allocation_id,bucket_key,amount_minor ON commission_reserves
WHEN NEW.bucket_key='association'
 AND COALESCE((SELECT SUM(r.amount_minor) FROM association_pool_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(cr.amount_minor) FROM commission_reserves cr WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='association' AND cr.id<>OLD.id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='association'),0)
 + NEW.amount_minor > COALESCE((SELECT a.association_pool_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'association reserve exceeds remaining association pool'); END;

DROP TRIGGER IF EXISTS trg_commission_reserve_bucket_cap_insert;
CREATE TRIGGER trg_commission_reserve_bucket_cap_insert BEFORE INSERT ON commission_reserves
WHEN COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id=NEW.allocation_id AND bucket_key=NEW.bucket_key),0)
 + CASE WHEN NEW.bucket_key='referral' THEN COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0) ELSE 0 END
 + NEW.amount_minor > (SELECT CASE NEW.bucket_key WHEN 'referral' THEN referral_share_minor WHEN 'association' THEN association_pool_minor WHEN 'rounding' THEN project_share_minor END FROM commission_allocations WHERE id=NEW.allocation_id)
BEGIN SELECT RAISE(ABORT, 'commission reserves exceed the allocation bucket share'); END;

DROP TRIGGER IF EXISTS trg_commission_reserve_bucket_cap_update;
CREATE TRIGGER trg_commission_reserve_bucket_cap_update BEFORE UPDATE OF allocation_id,bucket_key,amount_minor ON commission_reserves
WHEN COALESCE((SELECT SUM(amount_minor) FROM commission_reserves WHERE allocation_id=NEW.allocation_id AND bucket_key=NEW.bucket_key AND id<>OLD.id),0)
 + CASE WHEN NEW.bucket_key='referral' THEN COALESCE((SELECT SUM(amount_minor) FROM budget_surplus_entries WHERE allocation_id=NEW.allocation_id AND bucket_key='referral'),0) ELSE 0 END
 + NEW.amount_minor > (SELECT CASE NEW.bucket_key WHEN 'referral' THEN referral_share_minor WHEN 'association' THEN association_pool_minor WHEN 'rounding' THEN project_share_minor END FROM commission_allocations WHERE id=NEW.allocation_id)
BEGIN SELECT RAISE(ABORT, 'commission reserves exceed the allocation bucket share'); END;
