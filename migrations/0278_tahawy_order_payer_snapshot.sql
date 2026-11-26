-- Append-only TAHAWY-precision payer snapshot support.
-- Existing v1 minor-unit snapshots and historical orders remain untouched.
ALTER TABLE orders ADD COLUMN commission_payer_tahawy_rule_version TEXT;
ALTER TABLE orders ADD COLUMN commission_gross_tahawy TEXT;
ALTER TABLE orders ADD COLUMN commission_total_tahawy TEXT;
ALTER TABLE orders ADD COLUMN buyer_commission_tahawy TEXT;
ALTER TABLE orders ADD COLUMN seller_commission_tahawy TEXT;
ALTER TABLE orders ADD COLUMN budget_surplus_remainder_tahawy TEXT;
ALTER TABLE orders ADD COLUMN buyer_payable_total_tahawy TEXT;
ALTER TABLE orders ADD COLUMN seller_net_tahawy TEXT;

CREATE TRIGGER trg_orders_tahawy_payer_snapshot_insert_guard
BEFORE INSERT ON orders
WHEN (
   NEW.commission_payer_tahawy_rule_version IS NOT NULL
   OR NEW.commission_gross_tahawy IS NOT NULL
   OR NEW.commission_total_tahawy IS NOT NULL
   OR NEW.buyer_commission_tahawy IS NOT NULL
   OR NEW.seller_commission_tahawy IS NOT NULL
   OR NEW.budget_surplus_remainder_tahawy IS NOT NULL
   OR NEW.buyer_payable_total_tahawy IS NOT NULL
   OR NEW.seller_net_tahawy IS NOT NULL
 )
 AND (
   NEW.commission_snapshot_required IS NOT 1
   OR NEW.currency IS NOT 'EGP'
   OR NEW.commission_payer_tahawy_rule_version IS NOT 'commission-payer-split-v2-tahawy-equal'
   OR NEW.commission_gross_tahawy IS NULL
   OR NEW.commission_total_tahawy IS NULL
   OR NEW.buyer_commission_tahawy IS NULL
   OR NEW.seller_commission_tahawy IS NULL
   OR NEW.budget_surplus_remainder_tahawy IS NULL
   OR NEW.buyer_payable_total_tahawy IS NULL
   OR NEW.seller_net_tahawy IS NULL
   OR length(NEW.commission_gross_tahawy)=0
   OR NEW.commission_gross_tahawy GLOB '*[^0-9]*'
   OR NEW.commission_gross_tahawy GLOB '0*'
   -- EGP orders store gross in piastres (total_minor); one piastre is
   -- exactly 100,000,000 TAHAWY. Compare as text to avoid INTEGER overflow.
   OR NEW.commission_gross_tahawy IS NOT (CAST(NEW.total_minor AS TEXT) || '00000000')
   OR length(NEW.commission_total_tahawy)=0
   OR NEW.commission_total_tahawy GLOB '*[^0-9]*'
   OR NEW.commission_total_tahawy GLOB '0*'
   OR length(NEW.buyer_commission_tahawy)=0
   OR NEW.buyer_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.buyer_commission_tahawy GLOB '0*' AND NEW.buyer_commission_tahawy<>'0')
   OR length(NEW.seller_commission_tahawy)=0
   OR NEW.seller_commission_tahawy GLOB '*[^0-9]*'
   OR (NEW.seller_commission_tahawy GLOB '0*' AND NEW.seller_commission_tahawy<>'0')
   OR length(NEW.budget_surplus_remainder_tahawy)=0
   OR NEW.budget_surplus_remainder_tahawy GLOB '*[^0-9]*'
   OR (NEW.budget_surplus_remainder_tahawy GLOB '0*' AND NEW.budget_surplus_remainder_tahawy<>'0')
   OR length(NEW.buyer_payable_total_tahawy)=0
   OR NEW.buyer_payable_total_tahawy GLOB '*[^0-9]*'
   OR NEW.buyer_payable_total_tahawy GLOB '0*'
   OR length(NEW.seller_net_tahawy)=0
   OR NEW.seller_net_tahawy GLOB '*[^0-9]*'
   OR NEW.seller_net_tahawy GLOB '0*'
   -- Equal payer split and its sole possible indivisible remainder are
   -- enforceable without SQLite INTEGER/REAL coercion.
   OR NEW.buyer_commission_tahawy IS NOT NEW.seller_commission_tahawy
   -- Gross is stored in TAHAWY; 2.5% equals exact division by 40.
   -- Long division keeps the comparison exact beyond SQLite's 64-bit range.
   OR NOT EXISTS (
     WITH RECURSIVE
     gross_digits(pos, digit) AS (
       SELECT 1, CAST(substr(NEW.commission_gross_tahawy, 1, 1) AS INTEGER)
       UNION ALL
       SELECT pos + 1, CAST(substr(NEW.commission_gross_tahawy, pos + 1, 1) AS INTEGER)
       FROM gross_digits
       WHERE pos < length(NEW.commission_gross_tahawy)
     ),
     commission_division(pos, carry, quotient_text) AS (
       SELECT 0, 0, ''
       UNION ALL
       SELECT
         d.pos,
         (c.carry * 10 + d.digit) % 40,
         c.quotient_text || CAST((c.carry * 10 + d.digit) / 40 AS TEXT)
       FROM commission_division c JOIN gross_digits d ON d.pos = c.pos + 1
     )
     SELECT 1 FROM commission_division
     WHERE pos = length(NEW.commission_gross_tahawy)
       AND carry = 0
       AND COALESCE(NULLIF(ltrim(quotient_text, '0'), ''), '0') = NEW.commission_total_tahawy
   )
   -- Verify buyer payable = gross + buyer fee using digit-wise text arithmetic.
   OR NOT EXISTS (
     WITH RECURSIVE
     add_digits(pos, carry, sum_text) AS (
       SELECT 0, 0, ''
       UNION ALL
       SELECT
         pos + 1,
         (
           CASE WHEN pos < length(NEW.commission_gross_tahawy)
             THEN CAST(substr(NEW.commission_gross_tahawy, length(NEW.commission_gross_tahawy) - pos, 1) AS INTEGER)
             ELSE 0 END
           +
           CASE WHEN pos < length(NEW.buyer_commission_tahawy)
             THEN CAST(substr(NEW.buyer_commission_tahawy, length(NEW.buyer_commission_tahawy) - pos, 1) AS INTEGER)
             ELSE 0 END
           + carry
         ) / 10,
         CAST((
           CASE WHEN pos < length(NEW.commission_gross_tahawy)
             THEN CAST(substr(NEW.commission_gross_tahawy, length(NEW.commission_gross_tahawy) - pos, 1) AS INTEGER)
             ELSE 0 END
           +
           CASE WHEN pos < length(NEW.buyer_commission_tahawy)
             THEN CAST(substr(NEW.buyer_commission_tahawy, length(NEW.buyer_commission_tahawy) - pos, 1) AS INTEGER)
             ELSE 0 END
           + carry
         ) % 10 AS TEXT) || sum_text
       FROM add_digits
       WHERE pos < max(length(NEW.commission_gross_tahawy), length(NEW.buyer_commission_tahawy))
          OR carry > 0
     )
     SELECT 1 FROM add_digits
     WHERE pos >= max(length(NEW.commission_gross_tahawy), length(NEW.buyer_commission_tahawy))
       AND carry = 0
       AND sum_text = NEW.buyer_payable_total_tahawy
   )
   -- Verify seller net = gross - seller fee using digit-wise text arithmetic.
   OR NOT EXISTS (
     WITH RECURSIVE
     subtract_digits(pos, borrow, difference_text) AS (
       SELECT 0, 0, ''
       UNION ALL
       SELECT
         pos + 1,
         CASE WHEN
           CAST(substr(NEW.commission_gross_tahawy, length(NEW.commission_gross_tahawy) - pos, 1) AS INTEGER)
           -
           CASE WHEN pos < length(NEW.seller_commission_tahawy)
             THEN CAST(substr(NEW.seller_commission_tahawy, length(NEW.seller_commission_tahawy) - pos, 1) AS INTEGER)
             ELSE 0 END
           - borrow < 0 THEN 1 ELSE 0 END,
         CAST(CASE WHEN
           CAST(substr(NEW.commission_gross_tahawy, length(NEW.commission_gross_tahawy) - pos, 1) AS INTEGER)
           -
           CASE WHEN pos < length(NEW.seller_commission_tahawy)
             THEN CAST(substr(NEW.seller_commission_tahawy, length(NEW.seller_commission_tahawy) - pos, 1) AS INTEGER)
             ELSE 0 END
           - borrow < 0
           THEN
             CAST(substr(NEW.commission_gross_tahawy, length(NEW.commission_gross_tahawy) - pos, 1) AS INTEGER)
             -
             CASE WHEN pos < length(NEW.seller_commission_tahawy)
               THEN CAST(substr(NEW.seller_commission_tahawy, length(NEW.seller_commission_tahawy) - pos, 1) AS INTEGER)
               ELSE 0 END
             - borrow + 10
           ELSE
             CAST(substr(NEW.commission_gross_tahawy, length(NEW.commission_gross_tahawy) - pos, 1) AS INTEGER)
             -
             CASE WHEN pos < length(NEW.seller_commission_tahawy)
               THEN CAST(substr(NEW.seller_commission_tahawy, length(NEW.seller_commission_tahawy) - pos, 1) AS INTEGER)
               ELSE 0 END
             - borrow
           END AS TEXT) || difference_text
       FROM subtract_digits
       WHERE pos < length(NEW.commission_gross_tahawy)
     )
     SELECT 1 FROM subtract_digits
     WHERE pos = length(NEW.commission_gross_tahawy)
       AND borrow = 0
       AND COALESCE(NULLIF(ltrim(difference_text, '0'), ''), '0') = NEW.seller_net_tahawy
   )
   OR NOT EXISTS (
     WITH RECURSIVE
     digits(pos, digit) AS (
       SELECT 1, CAST(substr(NEW.commission_total_tahawy, 1, 1) AS INTEGER)
       UNION ALL
       SELECT pos + 1, CAST(substr(NEW.commission_total_tahawy, pos + 1, 1) AS INTEGER)
       FROM digits
       WHERE pos < length(NEW.commission_total_tahawy)
     ),
     half(pos, carry, quotient_text) AS (
       SELECT 0, 0, ''
       UNION ALL
       SELECT
         d.pos,
         (h.carry * 10 + d.digit) % 2,
         h.quotient_text || CAST((h.carry * 10 + d.digit) / 2 AS TEXT)
       FROM half h JOIN digits d ON d.pos = h.pos + 1
     )
     SELECT 1 FROM half
     WHERE pos = length(NEW.commission_total_tahawy)
       AND COALESCE(NULLIF(ltrim(quotient_text, '0'), ''), '0') = NEW.buyer_commission_tahawy
       AND CAST(carry AS TEXT) = NEW.budget_surplus_remainder_tahawy
   )
 )
