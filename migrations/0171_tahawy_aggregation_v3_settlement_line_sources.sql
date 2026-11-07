-- Extend the same append-only TAHAWY aggregation book to verified V3 settlement
-- reward lines. The source line itself remains immutable and its V3 referral reserve
-- remains held; this migration creates no payout, issuance, or cash-settlement path.

-- Drop cross-table triggers before renaming the book so SQLite cannot retarget their
-- SQL bodies to the temporary legacy table name.
DROP TRIGGER IF EXISTS trg_referral_reward_no_release_after_tahawy_aggregation;
DROP TRIGGER IF EXISTS trg_association_reward_no_release_after_tahawy_aggregation;
DROP TRIGGER IF EXISTS trg_referral_tahawy_claim_requires_compensation;
DROP TRIGGER IF EXISTS trg_association_tahawy_claim_requires_compensation;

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
    'referral_v3_settlement_line'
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
