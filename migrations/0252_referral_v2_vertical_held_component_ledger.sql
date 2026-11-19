-- Preserve unverified vertical referral value as an explicit held component.
-- This remains V2 settlement accounting; it does not enroll or activate V3.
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
  UNIQUE(settlement_id,component_key),
  UNIQUE(allocation_id,component_key)
);

CREATE VIEW commission_referral_held_component_balances AS
SELECT reserve_id,allocation_id,SUM(amount_minor) AS held_minor
FROM commission_referral_held_components
GROUP BY reserve_id,allocation_id;

CREATE TRIGGER trg_commission_referral_held_component_insert_guard
BEFORE INSERT ON commission_referral_held_components
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_referral_settlements s
  JOIN commission_allocations a ON a.id=s.allocation_id
  JOIN commission_reserves r ON r.id=s.reserve_id
  WHERE s.id=NEW.settlement_id AND s.status='preparing'
    AND s.allocation_id=NEW.allocation_id AND s.reserve_id=NEW.reserve_id
    AND a.order_id=s.order_id AND a.rule_version='commission-split-v2-50-20-20-10'
    AND a.referral_tree_share_minor=NEW.amount_minor
    AND a.referral_distribution_policy_version='referral-distribution-v2-dual-vertical-independent-channels'
    AND s.referral_distribution_policy_version='referral-distribution-v2-dual-vertical-independent-channels'
    AND a.currency=NEW.currency AND s.currency=NEW.currency
    AND r.allocation_id=a.id AND r.bucket_key='referral'
    AND r.reason='held_for_review' AND r.status='reserved'
    AND r.amount_minor=a.referral_share_minor
    AND NEW.idempotency_key='referral-held-component:' || NEW.allocation_id || ':' || NEW.component_key || ':' || NEW.evidence_sha256
    AND NEW.evidence_sha256=json_extract(s.attribution_snapshot,'$.evidenceSha256')
    AND (
      json_extract(json_extract(s.attribution_snapshot,'$.evidenceSnapshot'),'$.attribution.merchantAncestryEvidence.state')='unverified'
      OR json_extract(json_extract(s.attribution_snapshot,'$.evidenceSnapshot'),'$.attribution.customerAncestryEvidence.state')='unverified'
    )
    AND NOT EXISTS (
      SELECT 1 FROM commission_reserve_reclassifications x
      WHERE x.settlement_id=s.id AND x.component_key='referral_tree'
    )
    AND NOT EXISTS (
      SELECT 1 FROM referral_tree_rewards d WHERE d.allocation_id=a.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM budget_surplus_entries d WHERE d.allocation_id=a.id AND d.bucket_key='referral'
        AND EXISTS (
          SELECT 1 FROM commission_reserve_reclassifications x
          WHERE x.settlement_id=s.id AND x.component_key='referral_tree'
            AND x.destination_kind='budget_surplus' AND x.destination_id=d.id
        )
    )
)
BEGIN SELECT RAISE(ABORT,'vertical held component requires exact unverified V2 evidence and the full vertical reserve component'); END;

CREATE TRIGGER trg_commission_referral_reclassification_excludes_held_component
BEFORE INSERT ON commission_reserve_reclassifications
WHEN NEW.component_key='referral_tree'
 AND EXISTS (
   SELECT 1 FROM commission_referral_held_components h
   WHERE h.settlement_id=NEW.settlement_id AND h.component_key='referral_tree'
 )
BEGIN SELECT RAISE(ABORT,'vertical referral component is already held for unverified ancestry'); END;

CREATE TRIGGER trg_commission_referral_held_components_immutable
BEFORE UPDATE ON commission_referral_held_components
BEGIN SELECT RAISE(ABORT,'held referral component facts are immutable'); END;

CREATE TRIGGER trg_commission_referral_held_components_no_delete
BEFORE DELETE ON commission_referral_held_components
BEGIN SELECT RAISE(ABORT,'held referral component facts are append-only'); END;

DROP TRIGGER IF EXISTS trg_commission_referral_settlement_commit_guard;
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
      + COALESCE((SELECT SUM(h.amount_minor) FROM commission_referral_held_components h WHERE h.allocation_id=NEW.allocation_id),0)
      = a.referral_share_minor
 )
BEGIN
  SELECT RAISE(ABORT, 'referral settlement requires complete conserved held destinations');
END;
