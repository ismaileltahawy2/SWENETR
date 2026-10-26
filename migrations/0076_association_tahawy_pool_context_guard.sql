-- Strengthen the TAHAWY Association reward boundary: bind each reward to a
-- fulfilled order and the allocation's exact v2 pool. TAHAWY values are stored
-- as arbitrary-precision decimal strings, so compare digit length and lexical
-- order instead of SQLite CAST/INTEGER arithmetic (which can overflow).
-- This guards each individual reward against exceeding the pool; a future
-- settlement workflow must still perform exact aggregate equal-split reconciliation.
CREATE TRIGGER IF NOT EXISTS trg_association_reward_tahawy_pool_context
BEFORE INSERT ON association_reward_tahawy
WHEN NOT EXISTS (
  SELECT 1
  FROM commission_allocations a
  JOIN orders o ON o.id = a.order_id
  WHERE a.id = NEW.allocation_id
    AND a.order_id = NEW.order_id
    AND a.currency = NEW.currency
    AND a.rule_version = NEW.rule_version
    AND o.status = 'fulfilled'
    AND o.currency = NEW.currency
    AND a.association_share_tahawy IS NOT NULL
    AND length(a.association_share_tahawy) > 0
    AND a.association_share_tahawy NOT GLOB '*[^0-9]*'
    AND (a.association_share_tahawy = '0' OR a.association_share_tahawy NOT GLOB '0*')
    AND NEW.amount_tahawy NOT GLOB '*[^0-9]*'
    AND NEW.amount_tahawy <> '0'
    AND NEW.amount_tahawy NOT GLOB '0*'
    AND a.association_share_tahawy <> '0'
    AND (
      length(a.association_share_tahawy) > length(NEW.amount_tahawy)
      OR (
        length(a.association_share_tahawy) = length(NEW.amount_tahawy)
        AND a.association_share_tahawy >= NEW.amount_tahawy
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'TAHAWY Association reward must fit the fulfilled order allocation pool');
END;
