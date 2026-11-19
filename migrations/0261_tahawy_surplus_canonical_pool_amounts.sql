-- TAHAWY pool arithmetic relies on canonical positive decimal text. The legacy
-- table CHECK allows leading zeroes, which make length/lexicographic comparisons
-- unsafe. Reject malformed new rows and fail closed when legacy malformed rows
-- already exist in the affected Association pool.
CREATE TRIGGER IF NOT EXISTS trg_budget_surplus_tahawy_canonical_pool_guard
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN NOT (
  length(NEW.amount_tahawy)>0
  AND NEW.amount_tahawy NOT GLOB '*[^0-9]*'
  AND NEW.amount_tahawy NOT GLOB '0*'
)
OR EXISTS (
  SELECT 1 FROM budget_surplus_tahawy_entries s
  WHERE s.allocation_id=NEW.allocation_id AND s.component_key=NEW.component_key
    AND NOT (length(s.amount_tahawy)>0 AND s.amount_tahawy NOT GLOB '*[^0-9]*' AND s.amount_tahawy NOT GLOB '0*')
)
OR (NEW.component_key='association' AND EXISTS (
  SELECT 1 FROM association_reward_tahawy r
  WHERE r.allocation_id=NEW.allocation_id
    AND NOT (length(r.amount_tahawy)>0 AND r.amount_tahawy NOT GLOB '*[^0-9]*' AND r.amount_tahawy NOT GLOB '0*')
))
BEGIN SELECT RAISE(ABORT,'TAHAWY pool requires canonical positive decimal source and reward amounts'); END;

CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_canonical_pool_guard
BEFORE INSERT ON association_reward_tahawy
WHEN NOT (
  length(NEW.amount_tahawy)>0
  AND NEW.amount_tahawy NOT GLOB '*[^0-9]*'
  AND NEW.amount_tahawy NOT GLOB '0*'
)
OR EXISTS (
  SELECT 1 FROM budget_surplus_tahawy_entries s
  WHERE s.allocation_id=NEW.allocation_id AND s.component_key='association'
    AND NOT (length(s.amount_tahawy)>0 AND s.amount_tahawy NOT GLOB '*[^0-9]*' AND s.amount_tahawy NOT GLOB '0*')
)
OR EXISTS (
  SELECT 1 FROM association_reward_tahawy r
  WHERE r.allocation_id=NEW.allocation_id
    AND NOT (length(r.amount_tahawy)>0 AND r.amount_tahawy NOT GLOB '*[^0-9]*' AND r.amount_tahawy NOT GLOB '0*')
)
BEGIN SELECT RAISE(ABORT,'TAHAWY Association pool requires canonical positive decimal source and reward amounts'); END;
