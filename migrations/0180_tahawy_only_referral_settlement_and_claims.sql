-- Extend the same append-only TAHAWY aggregation book to verified V3 settlement
-- reward lines. The source line itself remains immutable and its V3 referral reserve
-- remains held; this migration creates no payout, issuance, or cash-settlement path.

-- Drop cross-table triggers before renaming the book so SQLite cannot retarget their
-- SQL bodies to the temporary legacy table name.
DROP TRIGGER IF EXISTS trg_referral_reward_no_release_after_tahawy_aggregation;
DROP TRIGGER IF EXISTS trg_association_reward_no_release_after_tahawy_aggregation;
DROP TRIGGER IF EXISTS trg_referral_tahawy_claim_requires_compensation;
DROP TRIGGER IF EXISTS trg_association_tahawy_claim_requires_compensation;
-- These cross-table reserve locks were added after 0171. They must also be
-- detached before the second aggregation-book rebuild, then restored against
-- the final table name below.
DROP TRIGGER IF EXISTS trg_tahawy_v3_aggregation_locks_referral_reserve_update;
DROP TRIGGER IF EXISTS trg_tahawy_v3_aggregation_locks_referral_reserve_delete;

ALTER TABLE tahawy_aggregation_book_entries
  RENAME TO tahawy_aggregation_book_entries_legacy_0171;

CREATE TABLE tahawy_aggregation_book_entries_new (
  id TEXT PRIMARY KEY,
  account_user_id TEXT NOT NULL REFERENCES users(id),
  entry_kind TEXT NOT NULL CHECK (entry_kind IN ('claim','reversal')),
  route_choice TEXT NOT NULL CHECK (route_choice IN ('swenetr_threshold','direct_live_currency')),
  source_entitlement_type TEXT NOT NULL CHECK (source_entitlement_type IN (
    'association_reward_tahawy',
    'referral_tree_reward',
    'referral_v3_settlement_line',
    'referral_v3_tahawy_only_settlement_line'
  )),
  source_entitlement_id TEXT NOT NULL CHECK (length(trim(source_entitlement_id)) > 0),
  amount_tahawy TEXT NOT NULL CHECK (
    length(amount_tahawy) > 0 AND amount_tahawy NOT GLOB '*[^0-9]*'
    AND amount_tahawy NOT GLOB '0*'
  ),
  source_amount_minor TEXT CHECK (
    source_amount_minor IS NULL OR source_amount_minor = '0' OR
    (length(source_amount_minor) > 0 AND source_amount_minor NOT GLOB '*[^0-9]*'
      AND source_amount_minor NOT GLOB '0*')
  ),
  source_currency TEXT NOT NULL CHECK (
    length(source_currency) = 3 AND source_currency GLOB '[A-Z][A-Z][A-Z]'
  ),
  source_minor_digits INTEGER NOT NULL CHECK (source_minor_digits BETWEEN 0 AND 4),
  source_fx_snapshot_id TEXT REFERENCES exchange_rate_snapshots(id),
  source_fx_rule_version TEXT,
  source_fx_rate_source TEXT,
  source_fx_effective_at TEXT,
  source_fx_context TEXT,
  choice_confirmed_at TEXT NOT NULL,
  choice_policy_version TEXT NOT NULL CHECK (length(trim(choice_policy_version)) > 0),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  compensates_entry_id TEXT REFERENCES tahawy_aggregation_book_entries_new(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (source_fx_snapshot_id IS NULL AND source_fx_rule_version IS NULL
      AND source_fx_rate_source IS NULL AND source_fx_effective_at IS NULL
      AND source_fx_context IS NULL)
    OR
    (source_fx_snapshot_id IS NOT NULL AND length(trim(source_fx_rule_version)) > 0
      AND length(trim(source_fx_rate_source)) > 0
      AND length(trim(source_fx_effective_at)) > 0
      AND length(trim(source_fx_context)) > 0)
  ),
  CHECK (
    (entry_kind = 'claim' AND compensates_entry_id IS NULL)
    OR
    (entry_kind = 'reversal' AND compensates_entry_id IS NOT NULL)
  )
);

-- Preserve every historical row exactly. Claims are copied before reversals to
-- satisfy the self-referencing compensates_entry_id foreign key.
INSERT INTO tahawy_aggregation_book_entries_new (
  id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
  amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
  source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
  source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,
  compensates_entry_id,created_at
)
SELECT id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
  amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
  source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
  source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,
  compensates_entry_id,created_at
FROM tahawy_aggregation_book_entries_legacy_0171
WHERE entry_kind='claim';

INSERT INTO tahawy_aggregation_book_entries_new (
  id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
  amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
  source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
  source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,
  compensates_entry_id,created_at
)
SELECT id,account_user_id,entry_kind,route_choice,source_entitlement_type,source_entitlement_id,
  amount_tahawy,source_amount_minor,source_currency,source_minor_digits,
  source_fx_snapshot_id,source_fx_rule_version,source_fx_rate_source,source_fx_effective_at,
  source_fx_context,choice_confirmed_at,choice_policy_version,idempotency_key,
  compensates_entry_id,created_at
FROM tahawy_aggregation_book_entries_legacy_0171
WHERE entry_kind='reversal';

DROP TABLE tahawy_aggregation_book_entries_legacy_0171;
ALTER TABLE tahawy_aggregation_book_entries_new
  RENAME TO tahawy_aggregation_book_entries;

CREATE UNIQUE INDEX uq_tahawy_aggregation_source_claim
  ON tahawy_aggregation_book_entries(source_entitlement_type,source_entitlement_id)
  WHERE entry_kind='claim';
CREATE UNIQUE INDEX uq_tahawy_aggregation_single_reversal
  ON tahawy_aggregation_book_entries(compensates_entry_id)
  WHERE entry_kind='reversal';
CREATE INDEX idx_tahawy_aggregation_account_created
  ON tahawy_aggregation_book_entries(account_user_id,created_at,id);
CREATE INDEX idx_tahawy_aggregation_route_created
  ON tahawy_aggregation_book_entries(route_choice,created_at);

