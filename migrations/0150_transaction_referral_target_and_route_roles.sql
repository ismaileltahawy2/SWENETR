-- Owner-approved transaction-referral target semantics.
-- One aggregate financial reward remains per (allocation, beneficiary).
-- The scalar target is the beneficiary's first direct outgoing receiver; terminal
-- receiver-only beneficiaries use NULL. Every exact hop/role is preserved below.
--
-- SQLite/D1 cannot relax a NOT NULL column in place. Rebuild the table while
-- preserving every historical scalar value exactly; no synthetic backfill.
-- Temporarily remove cross-table triggers that reference the table being rebuilt.
-- SQLite reparses all trigger SQL on DROP TABLE and otherwise rejects the rebuild.
DROP TRIGGER IF EXISTS trg_referral_reserve_aggregate_share_cap_insert;
DROP TRIGGER IF EXISTS trg_referral_reserve_aggregate_share_cap_update;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_aggregate_share_cap_insert;
DROP TRIGGER IF EXISTS trg_referral_tree_reward_aggregate_share_cap_update;
DROP TRIGGER IF EXISTS trg_budget_surplus_referral_cap;
DROP TRIGGER IF EXISTS trg_commission_reserve_reclassification_valid_insert;
DROP TRIGGER IF EXISTS trg_commission_referral_settlement_commit_guard;

DROP VIEW IF EXISTS commission_referral_reserve_balances;

