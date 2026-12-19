-- Forward-only upgrade of the held-component ledger schema without losing historical evidence.
-- The earlier schema allowed only one held component per allocation. The
-- current settlement contract permits independently prepared settlement
-- histories, so uniqueness is scoped to settlement_id + component_key.
DROP VIEW IF EXISTS commission_referral_held_component_balances;
DROP TRIGGER IF EXISTS trg_commission_referral_held_component_insert_guard;
DROP TRIGGER IF EXISTS trg_commission_referral_reclassification_excludes_held_component;
DROP TRIGGER IF EXISTS trg_commission_referral_held_components_immutable;
DROP TRIGGER IF EXISTS trg_commission_referral_held_components_no_delete;
DROP TRIGGER IF EXISTS trg_commission_referral_settlement_commit_guard;
DROP INDEX IF EXISTS idx_commission_referral_held_components_reserve;

-- SQLite's normal ALTER TABLE RENAME rewrites every dependent trigger and view.
-- On this mature schema that forces unrelated commission/order trigger programs
-- to be recompiled as one dependency graph; D1 then reports expression depth
-- overflow against trg_commission_pending_vault_insert_guard even though this
-- migration does not change that guard. The dependent held-component guards
-- and view were explicitly removed above, so preserve the remaining schema SQL
-- verbatim during the temporary rename.
PRAGMA legacy_alter_table = ON;
ALTER TABLE commission_referral_held_components
  RENAME TO commission_referral_held_components_v0252;
PRAGMA legacy_alter_table = OFF;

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

INSERT INTO commission_referral_held_components (
  id,settlement_id,allocation_id,reserve_id,component_key,amount_minor,currency,
  reason,evidence_sha256,idempotency_key,created_at
)
SELECT
  id,settlement_id,allocation_id,reserve_id,component_key,amount_minor,currency,
  reason,evidence_sha256,idempotency_key,created_at
FROM commission_referral_held_components_v0252;

DROP TABLE commission_referral_held_components_v0252;

CREATE INDEX idx_commission_referral_held_components_reserve
  ON commission_referral_held_components(reserve_id,settlement_id);

CREATE VIEW commission_referral_held_component_balances AS
SELECT reserve_id,SUM(amount_minor) AS held_minor
FROM commission_referral_held_components
GROUP BY reserve_id;

CREATE TRIGGER trg_commission_referral_held_component_insert_guard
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
    AND s.order_id=a.order_id
    AND s.currency=NEW.currency
    AND a.order_id=s.order_id
    AND a.currency=NEW.currency
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND a.referral_tree_share_minor>=NEW.amount_minor
    -- Reclassification may precede the held-evidence insert in the same settlement.
    -- Count it here too, so changing statement order cannot double-consume the pool.
    AND NEW.amount_minor + COALESCE((
      SELECT SUM(rc.amount_minor)
      FROM commission_reserve_reclassifications rc
      WHERE rc.settlement_id=s.id
        AND rc.component_key='referral_tree'
    ),0) <= a.referral_tree_share_minor
    AND r.allocation_id=NEW.allocation_id
    AND r.bucket_key='referral'
    AND r.reason='held_for_review'
    AND r.status='reserved'
    AND r.amount_minor=a.referral_share_minor
    AND json_valid(s.attribution_snapshot)
    AND json_extract(s.attribution_snapshot,'$.evidenceSha256')=NEW.evidence_sha256
    AND NEW.idempotency_key='referral-held-component:'||NEW.allocation_id||':'||NEW.component_key||':'||NEW.evidence_sha256
)
BEGIN
  SELECT RAISE(ABORT,'held referral component must bind unverified ancestry to its exact preparing settlement, reserve, evidence digest, and remaining unconsumed pool');
END;

CREATE TRIGGER trg_commission_referral_reclassification_excludes_held_component
BEFORE INSERT ON commission_reserve_reclassifications
WHEN NEW.component_key='referral_tree'
  AND EXISTS (
    SELECT 1 FROM commission_referral_held_components h
    WHERE h.settlement_id=NEW.settlement_id
      AND h.allocation_id=NEW.allocation_id
      AND h.reserve_id=NEW.reserve_id
      AND h.component_key='referral_tree'
  )
  AND NEW.amount_minor + COALESCE((
    SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
    WHERE rc.settlement_id=NEW.settlement_id
      AND rc.component_key='referral_tree'
  ),0) > (
    SELECT a.referral_tree_share_minor-h.amount_minor
    FROM commission_referral_held_components h
    JOIN commission_allocations a ON a.id=h.allocation_id
    WHERE h.settlement_id=NEW.settlement_id
      AND h.component_key='referral_tree'
  )
BEGIN
  SELECT RAISE(ABORT,'referral-tree reclassification cannot consume an amount already held for unverified ancestry');
END;

CREATE TRIGGER trg_commission_referral_held_components_immutable
BEFORE UPDATE ON commission_referral_held_components
BEGIN
  SELECT RAISE(ABORT,'held referral component facts are immutable');
END;

CREATE TRIGGER trg_commission_referral_held_components_no_delete
BEFORE DELETE ON commission_referral_held_components
BEGIN
  SELECT RAISE(ABORT,'held referral component facts are append-only');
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
    ),0)+COALESCE((
      SELECT SUM(h.amount_minor) FROM commission_referral_held_components h
      WHERE h.settlement_id=NEW.id AND h.component_key='referral_tree'
    ),0)=a.referral_tree_share_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=NEW.id AND x.component_key='transaction_referral'
    ),0)=a.transaction_referral_share_minor
    AND COALESCE((
      SELECT SUM(x.amount_minor) FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=NEW.id
    ),0)+COALESCE((
      SELECT SUM(h.amount_minor) FROM commission_referral_held_components h
      WHERE h.settlement_id=NEW.id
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
      + COALESCE((SELECT SUM(h.amount_minor) FROM commission_referral_held_components h WHERE h.settlement_id=NEW.id),0)
      = a.referral_share_minor
 )
BEGIN
  SELECT RAISE(ABORT, 'referral settlement requires complete conserved held destinations');
END;
