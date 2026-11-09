-- Correct digit lookup for shorter operands in the arbitrary-precision Association pool sum.
-- SQLite treats negative substr() positions as offsets from the end; explicit bounds
-- prevent a shorter amount's final digit from being counted again during carry propagation.
DROP TRIGGER IF EXISTS trg_association_reward_tahawy_aggregate_pool_cap;
DROP TRIGGER IF EXISTS trg_budget_surplus_tahawy_association_pool_cap;

-- Keep TAHAWY Association beneficiary awards and their floor-division
-- remainder in one exact arbitrary-precision pool. SQLite INTEGER/REAL math
-- is deliberately avoided because TAHAWY values may exceed signed 64-bit range.

DROP TRIGGER IF EXISTS trg_association_reward_tahawy_aggregate_pool_cap;
CREATE TRIGGER trg_association_reward_tahawy_aggregate_pool_cap
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.association_share_tahawy IS NOT NULL
    AND (
      WITH RECURSIVE
      items AS (
        SELECT row_number() OVER (ORDER BY source_type, source_id) AS rn, amount
        FROM (
          SELECT 1 AS source_type, id AS source_id, amount_tahawy AS amount
          FROM association_reward_tahawy WHERE allocation_id = NEW.allocation_id
          UNION ALL SELECT 1, NEW.id, NEW.amount_tahawy
          UNION ALL
          SELECT 2, id, amount_tahawy FROM budget_surplus_tahawy_entries
          WHERE allocation_id = NEW.allocation_id AND component_key = 'association'
        )
      ),
      sum_state(rn, digit_pos, sum_text, carry, partial_text) AS (
        SELECT 1, 1, '0', 0, '' WHERE EXISTS (SELECT 1 FROM items)
        UNION ALL
        SELECT
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN s.rn + 1 ELSE s.rn END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN 1 ELSE s.digit_pos + 1 END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN s.partial_text ELSE s.sum_text END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN 0 ELSE (
            CASE WHEN s.digit_pos > length(s.sum_text) THEN 0 ELSE CAST(substr(s.sum_text, length(s.sum_text) - s.digit_pos + 1, 1) AS INTEGER) END
            + CASE WHEN s.digit_pos > length(i.amount) THEN 0 ELSE CAST(substr(i.amount, length(i.amount) - s.digit_pos + 1, 1) AS INTEGER) END
            + s.carry) / 10 END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN '' ELSE CAST((
            CASE WHEN s.digit_pos > length(s.sum_text) THEN 0 ELSE CAST(substr(s.sum_text, length(s.sum_text) - s.digit_pos + 1, 1) AS INTEGER) END
            + CASE WHEN s.digit_pos > length(i.amount) THEN 0 ELSE CAST(substr(i.amount, length(i.amount) - s.digit_pos + 1, 1) AS INTEGER) END
            + s.carry) % 10 AS TEXT) || s.partial_text END
        FROM sum_state s JOIN items i ON i.rn = s.rn
      )
      SELECT 1 FROM sum_state
      WHERE rn = (SELECT count(*) + 1 FROM items)
        AND digit_pos = 1 AND carry = 0 AND partial_text = ''
        AND (length(sum_text) > length(a.association_share_tahawy)
          OR (length(sum_text) = length(a.association_share_tahawy) AND sum_text > a.association_share_tahawy))
    )
)
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association rewards and surplus exceed the allocation pool'); END;

CREATE TRIGGER trg_budget_surplus_tahawy_association_pool_cap
BEFORE INSERT ON budget_surplus_tahawy_entries
WHEN NEW.component_key = 'association'
 AND EXISTS (
  SELECT 1 FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.association_share_tahawy IS NOT NULL
    AND (
      WITH RECURSIVE
      items AS (
        SELECT row_number() OVER (ORDER BY source_type, source_id) AS rn, amount
        FROM (
          SELECT 1 AS source_type, id AS source_id, amount_tahawy AS amount
          FROM association_reward_tahawy WHERE allocation_id = NEW.allocation_id
          UNION ALL
          SELECT 2, id, amount_tahawy FROM budget_surplus_tahawy_entries
          WHERE allocation_id = NEW.allocation_id AND component_key = 'association'
          UNION ALL SELECT 2, NEW.id, NEW.amount_tahawy
        )
      ),
      sum_state(rn, digit_pos, sum_text, carry, partial_text) AS (
        SELECT 1, 1, '0', 0, '' WHERE EXISTS (SELECT 1 FROM items)
        UNION ALL
        SELECT
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN s.rn + 1 ELSE s.rn END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN 1 ELSE s.digit_pos + 1 END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN s.partial_text ELSE s.sum_text END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN 0 ELSE (
            CASE WHEN s.digit_pos > length(s.sum_text) THEN 0 ELSE CAST(substr(s.sum_text, length(s.sum_text) - s.digit_pos + 1, 1) AS INTEGER) END
            + CASE WHEN s.digit_pos > length(i.amount) THEN 0 ELSE CAST(substr(i.amount, length(i.amount) - s.digit_pos + 1, 1) AS INTEGER) END
            + s.carry) / 10 END,
          CASE WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0 THEN '' ELSE CAST((
            CASE WHEN s.digit_pos > length(s.sum_text) THEN 0 ELSE CAST(substr(s.sum_text, length(s.sum_text) - s.digit_pos + 1, 1) AS INTEGER) END
            + CASE WHEN s.digit_pos > length(i.amount) THEN 0 ELSE CAST(substr(i.amount, length(i.amount) - s.digit_pos + 1, 1) AS INTEGER) END
            + s.carry) % 10 AS TEXT) || s.partial_text END
        FROM sum_state s JOIN items i ON i.rn = s.rn
      )
      SELECT 1 FROM sum_state
      WHERE rn = (SELECT count(*) + 1 FROM items)
        AND digit_pos = 1 AND carry = 0 AND partial_text = ''
        AND (length(sum_text) > length(a.association_share_tahawy)
          OR (length(sum_text) = length(a.association_share_tahawy) AND sum_text > a.association_share_tahawy))
    )
 )
BEGIN SELECT RAISE(ABORT, 'TAHAWY Association rewards and surplus exceed the allocation pool'); END;