CREATE TABLE transaction_referral_rewards_nullable_target (
  id TEXT PRIMARY KEY,
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  beneficiary_merchant_id TEXT NOT NULL REFERENCES users(id),
  referred_to_merchant_id TEXT REFERENCES users(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  eligibility_snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held'
    CHECK (status IN ('held','eligible','payable','paid','cancelled','reversed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (allocation_id, beneficiary_merchant_id)
);

INSERT INTO transaction_referral_rewards_nullable_target (
  id, allocation_id, order_id, beneficiary_merchant_id, referred_to_merchant_id,
  amount_minor, currency, rule_version, eligibility_snapshot, status, created_at
)
SELECT
  id, allocation_id, order_id, beneficiary_merchant_id, referred_to_merchant_id,
  amount_minor, currency, rule_version, eligibility_snapshot, status, created_at
FROM transaction_referral_rewards;

DROP TABLE transaction_referral_rewards;
ALTER TABLE transaction_referral_rewards_nullable_target RENAME TO transaction_referral_rewards;

CREATE INDEX idx_transaction_referral_rewards_beneficiary
  ON transaction_referral_rewards(beneficiary_merchant_id,status,created_at);
CREATE INDEX idx_transaction_referral_rewards_allocation
  ON transaction_referral_rewards(allocation_id);

-- Reinstall the original financial and immutable-fact controls after the table rebuild.
CREATE TRIGGER trg_transaction_referral_reward_facts_immutable
BEFORE UPDATE OF allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
  amount_minor,currency,rule_version,eligibility_snapshot,created_at
ON transaction_referral_rewards
BEGIN SELECT RAISE(ABORT, 'transaction referral reward facts are immutable'); END;

CREATE TRIGGER trg_transaction_referral_reward_no_delete
BEFORE DELETE ON transaction_referral_rewards
BEGIN SELECT RAISE(ABORT, 'transaction referral rewards cannot be deleted; use compensating entries'); END;

CREATE TRIGGER trg_transaction_referral_reward_currency_matches
BEFORE INSERT ON transaction_referral_rewards
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=NEW.allocation_id AND a.currency=NEW.currency
)
BEGIN SELECT RAISE(ABORT, 'transaction referral reward currency must match allocation'); END;

CREATE TRIGGER trg_transaction_referral_reward_no_payout_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN SELECT RAISE(ABORT, 'transaction referral payout is disabled until reroute proof and reconciliation controls pass'); END;

CREATE TRIGGER trg_transaction_referral_reward_no_payout_update
BEFORE UPDATE OF status ON transaction_referral_rewards
WHEN NEW.status IN ('eligible','payable','paid')
BEGIN SELECT RAISE(ABORT, 'transaction referral payout is disabled until reroute proof and reconciliation controls pass'); END;

CREATE TRIGGER trg_transaction_referral_reward_component_cap
BEFORE INSERT ON transaction_referral_rewards
WHEN COALESCE((SELECT SUM(amount_minor) FROM transaction_referral_rewards WHERE allocation_id=NEW.allocation_id),0)
 + NEW.amount_minor > COALESCE((
   SELECT transaction_referral_share_minor FROM commission_allocations
   WHERE id=NEW.allocation_id AND rule_version='commission-split-v2-50-20-20-10'
 ),-1)
BEGIN SELECT RAISE(ABORT, 'transaction referral rewards exceed the fixed 20% transaction component'); END;

CREATE TRIGGER trg_transaction_referral_reward_distinct_merchants
BEFORE INSERT ON transaction_referral_rewards
WHEN NEW.referred_to_merchant_id IS NOT NULL
 AND NEW.beneficiary_merchant_id=NEW.referred_to_merchant_id
BEGIN SELECT RAISE(ABORT, 'transaction referral requires two distinct merchants'); END;

CREATE TRIGGER trg_transaction_referral_reward_amount_exact_safe_integer
BEFORE INSERT ON transaction_referral_rewards
WHEN typeof(NEW.amount_minor)<>'integer'
  OR NEW.amount_minor<0
  OR NEW.amount_minor>9007199254740991
BEGIN SELECT RAISE(ABORT, 'transaction referral reward amount must be an exact safe integer minor-unit amount'); END;

CREATE TRIGGER trg_transaction_referral_reward_positive_amount_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN NEW.amount_minor<=0
BEGIN SELECT RAISE(ABORT, 'transaction referral rewards must have a positive amount'); END;

CREATE TRIGGER trg_transaction_referral_reward_positive_amount_update
BEFORE UPDATE OF amount_minor ON transaction_referral_rewards
WHEN NEW.amount_minor<=0
BEGIN SELECT RAISE(ABORT, 'transaction referral rewards must have a positive amount'); END;

CREATE TRIGGER trg_transaction_referral_reward_allocation_consistency
BEFORE INSERT ON transaction_referral_rewards
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=NEW.allocation_id AND a.order_id=NEW.order_id AND a.currency=NEW.currency
)
BEGIN SELECT RAISE(ABORT, 'transaction referral reward must match its allocation order and currency'); END;

CREATE TRIGGER trg_transaction_referral_reward_component_cap_update
BEFORE UPDATE OF amount_minor,allocation_id ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(amount_minor) FROM transaction_referral_rewards
  WHERE allocation_id=NEW.allocation_id AND id<>OLD.id
),0)+NEW.amount_minor>COALESCE((
  SELECT transaction_referral_share_minor FROM commission_allocations
  WHERE id=NEW.allocation_id AND rule_version='commission-split-v2-50-20-20-10'
),-1)
BEGIN SELECT RAISE(ABORT, 'transaction referral rewards exceed the fixed 20% transaction component'); END;

CREATE TRIGGER trg_transaction_referral_reward_amount_exact_safe_integer_update
BEFORE UPDATE OF amount_minor ON transaction_referral_rewards
WHEN typeof(NEW.amount_minor)<>'integer'
  OR NEW.amount_minor<=0
  OR NEW.amount_minor>9007199254740991
BEGIN SELECT RAISE(ABORT, 'transaction referral reward amount must be an exact safe integer minor-unit amount'); END;

CREATE TRIGGER trg_transaction_referral_reward_allocation_consistency_update
BEFORE UPDATE OF allocation_id,order_id,currency ON transaction_referral_rewards
WHEN NOT EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=NEW.allocation_id AND a.order_id=NEW.order_id AND a.currency=NEW.currency
)
BEGIN SELECT RAISE(ABORT, 'transaction referral reward must match its allocation order and currency'); END;

