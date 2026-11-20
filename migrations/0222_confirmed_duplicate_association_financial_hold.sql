-- Unadjudicated duplicate suspicions, confirmed duplicates, and unresolved insufficient-evidence
-- adjudications cannot create new Association entitlements or be reclassified as surplus. Existing ledger facts are not rewritten.
CREATE TRIGGER IF NOT EXISTS trg_association_pool_reward_confirmed_duplicate_hold
BEFORE INSERT ON association_pool_rewards
WHEN EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.id=NEW.order_id
    AND (
      o.canonical_product_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM canonical_product_identities ci
        WHERE ci.id=o.canonical_product_id AND ci.verification_status='verified'
      )
      OR EXISTS (
        SELECT 1
        FROM canonical_product_identity_duplicate_candidates dc
        JOIN canonical_product_identity_duplicate_review_queue dq
          ON dq.candidate_id=dc.id
        WHERE (dc.identity_a_id=o.canonical_product_id OR dc.identity_b_id=o.canonical_product_id)
          AND (dq.latest_adjudication_id IS NULL
               OR dq.outcome IN ('duplicate_confirmed','insufficient_evidence'))
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'Association reward blocked: canonical identity has unresolved identity review hold');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_reward_confirmed_duplicate_hold
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.id=NEW.order_id
    AND (
      o.canonical_product_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM canonical_product_identities ci
        WHERE ci.id=o.canonical_product_id AND ci.verification_status='verified'
      )
      OR EXISTS (
        SELECT 1
        FROM canonical_product_identity_duplicate_candidates dc
        JOIN canonical_product_identity_duplicate_review_queue dq
          ON dq.candidate_id=dc.id
        WHERE (dc.identity_a_id=o.canonical_product_id OR dc.identity_b_id=o.canonical_product_id)
          AND (dq.latest_adjudication_id IS NULL
               OR dq.outcome IN ('duplicate_confirmed','insufficient_evidence'))
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward blocked: canonical identity has unresolved identity review hold');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_budget_surplus_confirmed_duplicate_hold
BEFORE INSERT ON budget_surplus_entries
WHEN NEW.bucket_key='association' AND EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  WHERE a.id=NEW.allocation_id
    AND (
      o.canonical_product_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM canonical_product_identities ci
        WHERE ci.id=o.canonical_product_id AND ci.verification_status='verified'
      )
      OR EXISTS (
        SELECT 1
        FROM canonical_product_identity_duplicate_candidates dc
        JOIN canonical_product_identity_duplicate_review_queue dq
          ON dq.candidate_id=dc.id
        WHERE (dc.identity_a_id=o.canonical_product_id OR dc.identity_b_id=o.canonical_product_id)
          AND (dq.latest_adjudication_id IS NULL
               OR dq.outcome IN ('duplicate_confirmed','insufficient_evidence'))
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'Association surplus blocked: canonical identity has unresolved identity review hold');
END;

CREATE TRIGGER IF NOT EXISTS trg_association_tahawy_surplus_confirmed_duplicate_hold
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN NEW.component_key='association' AND EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id=a.order_id
  WHERE a.id=NEW.allocation_id
    AND (
      o.canonical_product_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM canonical_product_identities ci
        WHERE ci.id=o.canonical_product_id AND ci.verification_status='verified'
      )
      OR EXISTS (
        SELECT 1
        FROM canonical_product_identity_duplicate_candidates dc
        JOIN canonical_product_identity_duplicate_review_queue dq
          ON dq.candidate_id=dc.id
        WHERE (dc.identity_a_id=o.canonical_product_id OR dc.identity_b_id=o.canonical_product_id)
          AND (dq.latest_adjudication_id IS NULL
               OR dq.outcome IN ('duplicate_confirmed','insufficient_evidence'))
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association surplus blocked: canonical identity has unresolved identity review hold');
END;