BEGIN
 SELECT RAISE(ABORT, 'TAHAWY payer snapshot requires complete canonical decimal facts and the approved rule version');
END;

CREATE TRIGGER trg_orders_tahawy_payer_snapshot_immutable
BEFORE UPDATE OF
 commission_payer_tahawy_rule_version,
 commission_gross_tahawy,
 commission_total_tahawy,
 buyer_commission_tahawy,
 seller_commission_tahawy,
 budget_surplus_remainder_tahawy,
 buyer_payable_total_tahawy,
 seller_net_tahawy
ON orders
WHEN NEW.commission_payer_tahawy_rule_version IS NOT OLD.commission_payer_tahawy_rule_version
 OR NEW.commission_gross_tahawy IS NOT OLD.commission_gross_tahawy
 OR NEW.commission_total_tahawy IS NOT OLD.commission_total_tahawy
 OR NEW.buyer_commission_tahawy IS NOT OLD.buyer_commission_tahawy
 OR NEW.seller_commission_tahawy IS NOT OLD.seller_commission_tahawy
 OR NEW.budget_surplus_remainder_tahawy IS NOT OLD.budget_surplus_remainder_tahawy
 OR NEW.buyer_payable_total_tahawy IS NOT OLD.buyer_payable_total_tahawy
 OR NEW.seller_net_tahawy IS NOT OLD.seller_net_tahawy
BEGIN
 SELECT RAISE(ABORT, 'TAHAWY payer order snapshots are immutable');
END;
