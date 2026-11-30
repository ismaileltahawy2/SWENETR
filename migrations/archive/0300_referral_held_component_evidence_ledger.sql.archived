-- Append-only evidence rows for referral-tree amounts held because authoritative
-- ancestry evidence is incomplete. These records do not create a second reserve.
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
