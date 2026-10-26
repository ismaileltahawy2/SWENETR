-- Exact arbitrary-precision aggregate cap for held TAHAWY Association rewards.
-- SQLite INTEGER/REAL aggregation is intentionally avoided: the recursive CTE
-- adds canonical decimal strings digit-by-digit and compares length then lexically.
-- Payout states remain disabled; this protects the held ledger from over-allocation.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_aggregate_pool_cap
BEFORE INSERT ON association_reward_tahawy
WHEN EXISTS (
  SELECT 1
  FROM commission_allocations a
  WHERE a.id = NEW.allocation_id
    AND a.association_share_tahawy IS NOT NULL
    AND (
      WITH RECURSIVE
      items AS (
        SELECT row_number() OVER (ORDER BY reward_id) AS rn, amount
        FROM (
          SELECT id AS reward_id, amount_tahawy AS amount
          FROM association_reward_tahawy
          WHERE allocation_id = NEW.allocation_id
          UNION ALL
          SELECT NEW.id, NEW.amount_tahawy
        )
      ),
      sum_state(rn, digit_pos, sum_text, carry, partial_text) AS (
        SELECT 1, 1, '0', 0, ''
        WHERE EXISTS (SELECT 1 FROM items)
        UNION ALL
        SELECT
          CASE
            WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0
            THEN s.rn + 1 ELSE s.rn
          END,
          CASE
            WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0
            THEN 1 ELSE s.digit_pos + 1
          END,
          CASE
            WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0
            THEN s.partial_text ELSE s.sum_text
          END,
          CASE
            WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0
            THEN 0
            ELSE (
              CAST(COALESCE(NULLIF(substr(s.sum_text, length(s.sum_text) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
              + CAST(COALESCE(NULLIF(substr(i.amount, length(i.amount) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
              + s.carry
            ) / 10
          END,
          CASE
            WHEN s.digit_pos > max(length(s.sum_text), length(i.amount)) AND s.carry = 0
            THEN ''
            ELSE CAST((
              CAST(COALESCE(NULLIF(substr(s.sum_text, length(s.sum_text) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
              + CAST(COALESCE(NULLIF(substr(i.amount, length(i.amount) - s.digit_pos + 1, 1), ''), '0') AS INTEGER)
              + s.carry
            ) % 10 AS TEXT) || s.partial_text
          END
        FROM sum_state s
        JOIN items i ON i.rn = s.rn
      )
      SELECT 1
      FROM sum_state
      WHERE rn = (SELECT count(*) + 1 FROM items)
        AND digit_pos = 1
        AND carry = 0
        AND partial_text = ''
        AND (
          length(sum_text) > length(a.association_share_tahawy)
          OR (
            length(sum_text) = length(a.association_share_tahawy)
            AND sum_text > a.association_share_tahawy
          )
        )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward must fit the fulfilled order allocation pool');
END;
