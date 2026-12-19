-- Association incentives remain in the Association ledger and are not
-- transferable into the TAHAWY aggregation / SWENETR issuance book.
-- Historical aggregation entries are retained unchanged; only new Association
-- source claims are rejected.
CREATE TRIGGER trg_tahawy_aggregation_reject_association_sources
BEFORE INSERT ON tahawy_aggregation_book_entries
WHEN NEW.entry_kind='claim'
 AND NEW.source_entitlement_type='association_reward_tahawy'
BEGIN
  SELECT RAISE(ABORT,'Association rewards remain in the independent Association ledger and cannot enter TAHAWY aggregation');
END;