CREATE TRIGGER trg_tahawy_aggregation_reversal_matches_claim
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='reversal'
 AND NOT EXISTS (
   SELECT 1 FROM tahawy_aggregation_book_entries original
   WHERE original.id=NEW.compensates_entry_id
     AND original.entry_kind='claim'
     AND original.account_user_id=NEW.account_user_id
     AND original.route_choice=NEW.route_choice
     AND original.source_entitlement_type=NEW.source_entitlement_type
     AND original.source_entitlement_id=NEW.source_entitlement_id
     AND original.amount_tahawy=NEW.amount_tahawy
     AND original.source_amount_minor IS NEW.source_amount_minor
     AND original.source_currency=NEW.source_currency
     AND original.source_minor_digits=NEW.source_minor_digits
     AND original.source_fx_snapshot_id IS NEW.source_fx_snapshot_id
     AND original.source_fx_rule_version IS NEW.source_fx_rule_version
     AND original.source_fx_rate_source IS NEW.source_fx_rate_source
     AND original.source_fx_effective_at IS NEW.source_fx_effective_at
     AND original.source_fx_context IS NEW.source_fx_context
     AND original.choice_policy_version=NEW.choice_policy_version
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation reversal must exactly compensate its original claim'); END;

CREATE TRIGGER trg_tahawy_aggregation_facts_immutable
BEFORE UPDATE ON tahawy_aggregation_book_entries
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation book entries are immutable; use compensating entries'); END;

CREATE TRIGGER trg_tahawy_aggregation_no_delete
BEFORE DELETE ON tahawy_aggregation_book_entries
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation book entries cannot be deleted'); END;

CREATE TRIGGER trg_tahawy_aggregation_fx_snapshot_consistency
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.source_fx_snapshot_id IS NOT NULL
 AND NOT EXISTS (
   SELECT 1 FROM exchange_rate_snapshots fx
   WHERE fx.id=NEW.source_fx_snapshot_id
     AND fx.source_currency=NEW.source_currency
     AND fx.rate_source=NEW.source_fx_rate_source
     AND fx.effective_at=NEW.source_fx_effective_at
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation FX evidence must match its source currency and snapshot metadata'); END;

-- Ownership, exact amount and currency are derived from the immutable V3 reward
-- line, its committed settlement, the fulfilled order and the held referral reserve.
CREATE TRIGGER trg_tahawy_aggregation_claim_source_owner_amount
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND NOT (
   (
     NEW.source_entitlement_type='referral_tree_reward'
     AND EXISTS (
       SELECT 1 FROM referral_tree_rewards r
       WHERE r.id=NEW.source_entitlement_id
         AND r.beneficiary_user_id=NEW.account_user_id
         AND r.amount_tahawy=NEW.amount_tahawy
         AND r.currency=NEW.source_currency
         AND (NEW.source_amount_minor IS NULL OR NEW.source_amount_minor=CAST(r.amount_minor AS TEXT))
     )
   )
   OR
   (
     NEW.source_entitlement_type='association_reward_tahawy'
     AND EXISTS (
       SELECT 1 FROM association_reward_tahawy r
       WHERE r.id=NEW.source_entitlement_id
         AND r.merchant_id=NEW.account_user_id
         AND r.amount_tahawy=NEW.amount_tahawy
         AND r.currency=NEW.source_currency
     )
   )
   OR
   (
     NEW.source_entitlement_type='referral_v3_settlement_line'
     AND EXISTS (
       SELECT 1
       FROM commission_referral_v3_settlement_lines l
       JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
       JOIN commission_reserves r ON r.id=s.reserve_id AND r.allocation_id=s.allocation_id
       JOIN orders o ON o.id=s.order_id
       WHERE l.id=NEW.source_entitlement_id
         AND l.recipient_id=NEW.account_user_id
         AND l.disposition='reward'
         AND l.subpath IN ('vertical_merchant','vertical_customer','horizontal_merchant')
         AND l.amount_tahawy=NEW.amount_tahawy
         AND CAST(l.amount_minor AS TEXT)=NEW.source_amount_minor
         AND s.currency=NEW.source_currency
         AND s.status='committed'
         AND r.bucket_key='referral' AND r.reason='held_for_review' AND r.status='reserved'
         AND o.status='fulfilled'
     )
   )

   OR (
     NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
     AND EXISTS (
       SELECT 1
       FROM commission_referral_v3_tahawy_only_settlement_lines l
       JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id
       JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id
       JOIN commission_referral_v3_tahawy_hold_lines hl
         ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism
       JOIN orders o ON o.id=s.order_id
       WHERE l.id=NEW.source_entitlement_id AND l.recipient_id=NEW.account_user_id
         AND l.disposition='reward' AND l.amount_tahawy=NEW.amount_tahawy
         AND NEW.source_amount_minor='0' AND s.currency=NEW.source_currency
         AND s.status='committed' AND h.status='held' AND o.status='fulfilled'
         AND h.allocation_id=s.allocation_id AND h.order_id=s.order_id
         AND h.enrollment_id=s.enrollment_id AND h.evidence_snapshot_id=s.evidence_snapshot_id
         AND h.vertical_source_pool_tahawy=s.vertical_source_pool_tahawy
         AND h.horizontal_source_pool_tahawy=s.horizontal_source_pool_tahawy
         AND hl.amount_tahawy=CASE l.source_mechanism
           WHEN 'vertical' THEN h.vertical_source_pool_tahawy ELSE h.horizontal_source_pool_tahawy END
     )
   )

 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation claim must match an existing beneficiary-owned source entitlement'); END;

CREATE TRIGGER trg_tahawy_aggregation_source_not_terminal
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND (
   (
     NEW.source_entitlement_type='referral_tree_reward'
     AND EXISTS (SELECT 1 FROM referral_tree_rewards r WHERE r.id=NEW.source_entitlement_id AND r.status IN ('cancelled','reversed'))
   )
   OR
   (
     NEW.source_entitlement_type='association_reward_tahawy'
     AND EXISTS (SELECT 1 FROM association_reward_tahawy r WHERE r.id=NEW.source_entitlement_id AND r.status='reversed')
   )
   OR
   (
     NEW.source_entitlement_type='referral_v3_settlement_line'
     AND NOT EXISTS (
       SELECT 1 FROM commission_referral_v3_settlement_lines l
       JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
       JOIN commission_reserves r ON r.id=s.reserve_id
       WHERE l.id=NEW.source_entitlement_id AND l.disposition='reward'
         AND s.status='committed' AND r.status='reserved'
     )
   )
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation cannot claim a cancelled, reversed, or non-reserved source entitlement'); END;

CREATE TRIGGER trg_tahawy_aggregation_claim_requires_held_source
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND (
   EXISTS (
     SELECT 1 FROM referral_tree_rewards r
     WHERE NEW.source_entitlement_type='referral_tree_reward'
       AND r.id=NEW.source_entitlement_id
       AND r.beneficiary_user_id=NEW.account_user_id
       AND r.status NOT IN ('held','cancelled','reversed')
   )
   OR EXISTS (
     SELECT 1 FROM association_reward_tahawy r
     WHERE NEW.source_entitlement_type='association_reward_tahawy'
       AND r.id=NEW.source_entitlement_id
       AND r.merchant_id=NEW.account_user_id
       AND r.status NOT IN ('held','reversed')
   )
   OR (
     NEW.source_entitlement_type='referral_v3_settlement_line'
     AND NOT EXISTS (
       SELECT 1 FROM commission_referral_v3_settlement_lines l
       JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
       JOIN commission_reserves r ON r.id=s.reserve_id AND r.allocation_id=s.allocation_id
       WHERE l.id=NEW.source_entitlement_id AND l.recipient_id=NEW.account_user_id
         AND l.disposition='reward' AND s.status='committed'
         AND r.bucket_key='referral' AND r.reason='held_for_review' AND r.status='reserved'
     )
   )

   OR (
     NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
     AND NOT EXISTS (
       SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l
       JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id
       JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id
       JOIN commission_referral_v3_tahawy_hold_lines hl
         ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism
       WHERE l.id=NEW.source_entitlement_id AND l.recipient_id=NEW.account_user_id
         AND l.disposition='reward' AND l.amount_tahawy=NEW.amount_tahawy
         AND s.status='committed' AND h.status='held'
         AND hl.amount_tahawy=CASE l.source_mechanism
           WHEN 'vertical' THEN h.vertical_source_pool_tahawy ELSE h.horizontal_source_pool_tahawy END
     )
   )

 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation claim requires a held source entitlement'); END;

CREATE TRIGGER trg_referral_reward_no_release_after_tahawy_aggregation
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN NEW.status IN ('eligible','payable','paid')
 AND EXISTS (
   SELECT 1 FROM tahawy_aggregation_book_entries b
   WHERE b.entry_kind='claim' AND b.source_entitlement_type='referral_tree_reward'
     AND b.source_entitlement_id=OLD.id
 )
BEGIN SELECT RAISE(ABORT,'referral reward is reserved in TAHAWY aggregation book'); END;

CREATE TRIGGER trg_association_reward_no_release_after_tahawy_aggregation
BEFORE UPDATE OF status ON association_reward_tahawy
WHEN NEW.status IN ('eligible','payable','paid')
 AND EXISTS (
   SELECT 1 FROM tahawy_aggregation_book_entries b
   WHERE b.entry_kind='claim' AND b.source_entitlement_type='association_reward_tahawy'
     AND b.source_entitlement_id=OLD.id
 )
BEGIN SELECT RAISE(ABORT,'Association reward is reserved in TAHAWY aggregation book'); END;

CREATE TRIGGER trg_tahawy_aggregation_claim_requires_fulfilled_order
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND NOT (
   EXISTS (
     SELECT 1 FROM orders o
     JOIN referral_tree_rewards r ON NEW.source_entitlement_type='referral_tree_reward'
       AND r.id=NEW.source_entitlement_id AND r.order_id=o.id
     WHERE o.status='fulfilled'
   )
   OR EXISTS (
     SELECT 1 FROM orders o
     JOIN association_reward_tahawy r ON NEW.source_entitlement_type='association_reward_tahawy'
       AND r.id=NEW.source_entitlement_id AND r.order_id=o.id
     WHERE o.status='fulfilled'
   )
   OR EXISTS (
     SELECT 1 FROM orders o
     JOIN commission_referral_v3_settlements s ON s.order_id=o.id
     JOIN commission_referral_v3_settlement_lines l ON l.settlement_id=s.id
     WHERE NEW.source_entitlement_type='referral_v3_settlement_line'
       AND l.id=NEW.source_entitlement_id AND l.disposition='reward'
       AND s.status='committed' AND o.status='fulfilled'
   )

   OR EXISTS (
     SELECT 1 FROM orders o
     JOIN commission_referral_v3_tahawy_only_settlements s ON s.order_id=o.id
     JOIN commission_referral_v3_tahawy_only_settlement_lines l ON l.settlement_id=s.id
     WHERE NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
       AND l.id=NEW.source_entitlement_id AND l.disposition='reward'
       AND s.status='committed' AND o.status='fulfilled'
   )

 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation claim requires a fulfilled source order'); END;

CREATE TRIGGER trg_tahawy_aggregation_claim_requires_source_amount
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND (
   NEW.source_amount_minor IS NULL
   OR NOT (
     (
       NEW.source_entitlement_type='referral_tree_reward'
       AND EXISTS (
         SELECT 1 FROM referral_tree_rewards r
         WHERE r.id=NEW.source_entitlement_id
           AND CAST(r.amount_minor AS TEXT)=NEW.source_amount_minor
           AND r.currency=NEW.source_currency
       )
     )
     OR
     (
       NEW.source_entitlement_type='association_reward_tahawy'
       AND EXISTS (
         SELECT 1 FROM association_reward_tahawy r
         JOIN association_pool_rewards p
           ON p.allocation_id=r.allocation_id AND p.order_id=r.order_id
          AND p.merchant_id=r.merchant_id AND p.currency=r.currency
         WHERE r.id=NEW.source_entitlement_id
           AND CAST(p.amount_minor AS TEXT)=NEW.source_amount_minor
           AND p.currency=NEW.source_currency
       )
     )
     OR
     (
       NEW.source_entitlement_type='referral_v3_settlement_line'
       AND EXISTS (
         SELECT 1 FROM commission_referral_v3_settlement_lines l
         JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
         WHERE l.id=NEW.source_entitlement_id
           AND l.disposition='reward'
           AND CAST(l.amount_minor AS TEXT)=NEW.source_amount_minor
           AND l.amount_tahawy=NEW.amount_tahawy
           AND s.currency=NEW.source_currency
       )
     )

     OR (
       NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
       AND NEW.source_amount_minor='0'
       AND EXISTS (
         SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l
         JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id
         WHERE l.id=NEW.source_entitlement_id AND l.disposition='reward'
           AND l.amount_tahawy=NEW.amount_tahawy AND s.currency=NEW.source_currency
           AND s.status='committed'
       )
     )

   )
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation claim must preserve its exact source minor amount and currency'); END;

CREATE TRIGGER trg_tahawy_aggregation_new_claim_no_fx
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND (
   NEW.source_fx_snapshot_id IS NOT NULL OR NEW.source_fx_rule_version IS NOT NULL
   OR NEW.source_fx_rate_source IS NOT NULL OR NEW.source_fx_effective_at IS NOT NULL
   OR NEW.source_fx_context IS NOT NULL
 )
BEGIN SELECT RAISE(ABORT,'new TAHAWY aggregation claims cannot use FX evidence; preserve the source currency without conversion'); END;

CREATE TRIGGER trg_tahawy_aggregation_new_claim_egp_precision_only
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND (NEW.source_currency IS NOT 'EGP' OR NEW.source_minor_digits IS NOT 2)
BEGIN SELECT RAISE(ABORT,'new TAHAWY aggregation claims require EGP source currency and two minor digits'); END;

CREATE TRIGGER trg_referral_tahawy_claim_requires_compensation
BEFORE UPDATE OF status ON referral_tree_rewards
WHEN NEW.status IN ('cancelled','reversed') AND OLD.status IS NOT NEW.status
 AND EXISTS (
   SELECT 1 FROM tahawy_aggregation_book_entries claim
   WHERE claim.entry_kind='claim' AND claim.source_entitlement_type='referral_tree_reward'
     AND claim.source_entitlement_id=OLD.id
     AND NOT EXISTS (
       SELECT 1 FROM tahawy_aggregation_book_entries reversal
       WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=claim.id
     )
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation claim requires a compensating reversal before source cancellation or reversal'); END;

CREATE TRIGGER trg_association_tahawy_claim_requires_compensation
BEFORE UPDATE OF status ON association_reward_tahawy
WHEN NEW.status='reversed' AND OLD.status IS NOT NEW.status
 AND EXISTS (
   SELECT 1 FROM tahawy_aggregation_book_entries claim
   WHERE claim.entry_kind='claim' AND claim.source_entitlement_type='association_reward_tahawy'
     AND claim.source_entitlement_id=OLD.id
     AND NOT EXISTS (
       SELECT 1 FROM tahawy_aggregation_book_entries reversal
       WHERE reversal.entry_kind='reversal' AND reversal.compensates_entry_id=claim.id
     )
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY aggregation claim requires a compensating reversal before source reversal'); END;


-- A compensating reversal must preserve the original choice-confirmation
-- timestamp as well as the claim's amounts, route, source and policy evidence.
DROP TRIGGER IF EXISTS trg_tahawy_aggregation_reversal_matches_claim;

CREATE TRIGGER trg_tahawy_aggregation_reversal_matches_claim
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='reversal'
 AND NOT EXISTS (
   SELECT 1 FROM tahawy_aggregation_book_entries original
   WHERE original.id=NEW.compensates_entry_id
     AND original.entry_kind='claim'
     AND original.account_user_id=NEW.account_user_id
     AND original.route_choice=NEW.route_choice
     AND original.source_entitlement_type=NEW.source_entitlement_type
     AND original.source_entitlement_id=NEW.source_entitlement_id
     AND original.amount_tahawy=NEW.amount_tahawy
     AND original.source_amount_minor IS NEW.source_amount_minor
     AND original.source_currency=NEW.source_currency
     AND original.source_minor_digits=NEW.source_minor_digits
     AND original.source_fx_snapshot_id IS NEW.source_fx_snapshot_id
     AND original.source_fx_rule_version IS NEW.source_fx_rule_version
     AND original.source_fx_rate_source IS NEW.source_fx_rate_source
     AND original.source_fx_effective_at IS NEW.source_fx_effective_at
     AND original.source_fx_context IS NEW.source_fx_context
     AND original.choice_confirmed_at IS NEW.choice_confirmed_at
     AND original.choice_policy_version=NEW.choice_policy_version
 )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY aggregation reversal must exactly compensate its original claim');
END;


-- A V3 TAHAWY claim must be backed by the independent TAHAWY hold as well
-- as the still-held cash reserve. The source line -> settlement -> hold chain is
-- immutable; reversals must continue to compensate the exact original claim.
DROP TRIGGER IF EXISTS trg_tahawy_v3_aggregation_reserve_conservation;

CREATE TRIGGER trg_tahawy_v3_aggregation_locks_referral_reserve_update
BEFORE UPDATE OF status,amount_minor,bucket_key,reason,allocation_id ON commission_reserves
WHEN EXISTS (
  SELECT 1
  FROM commission_referral_v3_settlements s
  JOIN commission_referral_v3_settlement_lines l ON l.settlement_id=s.id
  JOIN tahawy_aggregation_book_entries b
    ON b.source_entitlement_type='referral_v3_settlement_line'
   AND b.source_entitlement_id=l.id
   AND b.entry_kind='claim'
  WHERE s.reserve_id=OLD.id
)
AND (
  NEW.status IS NOT 'reserved'
  OR NEW.bucket_key IS NOT 'referral'
  OR NEW.reason IS NOT 'held_for_review'
  OR NEW.allocation_id IS NOT OLD.allocation_id
  OR NEW.amount_minor IS NOT (
    SELECT s.vertical_source_pool_minor+s.horizontal_source_pool_minor
    FROM commission_referral_v3_settlements s
    WHERE s.reserve_id=OLD.id
  )
)
BEGIN
  SELECT RAISE(ABORT,'V3 referral reserve is locked by a TAHAWY aggregation claim; use a reviewed compensating workflow');
END;

CREATE TRIGGER trg_tahawy_v3_aggregation_locks_referral_reserve_delete
BEFORE DELETE ON commission_reserves
WHEN EXISTS (
  SELECT 1
  FROM commission_referral_v3_settlements s
  JOIN commission_referral_v3_settlement_lines l ON l.settlement_id=s.id
  JOIN tahawy_aggregation_book_entries b
    ON b.source_entitlement_type='referral_v3_settlement_line'
   AND b.source_entitlement_id=l.id
   AND b.entry_kind='claim'
  WHERE s.reserve_id=OLD.id
)
BEGIN
  SELECT RAISE(ABORT,'V3 referral reserve is locked by a TAHAWY aggregation claim and cannot be deleted');
END;

CREATE TRIGGER trg_tahawy_v3_aggregation_reserve_conservation
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND NEW.source_entitlement_type='referral_v3_settlement_line'
 AND NOT EXISTS (
   SELECT 1
   FROM commission_referral_v3_settlement_lines l
   JOIN commission_referral_v3_settlements s ON s.id=l.settlement_id
   JOIN commission_reserves r
     ON r.id=s.reserve_id
    AND r.allocation_id=s.allocation_id
    AND r.bucket_key='referral'
    AND r.reason='held_for_review'
    AND r.status='reserved'
    AND r.amount_minor=s.vertical_source_pool_minor+s.horizontal_source_pool_minor
   JOIN commission_referral_v3_tahawy_holds h
     ON h.id=s.tahawy_hold_id
    AND h.status='held'
    AND h.enrollment_id=s.enrollment_id
    AND h.evidence_snapshot_id=s.evidence_snapshot_id
    AND h.allocation_id=s.allocation_id
    AND h.order_id=s.order_id
    AND h.policy_version=s.policy_version
    AND h.vertical_source_pool_tahawy=s.vertical_source_pool_tahawy
    AND h.horizontal_source_pool_tahawy=s.horizontal_source_pool_tahawy
   JOIN commission_referral_v3_tahawy_hold_lines hl
     ON hl.hold_id=h.id
    AND hl.source_mechanism=l.source_mechanism_tahawy
    AND hl.amount_tahawy=CASE l.source_mechanism_tahawy
      WHEN 'vertical' THEN h.vertical_source_pool_tahawy
      ELSE h.horizontal_source_pool_tahawy
    END
   WHERE l.id=NEW.source_entitlement_id
     AND l.disposition='reward'
     AND l.recipient_id=NEW.account_user_id
     AND l.amount_tahawy=NEW.amount_tahawy
     AND CAST(l.amount_minor AS TEXT)=NEW.source_amount_minor
     AND s.currency=NEW.source_currency
     AND s.status='committed'
 )
BEGIN
  SELECT RAISE(ABORT,'V3 TAHAWY aggregation requires the exact held TAHAWY source pool and its conserved referral cash reserve');
END;

-- Dedicated cashless V3 TAHAWY settlement. No commission_reserves row is created.
CREATE TABLE commission_referral_v3_tahawy_only_settlements (
 id TEXT PRIMARY KEY,
 hold_id TEXT NOT NULL UNIQUE REFERENCES commission_referral_v3_tahawy_holds(id),
 enrollment_id TEXT NOT NULL UNIQUE REFERENCES commission_referral_v3_policy_enrollments(id),
 evidence_snapshot_id TEXT NOT NULL UNIQUE REFERENCES commission_referral_v3_evidence_snapshots(id),
 allocation_id TEXT NOT NULL UNIQUE REFERENCES commission_allocations(id),
 order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 policy_version TEXT NOT NULL CHECK(policy_version='referral-channel-v3-sole-available-mechanism-transfer'),
 currency TEXT NOT NULL CHECK(length(currency)=3 AND currency GLOB '[A-Z][A-Z][A-Z]'),
 vertical_source_pool_tahawy TEXT NOT NULL CHECK(length(vertical_source_pool_tahawy)>0
   AND vertical_source_pool_tahawy NOT GLOB '*[^0-9]*'
   AND (vertical_source_pool_tahawy='0' OR substr(vertical_source_pool_tahawy,1,1)<>'0')),
 horizontal_source_pool_tahawy TEXT NOT NULL CHECK(length(horizontal_source_pool_tahawy)>0
   AND horizontal_source_pool_tahawy NOT GLOB '*[^0-9]*'
   AND (horizontal_source_pool_tahawy='0' OR substr(horizontal_source_pool_tahawy,1,1)<>'0')),
 plan_json TEXT NOT NULL,
 plan_sha256 TEXT NOT NULL CHECK(length(plan_sha256)=64 AND plan_sha256 NOT GLOB '*[^0-9a-f]*'),
 idempotency_key TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing','committed')),
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 committed_at TEXT,
 CHECK(vertical_source_pool_tahawy<>'0' OR horizontal_source_pool_tahawy<>'0')
);

CREATE TABLE commission_referral_v3_tahawy_only_pool_transfers (
 id TEXT PRIMARY KEY,
 settlement_id TEXT NOT NULL REFERENCES commission_referral_v3_tahawy_only_settlements(id),
 source_mechanism TEXT NOT NULL CHECK(source_mechanism IN ('vertical','horizontal')),
 destination_mechanism TEXT NOT NULL CHECK(destination_mechanism IN ('vertical','horizontal') AND destination_mechanism<>source_mechanism),
 amount_tahawy TEXT NOT NULL CHECK(length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*'
   AND (amount_tahawy='0' OR substr(amount_tahawy,1,1)<>'0') AND amount_tahawy<>'0'),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 UNIQUE(settlement_id,source_mechanism),
 CHECK(idempotency_key='referral-v3-tahawy-only-transfer:' || settlement_id || ':' || source_mechanism)
);

CREATE TABLE commission_referral_v3_tahawy_only_settlement_lines (
 id TEXT PRIMARY KEY,
 settlement_id TEXT NOT NULL REFERENCES commission_referral_v3_tahawy_only_settlements(id),
 source_mechanism TEXT NOT NULL CHECK(source_mechanism IN ('vertical','horizontal')),
 effective_mechanism TEXT NOT NULL CHECK(effective_mechanism IN ('vertical','horizontal')),
 subpath TEXT CHECK(subpath IN ('vertical_merchant','vertical_customer','horizontal_merchant') OR subpath IS NULL),
 recipient_id TEXT REFERENCES users(id),
 disposition TEXT NOT NULL CHECK(disposition IN ('reward','budget_surplus','held')),
 disposition_reason TEXT NOT NULL CHECK(disposition_reason IN ('eligible_beneficiary','verified_absent','fractional_remainder','evidence_unverified')),
 amount_tahawy TEXT NOT NULL CHECK(length(amount_tahawy)>0 AND amount_tahawy NOT GLOB '*[^0-9]*'
   AND (amount_tahawy='0' OR substr(amount_tahawy,1,1)<>'0') AND amount_tahawy<>'0'),
 depth_from_root INTEGER CHECK(depth_from_root IS NULL OR depth_from_root BETWEEN 0 AND 64),
 idempotency_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 UNIQUE(settlement_id,idempotency_key),
 CHECK((disposition='reward' AND disposition_reason='eligible_beneficiary' AND recipient_id IS NOT NULL)
   OR (disposition='held' AND disposition_reason='evidence_unverified' AND recipient_id IS NULL)
   OR (disposition='budget_surplus' AND disposition_reason IN ('verified_absent','fractional_remainder') AND recipient_id IS NULL)),
 CHECK((effective_mechanism='vertical' AND subpath IN ('vertical_merchant','vertical_customer'))
   OR (effective_mechanism='horizontal' AND subpath='horizontal_merchant')
   OR (subpath IS NULL AND disposition IN ('budget_surplus','held'))),
 CHECK((effective_mechanism='vertical'
     AND ((depth_from_root IS NOT NULL AND subpath IN ('vertical_merchant','vertical_customer'))
       OR (depth_from_root IS NULL AND subpath IS NULL AND disposition IN ('budget_surplus','held'))))
   OR (effective_mechanism='horizontal' AND depth_from_root IS NULL))
);

CREATE INDEX idx_referral_v3_tahawy_only_lines_settlement
 ON commission_referral_v3_tahawy_only_settlement_lines(settlement_id,source_mechanism,effective_mechanism);
CREATE INDEX idx_referral_v3_tahawy_only_lines_recipient
 ON commission_referral_v3_tahawy_only_settlement_lines(recipient_id,disposition);

CREATE TRIGGER trg_referral_v3_tahawy_only_settlement_insert_guard
BEFORE INSERT ON commission_referral_v3_tahawy_only_settlements
WHEN NEW.id<>'referral-v3-tahawy-only-settlement:' || NEW.allocation_id
 OR NEW.idempotency_key<>NEW.id
 OR NOT EXISTS (
  SELECT 1 FROM commission_referral_v3_tahawy_holds h
  JOIN commission_referral_v3_policy_enrollments e ON e.id=NEW.enrollment_id
  JOIN commission_referral_v3_evidence_snapshots s ON s.id=NEW.evidence_snapshot_id AND s.enrollment_id=e.id
  JOIN commission_allocations a ON a.id=NEW.allocation_id
  JOIN orders o ON o.id=NEW.order_id
  WHERE h.id=NEW.hold_id AND h.status='held'
    AND h.enrollment_id=e.id AND h.evidence_snapshot_id=s.id
    AND h.allocation_id=a.id AND h.order_id=o.id
    AND e.allocation_id=a.id AND e.order_id=o.id
    AND e.policy_version=NEW.policy_version AND e.currency=NEW.currency
    AND a.order_id=o.id AND a.currency=NEW.currency
    AND e.vertical_source_pool_minor=0 AND e.horizontal_source_pool_minor=0
    AND a.referral_tree_share_minor=0 AND a.transaction_referral_share_minor=0
    AND e.vertical_source_pool_tahawy=NEW.vertical_source_pool_tahawy
    AND e.horizontal_source_pool_tahawy=NEW.horizontal_source_pool_tahawy
    AND h.vertical_source_pool_tahawy=NEW.vertical_source_pool_tahawy
    AND h.horizontal_source_pool_tahawy=NEW.horizontal_source_pool_tahawy
    AND h.policy_version=NEW.policy_version AND o.status='fulfilled'
    AND s.snapshot_sha256=json_extract(NEW.plan_json,'$.evidenceSnapshotSha256')
    AND json_extract(NEW.plan_json,'$.holdId')=h.id
    AND json_extract(NEW.plan_json,'$.allocationId')=a.id
    AND json_extract(NEW.plan_json,'$.orderId')=o.id
    AND json_extract(NEW.plan_json,'$.enrollmentId')=e.id
    AND json_extract(NEW.plan_json,'$.evidenceSnapshotId')=s.id
    AND json_extract(NEW.plan_json,'$.policyVersion')=NEW.policy_version
    AND json_extract(NEW.plan_json,'$.currency')=NEW.currency
    AND json_extract(NEW.plan_json,'$.sourcePools.verticalTahawy')=NEW.vertical_source_pool_tahawy
    AND json_extract(NEW.plan_json,'$.sourcePools.horizontalTahawy')=NEW.horizontal_source_pool_tahawy
    AND NOT EXISTS (SELECT 1 FROM commission_referral_v3_settlements x WHERE x.allocation_id=a.id)
    AND NOT EXISTS (SELECT 1 FROM commission_reserves x WHERE x.allocation_id=a.id AND x.bucket_key='referral')
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY-only settlement must bind the exact fulfilled cashless V3 allocation, evidence snapshot, and held TAHAWY source pools'); END;

CREATE TRIGGER trg_referral_v3_tahawy_only_transfer_insert_guard
BEFORE INSERT ON commission_referral_v3_tahawy_only_pool_transfers
WHEN NOT EXISTS (
 SELECT 1 FROM commission_referral_v3_tahawy_only_settlements s
 JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id
 JOIN commission_referral_v3_evidence_snapshots e ON e.id=s.evidence_snapshot_id
 WHERE s.id=NEW.settlement_id AND s.status='preparing' AND h.status='held'
   AND NEW.amount_tahawy=CASE NEW.source_mechanism
     WHEN 'vertical' THEN s.vertical_source_pool_tahawy ELSE s.horizontal_source_pool_tahawy END
   AND (
     (NEW.source_mechanism='vertical'
       AND json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='verified_absent'
       AND json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='verified_absent'
       AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_present')
     OR
     (NEW.source_mechanism='horizontal'
       AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_absent'
       AND (json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='verified_present'
         OR json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='verified_present'))
   )
)
BEGIN SELECT RAISE(ABORT,'TAHAWY-only transfer must move the complete source pool only when its mechanism is authoritatively absent'); END;

CREATE TRIGGER trg_referral_v3_tahawy_only_line_insert_guard
BEFORE INSERT ON commission_referral_v3_tahawy_only_settlement_lines
WHEN NOT EXISTS (
 SELECT 1 FROM commission_referral_v3_tahawy_only_settlements s
 WHERE s.id=NEW.settlement_id AND s.status='preparing'
   AND length(NEW.amount_tahawy)<=length(CASE NEW.source_mechanism
     WHEN 'vertical' THEN s.vertical_source_pool_tahawy ELSE s.horizontal_source_pool_tahawy END)
   AND (length(NEW.amount_tahawy)<length(CASE NEW.source_mechanism
     WHEN 'vertical' THEN s.vertical_source_pool_tahawy ELSE s.horizontal_source_pool_tahawy END)
     OR NEW.amount_tahawy<=CASE NEW.source_mechanism
       WHEN 'vertical' THEN s.vertical_source_pool_tahawy ELSE s.horizontal_source_pool_tahawy END)
   AND (NEW.source_mechanism=NEW.effective_mechanism OR EXISTS (
     SELECT 1 FROM commission_referral_v3_tahawy_only_pool_transfers t
     WHERE t.settlement_id=s.id AND t.source_mechanism=NEW.source_mechanism
       AND t.destination_mechanism=NEW.effective_mechanism))
)
 OR (NEW.disposition='reward' AND NOT EXISTS (
   SELECT 1 FROM commission_referral_v3_tahawy_only_settlements s
   JOIN commission_referral_v3_evidence_snapshots e ON e.id=s.evidence_snapshot_id
   WHERE s.id=NEW.settlement_id AND (
     (NEW.subpath='vertical_merchant' AND json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='verified_present'
       AND EXISTS (SELECT 1 FROM json_each(e.snapshot_json,'$.evidence.verticalMerchant.beneficiaryIds') b
         WHERE b.value=NEW.recipient_id AND CAST(b.key AS INTEGER)=NEW.depth_from_root))
     OR (NEW.subpath='vertical_customer' AND json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='verified_present'
       AND EXISTS (SELECT 1 FROM json_each(e.snapshot_json,'$.evidence.verticalCustomer.beneficiaryIds') b
         WHERE b.value=NEW.recipient_id AND CAST(b.key AS INTEGER)=NEW.depth_from_root))
     OR (NEW.subpath='horizontal_merchant' AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_present'
       AND EXISTS (SELECT 1 FROM json_each(e.snapshot_json,'$.evidence.horizontalMerchant.beneficiaryIds') b WHERE b.value=NEW.recipient_id))
   )
 ))
 OR NOT EXISTS (
   SELECT 1 FROM commission_referral_v3_tahawy_only_settlements s
   JOIN commission_referral_v3_evidence_snapshots e ON e.id=s.evidence_snapshot_id
   WHERE s.id=NEW.settlement_id AND (
     (NEW.disposition='reward' AND NEW.disposition_reason='eligible_beneficiary'
       AND ((NEW.subpath='vertical_merchant' AND json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='verified_present')
         OR (NEW.subpath='vertical_customer' AND json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='verified_present')
         OR (NEW.subpath='horizontal_merchant' AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_present')))
     OR (NEW.disposition='held' AND NEW.disposition_reason='evidence_unverified'
       AND ((NEW.effective_mechanism='vertical' AND (json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='unverified'
         OR json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='unverified'))
         OR (NEW.effective_mechanism='horizontal' AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='unverified')))
     OR (NEW.disposition='budget_surplus' AND NEW.disposition_reason='verified_absent'
       AND ((NEW.effective_mechanism='vertical' AND json_extract(e.snapshot_json,'$.evidence.verticalMerchant.state')='verified_absent'
         AND json_extract(e.snapshot_json,'$.evidence.verticalCustomer.state')='verified_absent')
         OR (NEW.effective_mechanism='horizontal' AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_absent')))
     OR (NEW.disposition='budget_surplus' AND NEW.disposition_reason='fractional_remainder'
       AND NEW.effective_mechanism='horizontal' AND json_extract(e.snapshot_json,'$.evidence.horizontalMerchant.state')='verified_present')
   )
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY-only settlement line must match the exact verified evidence disposition'); END;

-- SQL exact source-pool conservation. Decimal strings are summed digit-wise,
-- never through SQLite INTEGER/REAL, so values beyond 64-bit remain exact.
CREATE TRIGGER trg_referral_v3_tahawy_only_settlement_commit_guard
BEFORE UPDATE OF status ON commission_referral_v3_tahawy_only_settlements
WHEN OLD.status='preparing' AND NEW.status='committed'
 AND (
   NEW.committed_at IS NULL
   OR COALESCE((
     WITH RECURSIVE ordered AS (
       SELECT source_mechanism,amount_tahawy,
         ROW_NUMBER() OVER (PARTITION BY source_mechanism ORDER BY id) rn,
         COUNT(*) OVER (PARTITION BY source_mechanism) n
       FROM commission_referral_v3_tahawy_only_settlement_lines WHERE settlement_id=NEW.id
     ),
     calc(mechanism,rn,pos,carry,total,addend,result,n) AS (
       SELECT source_mechanism,1,0,0,'0',amount_tahawy,'',n FROM ordered WHERE rn=1
       UNION ALL
       SELECT mechanism,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN rn ELSE rn+1 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN pos+1 ELSE 0 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN CAST((
           CASE WHEN pos<length(total) THEN CAST(substr(total,length(total)-pos,1) AS INTEGER) ELSE 0 END
           + CASE WHEN pos<length(addend) THEN CAST(substr(addend,length(addend)-pos,1) AS INTEGER) ELSE 0 END
           + carry)/10 AS INTEGER) ELSE 0 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN total
           WHEN result='' OR ltrim(result,'0')='' THEN '0' ELSE ltrim(result,'0') END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN addend
           ELSE COALESCE((SELECT amount_tahawy FROM ordered next WHERE next.source_mechanism=calc.mechanism AND next.rn=calc.rn+1),'0') END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN CAST((
           CASE WHEN pos<length(total) THEN CAST(substr(total,length(total)-pos,1) AS INTEGER) ELSE 0 END
           + CASE WHEN pos<length(addend) THEN CAST(substr(addend,length(addend)-pos,1) AS INTEGER) ELSE 0 END
           + carry)%10 AS TEXT)||result ELSE '' END,
         n
       FROM calc WHERE rn<=n
     )
     SELECT total FROM calc WHERE mechanism='vertical' AND rn=n+1
   ),'0')<>NEW.vertical_source_pool_tahawy
   OR COALESCE((
     WITH RECURSIVE ordered AS (
       SELECT source_mechanism,amount_tahawy,
         ROW_NUMBER() OVER (PARTITION BY source_mechanism ORDER BY id) rn,
         COUNT(*) OVER (PARTITION BY source_mechanism) n
       FROM commission_referral_v3_tahawy_only_settlement_lines WHERE settlement_id=NEW.id
     ),
     calc(mechanism,rn,pos,carry,total,addend,result,n) AS (
       SELECT source_mechanism,1,0,0,'0',amount_tahawy,'',n FROM ordered WHERE rn=1
       UNION ALL
       SELECT mechanism,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN rn ELSE rn+1 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN pos+1 ELSE 0 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN CAST((
           CASE WHEN pos<length(total) THEN CAST(substr(total,length(total)-pos,1) AS INTEGER) ELSE 0 END
           + CASE WHEN pos<length(addend) THEN CAST(substr(addend,length(addend)-pos,1) AS INTEGER) ELSE 0 END
           + carry)/10 AS INTEGER) ELSE 0 END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN total
           WHEN result='' OR ltrim(result,'0')='' THEN '0' ELSE ltrim(result,'0') END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN addend
           ELSE COALESCE((SELECT amount_tahawy FROM ordered next WHERE next.source_mechanism=calc.mechanism AND next.rn=calc.rn+1),'0') END,
         CASE WHEN pos<MAX(length(total),length(addend)) OR carry>0 THEN CAST((
           CASE WHEN pos<length(total) THEN CAST(substr(total,length(total)-pos,1) AS INTEGER) ELSE 0 END
           + CASE WHEN pos<length(addend) THEN CAST(substr(addend,length(addend)-pos,1) AS INTEGER) ELSE 0 END
           + carry)%10 AS TEXT)||result ELSE '' END,
         n
       FROM calc WHERE rn<=n
     )
     SELECT total FROM calc WHERE mechanism='horizontal' AND rn=n+1
   ),'0')<>NEW.horizontal_source_pool_tahawy
   OR EXISTS (
     SELECT 1 FROM commission_referral_v3_tahawy_only_pool_transfers t
     WHERE t.settlement_id=NEW.id
       AND (EXISTS (SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l
         WHERE l.settlement_id=NEW.id AND l.source_mechanism=t.source_mechanism
           AND l.effective_mechanism=t.source_mechanism)
         OR NOT EXISTS (SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l
           WHERE l.settlement_id=NEW.id AND l.source_mechanism=t.source_mechanism
             AND l.effective_mechanism=t.destination_mechanism))
   )
   OR EXISTS (
     SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l
     WHERE l.settlement_id=NEW.id AND l.source_mechanism<>l.effective_mechanism
       AND NOT EXISTS (SELECT 1 FROM commission_referral_v3_tahawy_only_pool_transfers t
         WHERE t.settlement_id=NEW.id AND t.source_mechanism=l.source_mechanism
           AND t.destination_mechanism=l.effective_mechanism)
   )
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY-only settlement requires exact arbitrary-precision source-pool conservation and transfer-origin consistency'); END;

CREATE TRIGGER trg_referral_v3_tahawy_only_settlement_immutable
BEFORE UPDATE ON commission_referral_v3_tahawy_only_settlements
WHEN OLD.status<>'preparing' OR NEW.status<>'committed'
 OR NEW.id IS NOT OLD.id OR NEW.hold_id IS NOT OLD.hold_id
 OR NEW.enrollment_id IS NOT OLD.enrollment_id OR NEW.evidence_snapshot_id IS NOT OLD.evidence_snapshot_id
 OR NEW.allocation_id IS NOT OLD.allocation_id OR NEW.order_id IS NOT OLD.order_id
 OR NEW.policy_version IS NOT OLD.policy_version OR NEW.currency IS NOT OLD.currency
 OR NEW.vertical_source_pool_tahawy IS NOT OLD.vertical_source_pool_tahawy
 OR NEW.horizontal_source_pool_tahawy IS NOT OLD.horizontal_source_pool_tahawy
 OR NEW.plan_json IS NOT OLD.plan_json OR NEW.plan_sha256 IS NOT OLD.plan_sha256
 OR NEW.idempotency_key IS NOT OLD.idempotency_key OR NEW.created_at IS NOT OLD.created_at
 OR NEW.committed_at IS NULL
BEGIN SELECT RAISE(ABORT,'TAHAWY-only settlement header facts are immutable'); END;
CREATE TRIGGER trg_referral_v3_tahawy_only_settlement_no_delete
BEFORE DELETE ON commission_referral_v3_tahawy_only_settlements
BEGIN SELECT RAISE(ABORT,'TAHAWY-only settlements are append-only'); END;
CREATE TRIGGER trg_referral_v3_tahawy_only_line_immutable
BEFORE UPDATE ON commission_referral_v3_tahawy_only_settlement_lines
BEGIN SELECT RAISE(ABORT,'TAHAWY-only settlement lines are immutable'); END;
CREATE TRIGGER trg_referral_v3_tahawy_only_line_no_delete
BEFORE DELETE ON commission_referral_v3_tahawy_only_settlement_lines
BEGIN SELECT RAISE(ABORT,'TAHAWY-only settlement lines are append-only'); END;
CREATE TRIGGER trg_referral_v3_tahawy_only_transfer_immutable
BEFORE UPDATE ON commission_referral_v3_tahawy_only_pool_transfers
BEGIN SELECT RAISE(ABORT,'TAHAWY-only transfers are immutable'); END;
CREATE TRIGGER trg_referral_v3_tahawy_only_transfer_no_delete
BEFORE DELETE ON commission_referral_v3_tahawy_only_pool_transfers
BEGIN SELECT RAISE(ABORT,'TAHAWY-only transfers are append-only'); END;

CREATE TRIGGER trg_tahawy_v3_tahawy_only_claim_hold_guard
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim' AND NEW.source_entitlement_type='referral_v3_tahawy_only_settlement_line'
 AND NOT EXISTS (
   SELECT 1 FROM commission_referral_v3_tahawy_only_settlement_lines l
   JOIN commission_referral_v3_tahawy_only_settlements s ON s.id=l.settlement_id
   JOIN commission_referral_v3_tahawy_holds h ON h.id=s.hold_id
   JOIN commission_referral_v3_tahawy_hold_lines hl ON hl.hold_id=h.id AND hl.source_mechanism=l.source_mechanism
   JOIN orders o ON o.id=s.order_id
   WHERE l.id=NEW.source_entitlement_id AND l.recipient_id=NEW.account_user_id
     AND l.disposition='reward' AND l.amount_tahawy=NEW.amount_tahawy
     AND NEW.source_amount_minor='0' AND s.currency=NEW.source_currency
     AND s.status='committed' AND h.status='held' AND o.status='fulfilled'
     AND hl.amount_tahawy=CASE l.source_mechanism
       WHEN 'vertical' THEN h.vertical_source_pool_tahawy ELSE h.horizontal_source_pool_tahawy END
 )
BEGIN SELECT RAISE(ABORT,'TAHAWY-only claim requires the exact held source pool and beneficiary line'); END;