CREATE TRIGGER trg_transaction_referral_reward_aggregate_share_cap_insert
BEFORE INSERT ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='transaction_referral_reward'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM transaction_referral_rewards d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

CREATE TRIGGER trg_transaction_referral_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,amount_minor ON transaction_referral_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share'); END;

CREATE TRIGGER trg_transaction_referral_reward_requires_reclassification
BEFORE INSERT ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor
    AND cr.reason='held_for_review'
    AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='transaction_referral_reward'
    AND rc.destination_id=NEW.id
    AND rc.component_key='transaction_referral'
    AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN SELECT RAISE(ABORT, 'held v2 transaction referral reward requires an exact reserve reclassification'); END;

CREATE TRIGGER trg_transaction_referral_reward_update_requires_reclassification
BEFORE UPDATE OF allocation_id,order_id,amount_minor,currency ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=OLD.allocation_id AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor AND cr.reason='held_for_review' AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1 FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id AND s.status='preparing'
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='transaction_referral_reward' AND rc.destination_id=NEW.id
    AND rc.component_key='transaction_referral' AND rc.amount_minor=NEW.amount_minor
    AND rc.currency=NEW.currency
)
BEGIN SELECT RAISE(ABORT, 'held v2 transaction referral reward update requires an exact reserve reclassification'); END;

CREATE TRIGGER trg_transaction_referral_reward_identity_immutable
BEFORE UPDATE OF allocation_id,order_id,currency ON transaction_referral_rewards
WHEN (NEW.allocation_id IS NOT OLD.allocation_id OR NEW.order_id IS NOT OLD.order_id OR NEW.currency IS NOT OLD.currency)
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id,NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN SELECT RAISE(ABORT, 'v2 transaction referral reward attribution is immutable'); END;

CREATE TRIGGER trg_transaction_referral_reward_id_immutable
BEFORE UPDATE OF id ON transaction_referral_rewards
WHEN NEW.id IS NOT OLD.id
AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id IN (OLD.allocation_id,NEW.allocation_id)
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
BEGIN SELECT RAISE(ABORT, 'v2 transaction referral reward identity is immutable'); END;

CREATE TRIGGER trg_transaction_referral_reward_terminal_status_immutable
BEFORE UPDATE OF status ON transaction_referral_rewards
WHEN OLD.status IN ('cancelled','reversed') AND NEW.status IS NOT OLD.status
BEGIN SELECT RAISE(ABORT, 'transaction referral reward terminal status is immutable; use compensating entries'); END;

CREATE TRIGGER trg_transaction_referral_reward_beneficiary_in_snapshot
BEFORE INSERT ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.amount_minor=a.referral_share_minor AND cr.reason='held_for_review' AND cr.status='reserved'
)
AND NOT EXISTS (
  SELECT 1
  FROM commission_reserve_reclassifications rc
  JOIN commission_referral_settlements s ON s.id=rc.settlement_id
  WHERE rc.allocation_id=NEW.allocation_id
    AND rc.destination_kind='transaction_referral_reward' AND rc.destination_id=NEW.id
    AND rc.component_key='transaction_referral' AND s.status='preparing'
    AND json_extract(s.attribution_snapshot,'$.schemaVersion')=2
    AND EXISTS (
      SELECT 1 FROM json_each(s.attribution_snapshot,'$.transactionReferral.beneficiaryMerchantIds') b
      WHERE b.type='text' AND b.value=NEW.beneficiary_merchant_id
    )
)
BEGIN SELECT RAISE(ABORT, 'transaction referral reward beneficiary must exist in the verified settlement route evidence snapshot and horizontal beneficiary cohort'); END;

