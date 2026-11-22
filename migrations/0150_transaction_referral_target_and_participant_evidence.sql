-- Owner-approved transaction-referral target semantics:
--   * the aggregate beneficiary row targets the direct receiver on the beneficiary's
--     first ordered outgoing hop;
--   * a terminal receiver with no outgoing hop has a NULL target;
--   * every source/receiver role is retained in an append-only evidence ledger.
--
-- Preserve historical scalar values before making the live target nullable. No
-- synthetic backfill is performed. The legacy archive is evidence only.

CREATE TABLE transaction_referral_reward_legacy_targets (
  reward_id TEXT PRIMARY KEY REFERENCES transaction_referral_rewards(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  beneficiary_merchant_id TEXT NOT NULL REFERENCES users(id),
  legacy_referred_to_merchant_id TEXT NOT NULL REFERENCES users(id),
  captured_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO transaction_referral_reward_legacy_targets
  (reward_id, allocation_id, beneficiary_merchant_id, legacy_referred_to_merchant_id)
SELECT id, allocation_id, beneficiary_merchant_id, referred_to_merchant_id
FROM transaction_referral_rewards;

CREATE TRIGGER trg_transaction_referral_reward_legacy_targets_immutable
BEFORE UPDATE ON transaction_referral_reward_legacy_targets
BEGIN
  SELECT RAISE(ABORT, 'legacy transaction-referral target evidence is immutable');
END;

CREATE TRIGGER trg_transaction_referral_reward_legacy_targets_no_delete
BEFORE DELETE ON transaction_referral_reward_legacy_targets
BEGIN
  SELECT RAISE(ABORT, 'legacy transaction-referral target evidence is append-only');
END;

-- The old target column is archived above. Drop only the two original guards
-- that explicitly reference it, then replace the column with a nullable target.
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_facts_immutable;
DROP TRIGGER IF EXISTS trg_transaction_referral_reward_distinct_merchants;

ALTER TABLE transaction_referral_rewards DROP COLUMN referred_to_merchant_id;
ALTER TABLE transaction_referral_rewards
  ADD COLUMN referred_to_merchant_id TEXT REFERENCES users(id);

CREATE TRIGGER trg_transaction_referral_reward_facts_immutable
BEFORE UPDATE OF allocation_id,order_id,beneficiary_merchant_id,referred_to_merchant_id,
  amount_minor,currency,rule_version,eligibility_snapshot,created_at
ON transaction_referral_rewards
BEGIN
  SELECT RAISE(ABORT, 'transaction referral reward facts are immutable');
END;

CREATE TRIGGER trg_transaction_referral_reward_distinct_merchants
BEFORE INSERT ON transaction_referral_rewards
WHEN NEW.referred_to_merchant_id IS NOT NULL
  AND NEW.beneficiary_merchant_id = NEW.referred_to_merchant_id
BEGIN
  SELECT RAISE(ABORT, 'transaction referral target must differ from beneficiary');
END;

-- The nullable scalar is a deterministic projection, never the complete role
-- evidence. For v2 rows it must equal the first ordered receiver on the
-- beneficiary's first outgoing hop; receiver-only terminal beneficiaries use NULL.
CREATE TRIGGER trg_transaction_referral_reward_target_matches_first_outgoing_hop
BEFORE INSERT ON transaction_referral_rewards
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id=NEW.allocation_id
    AND a.order_id=NEW.order_id
    AND a.rule_version='commission-split-v2-50-20-20-10'
)
AND (
  NOT EXISTS (
    SELECT 1
    FROM stockout_route_order_fulfillment_evidence e
    JOIN stockout_route_order_snapshots s
      ON s.id=e.snapshot_id AND s.order_id=e.order_id
    JOIN stockout_route_chains ch
      ON ch.id=s.chain_id
     AND ch.root_product_id=s.root_product_id
     AND ch.root_merchant_id=s.root_merchant_id
     AND ch.canonical_product_id=s.canonical_product_id
     AND ch.manufacturing_year=s.manufacturing_year
    JOIN orders o ON o.id=e.order_id
    JOIN commission_referral_settlements settlement
      ON settlement.allocation_id=e.allocation_id
     AND settlement.order_id=e.order_id
     AND settlement.status='preparing'
    WHERE e.allocation_id=NEW.allocation_id
      AND e.order_id=NEW.order_id
      AND o.status='fulfilled'
      AND s.hop_count BETWEEN 1 AND 3
      AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh
           WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id
             AND sh.chain_id=s.chain_id)=s.hop_count
  )
  OR NOT (NEW.referred_to_merchant_id IS (
    SELECT h.receiving_merchant_id
    FROM stockout_route_order_fulfillment_evidence e
    JOIN stockout_route_order_snapshots s
      ON s.id=e.snapshot_id AND s.order_id=e.order_id
    JOIN stockout_route_chains ch
      ON ch.id=s.chain_id
     AND ch.root_product_id=s.root_product_id
     AND ch.root_merchant_id=s.root_merchant_id
     AND ch.canonical_product_id=s.canonical_product_id
     AND ch.manufacturing_year=s.manufacturing_year
    JOIN orders o ON o.id=e.order_id
    JOIN commission_referral_settlements settlement
      ON settlement.allocation_id=e.allocation_id
     AND settlement.order_id=e.order_id
     AND settlement.status='preparing'
    JOIN stockout_route_order_snapshot_hops sh
      ON sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id
    JOIN stockout_route_hops h
      ON h.id=sh.hop_id AND h.chain_id=sh.chain_id AND h.sequence_no=sh.sequence_no
    WHERE e.allocation_id=NEW.allocation_id
      AND e.order_id=NEW.order_id
      AND o.status='fulfilled'
      AND s.hop_count BETWEEN 1 AND 3
      AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops all_hops
           WHERE all_hops.snapshot_id=s.id AND all_hops.order_id=s.order_id
             AND all_hops.chain_id=s.chain_id)=s.hop_count
      AND h.source_merchant_id=NEW.beneficiary_merchant_id
    ORDER BY sh.sequence_no ASC
    LIMIT 1
  ))
)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral target must be the first direct outgoing receiver or NULL for a terminal receiver');
END;

