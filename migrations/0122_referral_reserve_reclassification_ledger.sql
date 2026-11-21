-- Append-only schema contract for atomically reclassifying the held referral reserve.
-- This migration deliberately adds no runtime writer and does not enable payout.
CREATE TABLE commission_referral_settlements (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  reserve_id TEXT NOT NULL UNIQUE REFERENCES commission_reserves(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  currency TEXT NOT NULL,
  attribution_snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'preparing' CHECK (status IN ('preparing','committed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  committed_at TEXT
);

CREATE TRIGGER trg_commission_referral_settlement_source_guard
BEFORE INSERT ON commission_referral_settlements
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  JOIN commission_reserves r
    ON r.id=NEW.reserve_id
   AND r.allocation_id=a.id
   AND r.bucket_key='referral'
   AND r.reason='held_for_review'
   AND r.status='reserved'
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND o.status='fulfilled'
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND a.currency=NEW.currency
    AND r.amount_minor=a.referral_share_minor
    AND a.referral_tree_share_minor+a.transaction_referral_share_minor=a.referral_share_minor
    AND NEW.status='preparing'
    AND NEW.committed_at IS NULL
    AND length(trim(NEW.idempotency_key))>0
    AND length(trim(NEW.attribution_snapshot))>0
)
BEGIN
  SELECT RAISE(ABORT, 'referral settlement requires a fulfilled v2 allocation and its full held reserve');
END;

CREATE TABLE commission_reserve_reclassifications (
  id TEXT PRIMARY KEY,
  settlement_id TEXT NOT NULL REFERENCES commission_referral_settlements(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  reserve_id TEXT NOT NULL REFERENCES commission_reserves(id),
  component_key TEXT NOT NULL CHECK (component_key IN ('referral_tree','transaction_referral')),
  destination_kind TEXT NOT NULL CHECK (destination_kind IN ('referral_tree_reward','transaction_referral_reward','budget_surplus')),
  destination_id TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (destination_kind,destination_id,component_key)
);

CREATE INDEX idx_referral_reserve_reclassifications_allocation
  ON commission_reserve_reclassifications(allocation_id,component_key,created_at);
CREATE INDEX idx_referral_reserve_reclassifications_reserve
  ON commission_reserve_reclassifications(reserve_id,created_at);

CREATE TRIGGER trg_commission_reserve_reclassification_valid_insert
BEFORE INSERT ON commission_reserve_reclassifications
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_referral_settlements s
  JOIN commission_allocations a ON a.id=s.allocation_id
  JOIN commission_reserves r ON r.id=s.reserve_id
  WHERE s.id=NEW.settlement_id
    AND s.status='preparing'
    AND s.allocation_id=NEW.allocation_id
    AND s.reserve_id=NEW.reserve_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND a.currency=NEW.currency
    AND r.allocation_id=NEW.allocation_id
    AND r.bucket_key='referral'
    AND r.status='reserved'
    AND r.amount_minor=a.referral_share_minor
    AND length(trim(NEW.idempotency_key))>0
    AND typeof(NEW.amount_minor)='integer'
    AND NEW.amount_minor>0
    AND NEW.amount_minor<=9007199254740991
    AND length(trim(NEW.destination_id))>0
    AND (
      (NEW.component_key='referral_tree' AND NEW.destination_kind IN ('referral_tree_reward','budget_surplus'))
      OR (NEW.component_key='transaction_referral' AND NEW.destination_kind IN ('transaction_referral_reward','budget_surplus'))
    )
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.reserve_id=NEW.reserve_id
    ),0)+NEW.amount_minor<=r.amount_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.allocation_id=NEW.allocation_id AND x.component_key=NEW.component_key
    ),0)+NEW.amount_minor<=CASE NEW.component_key
      WHEN 'referral_tree' THEN a.referral_tree_share_minor
      WHEN 'transaction_referral' THEN a.transaction_referral_share_minor
    END
    AND NOT (
      (NEW.destination_kind='referral_tree_reward' AND EXISTS (SELECT 1 FROM referral_tree_rewards d WHERE d.id=NEW.destination_id))
      OR (NEW.destination_kind='transaction_referral_reward' AND EXISTS (SELECT 1 FROM transaction_referral_rewards d WHERE d.id=NEW.destination_id))
      OR (NEW.destination_kind='budget_surplus' AND EXISTS (SELECT 1 FROM budget_surplus_entries d WHERE d.id=NEW.destination_id))
    )
)
BEGIN
  SELECT RAISE(ABORT, 'referral reserve reclassification source, component cap, or destination identity is invalid');
END;

CREATE TRIGGER trg_commission_reserve_reclassifications_immutable
BEFORE UPDATE ON commission_reserve_reclassifications
BEGIN
  SELECT RAISE(ABORT, 'referral reserve reclassification facts are immutable');
END;

