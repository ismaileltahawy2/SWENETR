-- Enforce the TAHAWY counterpart of the V3 compensation cash-return cap.
-- Returns are line-specific, but the backing pool is held once per mechanism.
-- Sum canonical decimal strings digit-by-digit: TAHAWY values may exceed int64.
CREATE TRIGGER trg_tahawy_compensation_tahawy_return_cap
BEFORE INSERT ON tahawy_aggregation_compensation_return_entries
WHEN NEW.instrument_kind='tahawy_source_pool'
 AND EXISTS (
   SELECT 1
   FROM commission_referral_v3_tahawy_hold_lines h
   WHERE h.id=NEW.hold_line_id
     AND (
       WITH RECURSIVE
       items AS (
         SELECT row_number() OVER (ORDER BY source_id) AS rn, amount
         FROM (
           SELECT id AS source_id, amount_tahawy AS amount
           FROM tahawy_aggregation_compensation_return_entries
           WHERE instrument_kind='tahawy_source_pool'
             AND hold_line_id=NEW.hold_line_id
           UNION ALL
           SELECT NEW.id, NEW.amount_tahawy
         )
       ),
       sum_state(rn,digit_pos,sum_text,carry,partial_text) AS (
         SELECT 1,1,'0',0,'' WHERE EXISTS (SELECT 1 FROM items)
         UNION ALL
         SELECT
           CASE WHEN s.digit_pos > max(length(s.sum_text),length(i.amount)) AND s.carry=0
             THEN s.rn+1 ELSE s.rn END,
           CASE WHEN s.digit_pos > max(length(s.sum_text),length(i.amount)) AND s.carry=0
             THEN 1 ELSE s.digit_pos+1 END,
           CASE WHEN s.digit_pos > max(length(s.sum_text),length(i.amount)) AND s.carry=0
             THEN s.partial_text ELSE s.sum_text END,
           CASE WHEN s.digit_pos > max(length(s.sum_text),length(i.amount)) AND s.carry=0
             THEN 0 ELSE (
               CAST(CASE WHEN s.digit_pos<=length(s.sum_text) THEN substr(s.sum_text,length(s.sum_text)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
               + CAST(CASE WHEN s.digit_pos<=length(i.amount) THEN substr(i.amount,length(i.amount)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
               + s.carry
             ) / 10 END,
           CASE WHEN s.digit_pos > max(length(s.sum_text),length(i.amount)) AND s.carry=0
             THEN '' ELSE CAST((
               CAST(CASE WHEN s.digit_pos<=length(s.sum_text) THEN substr(s.sum_text,length(s.sum_text)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
               + CAST(CASE WHEN s.digit_pos<=length(i.amount) THEN substr(i.amount,length(i.amount)-s.digit_pos+1,1) ELSE '0' END AS INTEGER)
               + s.carry
             ) % 10 AS TEXT) || s.partial_text END
         FROM sum_state s JOIN items i ON i.rn=s.rn
       )
       SELECT 1 FROM sum_state
       WHERE rn=(SELECT count(*)+1 FROM items)
         AND digit_pos=1 AND carry=0 AND partial_text=''
         AND (
           length(sum_text)>length(h.amount_tahawy)
           OR (length(sum_text)=length(h.amount_tahawy) AND sum_text>h.amount_tahawy)
         )
     )
 )
BEGIN
  SELECT RAISE(ABORT,'TAHAWY compensation returns exceed the exact original mechanism hold-line amount');
END;