CREATE TABLE transaction_referral_reward_route_participants (
  id TEXT PRIMARY KEY,
  settlement_id TEXT NOT NULL REFERENCES commission_referral_settlements(id),
  reward_id TEXT NOT NULL REFERENCES transaction_referral_rewards(id),
  allocation_id TEXT NOT NULL REFERENCES commission_allocations(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  beneficiary_merchant_id TEXT NOT NULL REFERENCES users(id),
  chain_id TEXT NOT NULL REFERENCES stockout_route_chains(id),
  order_snapshot_id TEXT NOT NULL REFERENCES stockout_route_order_snapshots(id),
  hop_id TEXT NOT NULL REFERENCES stockout_route_hops(id),
  sequence_no INTEGER NOT NULL CHECK (sequence_no BETWEEN 1 AND 3),
  participant_role TEXT NOT NULL CHECK (participant_role IN ('source','receiver')),
  source_merchant_id TEXT NOT NULL REFERENCES users(id),
  receiving_merchant_id TEXT NOT NULL REFERENCES users(id),
  evidence_id TEXT NOT NULL,
  rule_version TEXT NOT NULL CHECK (rule_version='transaction-referral-direct-next-hop-v1'),
  participant_snapshot_json TEXT NOT NULL CHECK (
    json_valid(participant_snapshot_json)
    AND json_type(participant_snapshot_json)='object'
    AND json_extract(participant_snapshot_json,'$.schemaVersion')=1
    AND json_extract(participant_snapshot_json,'$.chainId')=chain_id
    AND json_extract(participant_snapshot_json,'$.orderSnapshotId')=order_snapshot_id
    AND json_extract(participant_snapshot_json,'$.hopId')=hop_id
    AND json_extract(participant_snapshot_json,'$.sequenceNo')=sequence_no
    AND json_extract(participant_snapshot_json,'$.beneficiaryMerchantId')=beneficiary_merchant_id
    AND json_extract(participant_snapshot_json,'$.participantRole')=participant_role
    AND json_extract(participant_snapshot_json,'$.sourceMerchantId')=source_merchant_id
    AND json_extract(participant_snapshot_json,'$.receivingMerchantId')=receiving_merchant_id
    AND json_extract(participant_snapshot_json,'$.evidenceId')=evidence_id
    AND json_extract(participant_snapshot_json,'$.ruleVersion')=rule_version
  ),
  participant_identity TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (source_merchant_id<>receiving_merchant_id),
  CHECK (
    (participant_role='source' AND beneficiary_merchant_id=source_merchant_id)
    OR
    (participant_role='receiver' AND beneficiary_merchant_id=receiving_merchant_id)
  ),
  CHECK (
    participant_identity=json_array(
      settlement_id,allocation_id,beneficiary_merchant_id,chain_id,order_snapshot_id,hop_id,participant_role
    )
    AND idempotency_key=participant_identity
  ),
  UNIQUE (reward_id,chain_id,order_snapshot_id,hop_id,beneficiary_merchant_id,participant_role)
);

CREATE INDEX idx_transaction_referral_route_participants_reward
  ON transaction_referral_reward_route_participants(settlement_id,reward_id,sequence_no);
CREATE INDEX idx_transaction_referral_route_participants_order
  ON transaction_referral_reward_route_participants(allocation_id,order_id,chain_id,sequence_no);

CREATE TRIGGER trg_transaction_referral_route_participant_source_guard
BEFORE INSERT ON transaction_referral_reward_route_participants
WHEN NOT EXISTS (
  SELECT 1
  FROM transaction_referral_rewards reward
  JOIN commission_allocations a ON a.id=reward.allocation_id
  JOIN orders o ON o.id=reward.order_id
  JOIN commission_referral_settlements settlement
    ON settlement.id=NEW.settlement_id
   AND settlement.allocation_id=a.id
   AND settlement.order_id=o.id
   AND settlement.status='preparing'
  JOIN stockout_route_order_fulfillment_evidence e
    ON e.allocation_id=a.id AND e.order_id=o.id
  JOIN stockout_route_order_snapshots s
    ON s.id=e.snapshot_id AND s.order_id=e.order_id AND s.chain_id=e.chain_id
  JOIN stockout_route_order_snapshot_hops sh
    ON sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id
  JOIN stockout_route_hops h
    ON h.id=sh.hop_id AND h.chain_id=sh.chain_id AND h.sequence_no=sh.sequence_no
  WHERE reward.id=NEW.reward_id
    AND reward.allocation_id=NEW.allocation_id
    AND reward.order_id=NEW.order_id
    AND reward.beneficiary_merchant_id=NEW.beneficiary_merchant_id
    AND reward.currency=a.currency
    AND NEW.rule_version='transaction-referral-direct-next-hop-v1'
    AND reward.status='held'
    AND a.rule_version='commission-split-v2-50-20-20-10'
    AND o.status='fulfilled'
    AND s.id=NEW.order_snapshot_id
    AND s.chain_id=NEW.chain_id
    AND h.id=NEW.hop_id
    AND sh.sequence_no=NEW.sequence_no
    AND e.id || ':' || h.id=NEW.evidence_id
    AND h.source_merchant_id=NEW.source_merchant_id
    AND h.receiving_merchant_id=NEW.receiving_merchant_id
    AND (
      (NEW.participant_role='source' AND NEW.beneficiary_merchant_id=h.source_merchant_id)
      OR
      (NEW.participant_role='receiver' AND NEW.beneficiary_merchant_id=h.receiving_merchant_id)
    )
)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral participant must match the exact fulfilled order snapshot hop and beneficiary role');
END;

CREATE TRIGGER trg_transaction_referral_route_participants_immutable
BEFORE UPDATE ON transaction_referral_reward_route_participants
BEGIN
  SELECT RAISE(ABORT, 'transaction referral route participant evidence is immutable');
END;

CREATE TRIGGER trg_transaction_referral_route_participants_no_delete
BEFORE DELETE ON transaction_referral_reward_route_participants
BEGIN
  SELECT RAISE(ABORT, 'transaction referral route participant evidence is append-only');
END;

-- Every aggregate reward must have the complete source/receiver role set for
-- that beneficiary in the exact immutable order snapshot before commit.
CREATE TRIGGER trg_commission_referral_settlement_route_participants_commit_guard
BEFORE UPDATE OF status ON commission_referral_settlements
WHEN OLD.status='preparing' AND NEW.status='committed'
AND EXISTS (
  SELECT 1
  FROM transaction_referral_rewards reward
  WHERE reward.allocation_id=NEW.allocation_id
    AND reward.order_id=NEW.order_id
    AND (
      NOT (reward.referred_to_merchant_id IS (
        SELECT h.receiving_merchant_id
        FROM stockout_route_order_fulfillment_evidence e
        JOIN stockout_route_order_snapshots s
          ON s.id=e.snapshot_id AND s.order_id=e.order_id
        JOIN stockout_route_order_snapshot_hops sh
          ON sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id
        JOIN stockout_route_hops h
          ON h.id=sh.hop_id AND h.chain_id=sh.chain_id AND h.sequence_no=sh.sequence_no
        WHERE e.allocation_id=reward.allocation_id
          AND e.order_id=reward.order_id
          AND h.source_merchant_id=reward.beneficiary_merchant_id
        ORDER BY sh.sequence_no ASC
        LIMIT 1
      ))
      OR NOT EXISTS (
        SELECT 1
        FROM stockout_route_order_fulfillment_evidence e
        JOIN stockout_route_order_snapshots s
          ON s.id=e.snapshot_id AND s.order_id=e.order_id
        JOIN stockout_route_order_snapshot_hops sh
          ON sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id
        JOIN stockout_route_hops h
          ON h.id=sh.hop_id AND h.chain_id=sh.chain_id AND h.sequence_no=sh.sequence_no
        WHERE e.allocation_id=reward.allocation_id
          AND e.order_id=reward.order_id
          AND (h.source_merchant_id=reward.beneficiary_merchant_id
            OR h.receiving_merchant_id=reward.beneficiary_merchant_id)
      )
      OR EXISTS (
        SELECT 1
        FROM stockout_route_order_fulfillment_evidence e
        JOIN stockout_route_order_snapshots s
          ON s.id=e.snapshot_id AND s.order_id=e.order_id
        JOIN stockout_route_order_snapshot_hops sh
          ON sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id
        JOIN stockout_route_hops h
          ON h.id=sh.hop_id AND h.chain_id=sh.chain_id AND h.sequence_no=sh.sequence_no
        WHERE e.allocation_id=reward.allocation_id
          AND e.order_id=reward.order_id
          AND (h.source_merchant_id=reward.beneficiary_merchant_id
            OR h.receiving_merchant_id=reward.beneficiary_merchant_id)
          AND NOT EXISTS (
            SELECT 1 FROM transaction_referral_reward_route_participants p
            WHERE p.reward_id=reward.id
              AND p.settlement_id=NEW.id
              AND p.allocation_id=reward.allocation_id
              AND p.order_id=reward.order_id
              AND p.chain_id=s.chain_id
              AND p.order_snapshot_id=s.id
              AND p.hop_id=h.id
              AND p.sequence_no=sh.sequence_no
              AND p.beneficiary_merchant_id=reward.beneficiary_merchant_id
              AND p.source_merchant_id=h.source_merchant_id
              AND p.receiving_merchant_id=h.receiving_merchant_id
              AND p.evidence_id=e.id || ':' || h.id
              AND p.participant_role=CASE
                WHEN h.source_merchant_id=reward.beneficiary_merchant_id THEN 'source'
                ELSE 'receiver'
              END
          )
      )
      OR EXISTS (
        SELECT 1
        FROM transaction_referral_reward_route_participants p
        WHERE p.reward_id=reward.id
          AND p.settlement_id=NEW.id
          AND NOT EXISTS (
            SELECT 1
            FROM stockout_route_order_fulfillment_evidence e
            JOIN stockout_route_order_snapshots s
              ON s.id=e.snapshot_id AND s.order_id=e.order_id
            JOIN stockout_route_order_snapshot_hops sh
              ON sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id
            JOIN stockout_route_hops h
              ON h.id=sh.hop_id AND h.chain_id=sh.chain_id AND h.sequence_no=sh.sequence_no
            WHERE e.allocation_id=reward.allocation_id
              AND e.order_id=reward.order_id
              AND s.id=p.order_snapshot_id
              AND s.chain_id=p.chain_id
              AND h.id=p.hop_id
              AND sh.sequence_no=p.sequence_no
              AND e.id || ':' || h.id=p.evidence_id
              AND p.beneficiary_merchant_id=reward.beneficiary_merchant_id
              AND (
                (p.participant_role='source' AND h.source_merchant_id=p.beneficiary_merchant_id)
                OR
                (p.participant_role='receiver' AND h.receiving_merchant_id=p.beneficiary_merchant_id)
              )
          )
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'transaction referral settlement requires exact route participant roles and first outgoing target');
END;