CREATE TRIGGER trg_commission_reserve_reclassifications_no_delete
BEFORE DELETE ON commission_reserve_reclassifications
BEGIN
  SELECT RAISE(ABORT, 'referral reserve reclassifications are append-only');
END;

CREATE TRIGGER trg_commission_referral_settlement_commit_guard
BEFORE UPDATE OF status ON commission_referral_settlements
WHEN OLD.status='preparing' AND NEW.status='committed'
 AND NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  JOIN commission_reserves r ON r.id=NEW.reserve_id
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND o.status='fulfilled'
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND a.currency=NEW.currency
    AND r.allocation_id=a.id
    AND r.bucket_key='referral'
    AND r.reason='held_for_review'
    AND r.status='reserved'
    AND r.amount_minor=a.referral_share_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=NEW.id AND x.component_key='referral_tree'
    ),0)=a.referral_tree_share_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=NEW.id AND x.component_key='transaction_referral'
    ),0)=a.transaction_referral_share_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=NEW.id
    ),0)=r.amount_minor
    AND NOT EXISTS (
      SELECT 1 FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=NEW.id AND (
        (x.destination_kind='referral_tree_reward' AND NOT EXISTS (
          SELECT 1 FROM referral_tree_rewards d
          WHERE d.id=x.destination_id AND d.allocation_id=NEW.allocation_id
            AND d.order_id=NEW.order_id AND d.amount_minor=x.amount_minor
            AND d.currency=NEW.currency AND d.status='held'
        ))
        OR (x.destination_kind='transaction_referral_reward' AND NOT EXISTS (
          SELECT 1 FROM transaction_referral_rewards d
          WHERE d.id=x.destination_id AND d.allocation_id=NEW.allocation_id
            AND d.order_id=NEW.order_id AND d.amount_minor=x.amount_minor
            AND d.currency=NEW.currency AND d.status='held'
        ))
        OR (x.destination_kind='budget_surplus' AND NOT EXISTS (
          SELECT 1 FROM budget_surplus_entries d
          WHERE d.id=x.destination_id AND d.allocation_id=NEW.allocation_id
            AND d.bucket_key='referral' AND d.currency=NEW.currency
            AND d.reason IN ('no_referral_attribution','referral_minor_unit_remainder')
            AND d.amount_minor=(
              SELECT SUM(x2.amount_minor) FROM commission_reserve_reclassifications x2
              WHERE x2.settlement_id=NEW.id AND x2.destination_kind='budget_surplus'
                AND x2.destination_id=x.destination_id
            )
        ))
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM referral_tree_rewards d
      WHERE d.allocation_id=NEW.allocation_id
        AND NOT EXISTS (
          SELECT 1 FROM commission_reserve_reclassifications x
          WHERE x.settlement_id=NEW.id AND x.destination_kind='referral_tree_reward'
            AND x.destination_id=d.id
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM transaction_referral_rewards d
      WHERE d.allocation_id=NEW.allocation_id
        AND NOT EXISTS (
          SELECT 1 FROM commission_reserve_reclassifications x
          WHERE x.settlement_id=NEW.id AND x.destination_kind='transaction_referral_reward'
            AND x.destination_id=d.id
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM budget_surplus_entries d
      WHERE d.allocation_id=NEW.allocation_id AND d.bucket_key='referral'
        AND NOT EXISTS (
          SELECT 1 FROM commission_reserve_reclassifications x
          WHERE x.settlement_id=NEW.id AND x.destination_kind='budget_surplus'
            AND x.destination_id=d.id
        )
    )
    AND COALESCE((SELECT SUM(d.amount_minor) FROM referral_tree_rewards d WHERE d.allocation_id=NEW.allocation_id),0)
      + COALESCE((SELECT SUM(d.amount_minor) FROM transaction_referral_rewards d WHERE d.allocation_id=NEW.allocation_id),0)
      + COALESCE((SELECT SUM(d.amount_minor) FROM budget_surplus_entries d WHERE d.allocation_id=NEW.allocation_id AND d.bucket_key='referral'),0)
      = a.referral_share_minor
 )
BEGIN
  SELECT RAISE(ABORT, 'referral settlement requires complete conserved held destinations');
END;

CREATE TRIGGER trg_commission_referral_settlement_facts_immutable
BEFORE UPDATE ON commission_referral_settlements
WHEN OLD.status<>'preparing'
  OR NEW.status<>'committed'
  OR NEW.id IS NOT OLD.id
  OR NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.reserve_id IS NOT OLD.reserve_id
  OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR NEW.currency IS NOT OLD.currency
  OR NEW.attribution_snapshot IS NOT OLD.attribution_snapshot
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.committed_at IS NULL
  OR datetime(NEW.committed_at) IS NULL
BEGIN
  SELECT RAISE(ABORT, 'referral settlement header facts are immutable');
END;

CREATE TRIGGER trg_commission_referral_settlements_no_delete
BEFORE DELETE ON commission_referral_settlements
BEGIN
  SELECT RAISE(ABORT, 'referral settlement records are append-only');
END;