-- The scalar compatibility projection is deterministic: first outgoing hop
-- in this exact order snapshot, or NULL for a terminal/receiver-only merchant.
CREATE TRIGGER trg_transaction_referral_reward_target_projection_guard
BEFORE INSERT ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN commission_reserves cr ON cr.allocation_id=a.id AND cr.bucket_key='referral'
  WHERE a.id=NEW.allocation_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND cr.status='reserved'
    AND cr.reason='held_for_review'
    AND cr.amount_minor=a.referral_share_minor
)
AND NOT EXISTS (
  SELECT 1
  FROM commission_referral_settlements s
  WHERE s.allocation_id=NEW.allocation_id AND s.order_id=NEW.order_id
    AND s.status='preparing'
    AND NEW.referred_to_merchant_id IS (
      SELECT json_extract(p.value,'$.receivingMerchantId')
      FROM json_each(s.attribution_snapshot,'$.transactionReferral.routeParticipants') p
      WHERE json_extract(p.value,'$.originalMerchantId')=NEW.beneficiary_merchant_id
      ORDER BY json_extract(p.value,'$.sequenceNo') ASC
      LIMIT 1
    )
)
BEGIN SELECT RAISE(ABORT, 'transaction referral target must be the beneficiary first outgoing receiver in the exact order snapshot, or NULL'); END;

