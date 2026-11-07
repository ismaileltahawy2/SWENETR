-- Persist fulfillment-time horizontal referral eligibility and per-episode entitlement use.
ALTER TABLE commission_allocations
  ADD COLUMN horizontal_referral_rule_version TEXT NOT NULL
  DEFAULT 'horizontal-referral-eligibility-legacy'
  CHECK (horizontal_referral_rule_version IN (
    'horizontal-referral-eligibility-legacy',
    'horizontal-referral-eligibility-v1'
  ));

ALTER TABLE commission_allocations
  ADD COLUMN horizontal_referral_eligibility_snapshot TEXT
  CHECK (horizontal_referral_eligibility_snapshot IS NULL OR json_valid(horizontal_referral_eligibility_snapshot));

ALTER TABLE commission_allocations
  ADD COLUMN horizontal_referral_eligibility_snapshot_sha256 TEXT
  CHECK (
    horizontal_referral_eligibility_snapshot_sha256 IS NULL
    OR (length(horizontal_referral_eligibility_snapshot_sha256)=64
      AND horizontal_referral_eligibility_snapshot_sha256 NOT GLOB '*[^0-9a-f]*')
  );

CREATE TABLE horizontal_referral_eligibility_decisions (
  id TEXT NOT NULL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  merchant_id TEXT NOT NULL REFERENCES users(id),
  canonical_product_id TEXT NOT NULL REFERENCES canonical_product_identities(id),
  route_hop_id TEXT NOT NULL REFERENCES stockout_route_chain_hops(id),
  policy_version TEXT NOT NULL CHECK (policy_version='horizontal-referral-eligibility-v1'),
  prior_fulfilled_sales INTEGER NOT NULL CHECK (typeof(prior_fulfilled_sales)='integer' AND prior_fulfilled_sales>=0),
  stock_at_decision INTEGER NOT NULL CHECK (typeof(stock_at_decision)='integer' AND stock_at_decision BETWEEN 0 AND 9007199254740991),
  stockout_episode_id TEXT REFERENCES merchant_product_stockout_episodes(id),
  entitlement_count_before INTEGER NOT NULL CHECK (typeof(entitlement_count_before)='integer' AND entitlement_count_before BETWEEN 0 AND 3),
  entitlement_sequence INTEGER CHECK (entitlement_sequence IS NULL OR entitlement_sequence BETWEEN 1 AND 3),
  eligible INTEGER NOT NULL CHECK (eligible IN (0,1)),
  reason TEXT NOT NULL CHECK (reason IN (
    'eligible_in_stock','eligible_within_post_stockout_allowance',
    'insufficient_sales','stockout_episode_missing','post_stockout_allowance_exhausted'
  )),
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key))>0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (order_id,merchant_id),
  UNIQUE (stockout_episode_id,entitlement_sequence),
  CHECK (
    (eligible=1 AND stockout_episode_id IS NOT NULL AND entitlement_sequence IS NOT NULL)
    OR (eligible=1 AND stockout_episode_id IS NULL AND entitlement_sequence IS NULL)
    OR (eligible=0 AND entitlement_sequence IS NULL)
  )
);

CREATE INDEX idx_horizontal_referral_eligibility_episode_count
  ON horizontal_referral_eligibility_decisions(stockout_episode_id,eligible,entitlement_sequence);
CREATE INDEX idx_horizontal_referral_eligibility_order
  ON horizontal_referral_eligibility_decisions(order_id,allocation_id,merchant_id);
