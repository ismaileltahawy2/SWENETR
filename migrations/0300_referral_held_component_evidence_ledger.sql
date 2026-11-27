-- Append-only evidence rows for referral-tree amounts that remain held
-- because authoritative ancestry evidence is incomplete or unverified.
-- These rows are evidence records, not a second reserve or payout ledger.
CREATE TABLE commission_referral_held_components (
  id TEXT PRIMARY KEY,
  settlement_id TEXT NOT NULL REFERENCES commission_referral_settlements(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  reserve_id TEXT NOT NULL REFERENCES commission_reserves(id),
  component_key TEXT NOT NULL CHECK(component_key='referral_tree'),
  amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor>0 AND amount_minor<=9007199254740991),
  currency TEXT NOT NULL CHECK(length(currency)=3 AND currency NOT GLOB '*[^A-Z]*'),
  reason TEXT NOT NULL CHECK(reason='unverified_ancestry'),
  evidence_sha256 TEXT NOT NULL CHECK(length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^0-9a-f]*'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK(length(trim(idempotency_key))>0),
  created_at TEXT NOT NULL DEFAULT(datetime('now')),
  UNIQUE(settlement_id,component_key)
);

CREATE INDEX idx_commission_referral_held_components_allocation
  ON commission_referral_held_components(allocation_id,settlement_id);

CREATE TRIGGER trg_commission_referral_held_components_insert_guard
BEFORE INSERT ON commission_referral_held_components
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_referral_settlements s
  JOIN commission_allocations a ON a.id=s.allocation_id
  JOIN commission_reserves r ON r.id=s.reserve_id
  WHERE s.id=NEW.settlement_id
    AND s.status='preparing'
    AND s.allocation_id=NEW.allocation_id
    AND s.reserve_id=NEW.reserve_id
    AND s.currency=NEW.currency
    AND a.id=NEW.allocation_id
    AND a.order_id=s.order_id
    AND a.currency=NEW.currency
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND r.id=NEW.reserve_id
    AND r.allocation_id=NEW.allocation_id
    AND r.bucket_key='referral'
    AND r.reason='held_for_review'
    AND r.status='reserved'
    AND r.amount_minor=a.referral_share_minor
    AND NEW.amount_minor<=a.referral_tree_share_minor
    AND NEW.component_key='referral_tree'
    AND NEW.reason='unverified_ancestry'
)
BEGIN
  SELECT RAISE(ABORT,'held referral component must bind an unverified vertical component to its exact preparing settlement and reserve');
END;

CREATE TRIGGER trg_commission_referral_held_components_no_update
BEFORE UPDATE ON commission_referral_held_components
BEGIN
  SELECT RAISE(ABORT,'held referral component evidence is immutable');
END;

CREATE TRIGGER trg_commission_referral_held_components_no_delete
BEFORE DELETE ON commission_referral_held_components
BEGIN
  SELECT RAISE(ABORT,'held referral component evidence is append-only');
END;

CREATE TRIGGER trg_commission_referral_held_components_no_insert_after_commit
BEFORE INSERT ON commission_referral_held_components
WHEN EXISTS (
  SELECT 1 FROM commission_referral_settlements s
  WHERE s.id=NEW.settlement_id AND s.status='committed'
)
BEGIN
  SELECT RAISE(ABORT,'committed referral settlement cannot accept additional held evidence');
END;