-- Append-only role evidence. These rows explain one aggregate entitlement and
-- never represent additional monetary destinations.
CREATE TABLE transaction_referral_reward_route_participants (
  id TEXT PRIMARY KEY,
  reward_id TEXT NOT NULL REFERENCES transaction_referral_rewards(id),
  settlement_id TEXT NOT NULL REFERENCES commission_referral_settlements(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  beneficiary_merchant_id TEXT NOT NULL REFERENCES users(id),
  order_snapshot_id TEXT NOT NULL,
  chain_id TEXT NOT NULL,
  fulfillment_evidence_id TEXT NOT NULL,
  hop_id TEXT NOT NULL,
  sequence_no INTEGER NOT NULL CHECK (sequence_no BETWEEN 1 AND 3),
  participant_role TEXT NOT NULL CHECK (participant_role IN ('source','receiver')),
  source_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  rule_version TEXT NOT NULL,
  evidence_snapshot_json TEXT NOT NULL CHECK (
    json_valid(evidence_snapshot_json)
    AND json_type(evidence_snapshot_json)='object'
    AND json_extract(evidence_snapshot_json,'$.schemaVersion')=1
    AND json_extract(evidence_snapshot_json,'$.orderSnapshotId')=order_snapshot_id
    AND json_extract(evidence_snapshot_json,'$.chainId')=chain_id
    AND json_extract(evidence_snapshot_json,'$.fulfillmentEvidenceId')=fulfillment_evidence_id
    AND json_extract(evidence_snapshot_json,'$.hopId')=hop_id
    AND json_extract(evidence_snapshot_json,'$.sequenceNo')=sequence_no
    AND json_extract(evidence_snapshot_json,'$.participantRole')=participant_role
    AND json_extract(evidence_snapshot_json,'$.beneficiaryMerchantId')=beneficiary_merchant_id
  ),
  path_identity TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (source_merchant_id<>receiving_merchant_id),
  CHECK (
    (participant_role='source' AND beneficiary_merchant_id=source_merchant_id)
    OR (participant_role='receiver' AND beneficiary_merchant_id=receiving_merchant_id)
  ),
  CHECK (path_identity=json_array(reward_id,order_snapshot_id,hop_id,participant_role,beneficiary_merchant_id)),
  CHECK (idempotency_key=path_identity),
  UNIQUE (reward_id,order_snapshot_id,hop_id,participant_role)
);

CREATE INDEX idx_transaction_referral_route_participants_reward
  ON transaction_referral_reward_route_participants(reward_id,sequence_no,participant_role);
CREATE INDEX idx_transaction_referral_route_participants_chain
  ON transaction_referral_reward_route_participants(chain_id,order_snapshot_id,sequence_no);

CREATE TRIGGER trg_transaction_referral_route_participant_source_guard
BEFORE INSERT ON transaction_referral_reward_route_participants
WHEN NOT EXISTS (
  SELECT 1
  FROM transaction_referral_rewards reward
  JOIN commission_allocations a ON a.id=reward.allocation_id
  JOIN commission_referral_settlements s
    ON s.id=NEW.settlement_id AND s.allocation_id=a.id AND s.order_id=a.order_id AND s.status='preparing'
  JOIN commission_reserve_reclassifications rc
    ON rc.settlement_id=s.id AND rc.allocation_id=a.id
   AND rc.destination_kind='transaction_referral_reward' AND rc.destination_id=reward.id
   AND rc.component_key='transaction_referral' AND rc.amount_minor=reward.amount_minor
   AND rc.currency=reward.currency
  JOIN stockout_route_order_fulfillment_evidence e
    ON e.id=NEW.fulfillment_evidence_id AND e.order_id=NEW.order_id AND e.allocation_id=NEW.allocation_id
  JOIN stockout_route_order_snapshots snap
    ON snap.id=NEW.order_snapshot_id AND snap.id=e.snapshot_id AND snap.order_id=e.order_id
   AND snap.chain_id=NEW.chain_id
  JOIN stockout_route_order_snapshot_hops sh
    ON sh.snapshot_id=snap.id AND sh.order_id=snap.order_id AND sh.chain_id=snap.chain_id
   AND sh.hop_id=NEW.hop_id AND sh.sequence_no=NEW.sequence_no
  JOIN stockout_route_hops h
    ON h.id=sh.hop_id AND h.chain_id=sh.chain_id AND h.sequence_no=sh.sequence_no
  JOIN orders o ON o.id=e.order_id AND o.status='fulfilled'
  WHERE reward.id=NEW.reward_id
    AND reward.allocation_id=NEW.allocation_id AND reward.order_id=NEW.order_id
    AND reward.beneficiary_merchant_id=NEW.beneficiary_merchant_id
    AND reward.currency=a.currency AND reward.rule_version=NEW.rule_version
    AND a.rule_version=NEW.rule_version
    AND reward.status='held'
    AND h.source_merchant_id=NEW.source_merchant_id
    AND h.receiving_merchant_id=NEW.receiving_merchant_id
    AND NEW.participant_role IN ('source','receiver')
    AND NEW.beneficiary_merchant_id=CASE NEW.participant_role
      WHEN 'source' THEN h.source_merchant_id ELSE h.receiving_merchant_id END
    AND NEW.path_identity=json_array(NEW.reward_id,NEW.order_snapshot_id,NEW.hop_id,NEW.participant_role,NEW.beneficiary_merchant_id)
    AND NEW.idempotency_key=NEW.path_identity
    AND json_extract(NEW.evidence_snapshot_json,'$.orderId')=NEW.order_id
    AND json_extract(NEW.evidence_snapshot_json,'$.allocationId')=NEW.allocation_id
    AND json_extract(NEW.evidence_snapshot_json,'$.sourceMerchantId')=h.source_merchant_id
    AND json_extract(NEW.evidence_snapshot_json,'$.receivingMerchantId')=h.receiving_merchant_id
    AND EXISTS (
      SELECT 1 FROM json_each(s.attribution_snapshot,'$.transactionReferral.routeParticipants') p
      WHERE json_extract(p.value,'$.evidenceId')=e.id || ':' || h.id
        AND json_extract(p.value,'$.fulfillmentEvidenceId')=e.id
        AND json_extract(p.value,'$.orderSnapshotId')=snap.id
        AND json_extract(p.value,'$.chainId')=snap.chain_id
        AND json_extract(p.value,'$.hopId')=h.id
        AND json_extract(p.value,'$.sequenceNo')=h.sequence_no
        AND json_extract(p.value,'$.orderId')=NEW.order_id
        AND json_extract(p.value,'$.allocationId')=NEW.allocation_id
        AND json_extract(p.value,'$.originalMerchantId')=h.source_merchant_id
        AND json_extract(p.value,'$.receivingMerchantId')=h.receiving_merchant_id
        AND json_extract(p.value,'$.sequenceNo')=NEW.sequence_no
    )
)
BEGIN SELECT RAISE(ABORT, 'transaction referral route role must match exact fulfilled order snapshot hop and aggregate reward'); END;

CREATE TRIGGER trg_transaction_referral_route_participants_immutable
BEFORE UPDATE ON transaction_referral_reward_route_participants
BEGIN SELECT RAISE(ABORT, 'transaction referral route participant evidence is immutable'); END;

CREATE TRIGGER trg_transaction_referral_route_participants_no_delete
BEFORE DELETE ON transaction_referral_reward_route_participants
BEGIN SELECT RAISE(ABORT, 'transaction referral route participant evidence is append-only'); END;

-- A settlement can commit only when each aggregate merchant reward has every
-- exact source/receiver role from its immutable route snapshot, and no extra role.
CREATE TRIGGER trg_transaction_referral_route_participants_commit_guard
BEFORE UPDATE OF status ON commission_referral_settlements
WHEN OLD.status='preparing' AND NEW.status='committed'
AND (
  EXISTS (
    SELECT 1 FROM transaction_referral_rewards reward
    WHERE reward.allocation_id=NEW.allocation_id AND reward.order_id=NEW.order_id
      AND (
        (SELECT COUNT(*) FROM transaction_referral_reward_route_participants part
         WHERE part.settlement_id=NEW.id AND part.reward_id=reward.id)
        <>
        (SELECT COUNT(*) FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
         WHERE json_extract(p.value,'$.originalMerchantId')=reward.beneficiary_merchant_id
            OR json_extract(p.value,'$.receivingMerchantId')=reward.beneficiary_merchant_id)
        OR EXISTS (
          SELECT 1
          FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
          WHERE (json_extract(p.value,'$.originalMerchantId')=reward.beneficiary_merchant_id
                 OR json_extract(p.value,'$.receivingMerchantId')=reward.beneficiary_merchant_id)
            AND NOT EXISTS (
              SELECT 1
              FROM transaction_referral_reward_route_participants part
              WHERE part.settlement_id=NEW.id
                AND part.reward_id=reward.id
                AND part.order_snapshot_id=json_extract(p.value,'$.orderSnapshotId')
                AND part.chain_id=json_extract(p.value,'$.chainId')
                AND part.hop_id=json_extract(p.value,'$.hopId')
                AND part.sequence_no=json_extract(p.value,'$.sequenceNo')
                AND part.fulfillment_evidence_id=json_extract(p.value,'$.fulfillmentEvidenceId')
                AND part.beneficiary_merchant_id=reward.beneficiary_merchant_id
                AND part.participant_role=CASE
                  WHEN json_extract(p.value,'$.originalMerchantId')=reward.beneficiary_merchant_id
                    THEN 'source' ELSE 'receiver' END
            )
        )
        OR reward.referred_to_merchant_id IS NOT (
          SELECT json_extract(p.value,'$.receivingMerchantId')
          FROM json_each(NEW.attribution_snapshot,'$.transactionReferral.routeParticipants') p
          WHERE json_extract(p.value,'$.originalMerchantId')=reward.beneficiary_merchant_id
          ORDER BY json_extract(p.value,'$.sequenceNo') ASC LIMIT 1
        )
      )
  )
  OR EXISTS (
    SELECT 1 FROM transaction_referral_reward_route_participants part
    WHERE part.settlement_id=NEW.id
      AND NOT EXISTS (
        SELECT 1 FROM transaction_referral_rewards reward
        WHERE reward.id=part.reward_id AND reward.allocation_id=NEW.allocation_id
          AND reward.order_id=NEW.order_id AND reward.beneficiary_merchant_id=part.beneficiary_merchant_id
      )
  )
)
BEGIN SELECT RAISE(ABORT, 'transaction referral settlement requires the exact complete route-role evidence set for every aggregate reward'); END;

-- Restore the reserve balance view before triggers that query it.
CREATE VIEW commission_referral_reserve_balances AS
SELECT
  cr.id AS reserve_id,
  cr.allocation_id,
  cr.amount_minor AS gross_minor,
  COALESCE((
    SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
    WHERE rc.reserve_id=cr.id
  ),0) AS consumed_minor,
  COALESCE((
    SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
    WHERE rc.reserve_id=cr.id
      AND NOT (
        (rc.destination_kind='referral_tree_reward' AND EXISTS (
          SELECT 1 FROM referral_tree_rewards d WHERE d.id=rc.destination_id
        ))
        OR (rc.destination_kind='transaction_referral_reward' AND EXISTS (
          SELECT 1 FROM transaction_referral_rewards d WHERE d.id=rc.destination_id
        ))
        OR (rc.destination_kind='budget_surplus' AND EXISTS (
          SELECT 1 FROM budget_surplus_entries d WHERE d.id=rc.destination_id
        ))
      )
  ),0) AS pending_minor
FROM commission_reserves cr
WHERE cr.bucket_key='referral';

-- Restore shared-pool and settlement guards after the reward table is rebuilt.
CREATE TRIGGER trg_referral_reserve_aggregate_share_cap_insert
BEFORE INSERT ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND COALESCE((
   SELECT SUM(r.amount_minor) FROM referral_tree_rewards r
   WHERE r.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((
   SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r
   WHERE r.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((
   SELECT SUM(cr.amount_minor) FROM commission_reserves cr
   WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral'
 ),0)
 + COALESCE((
   SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs
   WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'
 ),0)
 + NEW.amount_minor
 > COALESCE((
   SELECT a.referral_share_minor FROM commission_allocations a
   WHERE a.id=NEW.allocation_id
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER trg_referral_reserve_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id, bucket_key, amount_minor ON commission_reserves
WHEN NEW.bucket_key='referral'
 AND COALESCE((
   SELECT SUM(r.amount_minor) FROM referral_tree_rewards r
   WHERE r.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((
   SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r
   WHERE r.allocation_id=NEW.allocation_id
 ),0)
 + COALESCE((
   SELECT SUM(cr.amount_minor) FROM commission_reserves cr
   WHERE cr.allocation_id=NEW.allocation_id AND cr.bucket_key='referral' AND cr.id<>OLD.id
 ),0)
 + COALESCE((
   SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs
   WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'
 ),0)
 + NEW.amount_minor
 > COALESCE((
   SELECT a.referral_share_minor FROM commission_allocations a
   WHERE a.id=NEW.allocation_id
 ),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER trg_referral_tree_reward_aggregate_share_cap_insert
BEFORE INSERT ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='referral_tree_reward'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM referral_tree_rewards d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER trg_referral_tree_reward_aggregate_share_cap_update
BEFORE UPDATE OF allocation_id,amount_minor ON referral_tree_rewards
WHEN COALESCE((
  SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
  FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id AND r.id<>OLD.id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'referral rewards and reserves exceed the aggregate referral share');
END;

CREATE TRIGGER trg_budget_surplus_referral_cap
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='referral'
 AND COALESCE((
   SELECT SUM(b.gross_minor-b.consumed_minor+b.pending_minor)
   FROM commission_referral_reserve_balances b WHERE b.allocation_id=NEW.allocation_id
 ),0)
 - COALESCE((
   SELECT SUM(rc.amount_minor) FROM commission_reserve_reclassifications rc
   WHERE rc.allocation_id=NEW.allocation_id
     AND rc.destination_kind='budget_surplus'
     AND rc.destination_id=NEW.id
     AND NOT EXISTS (SELECT 1 FROM budget_surplus_entries d WHERE d.id=rc.destination_id)
 ),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM referral_tree_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(r.amount_minor) FROM transaction_referral_rewards r WHERE r.allocation_id=NEW.allocation_id),0)
 + COALESCE((SELECT SUM(bs.amount_minor) FROM budget_surplus_entries bs WHERE bs.allocation_id=NEW.allocation_id AND bs.bucket_key='referral'),0)
 + NEW.amount_minor
 > COALESCE((SELECT a.referral_share_minor FROM commission_allocations a WHERE a.id=NEW.allocation_id),-1)
BEGIN
  SELECT RAISE(ABORT, 'Budget Surplus referral amount exceeds unallocated referral share');
END;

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
