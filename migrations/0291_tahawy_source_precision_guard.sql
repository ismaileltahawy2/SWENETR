-- Tighten provenance validation for every canonical TAHAWY journal insert.
-- Pending vault triggers already supply valid currency snapshots; this guard also
-- protects direct/internal writers from inserting impossible precision metadata.
DROP TRIGGER IF EXISTS trg_commission_ledger_tahawy_source_context_guard;

CREATE TRIGGER trg_commission_ledger_tahawy_source_context_guard
BEFORE INSERT ON commission_ledger_entries
WHEN NEW.unit_domain='tahawy_units' AND (
 NEW.source_currency IS NULL OR length(NEW.source_currency)<>3 OR NEW.source_currency GLOB '*[^A-Z]*'
 OR typeof(NEW.source_currency_minor_unit_precision)<>'integer'
 OR NEW.source_currency_minor_unit_precision NOT BETWEEN 0 AND 4
 OR NEW.source_currency_definition_version_id IS NULL
 OR NEW.source_currency_definition_version_id=''
 OR trim(NEW.source_currency_definition_version_id)<>NEW.source_currency_definition_version_id
 OR NEW.source_amount_minor IS NULL OR NEW.source_amount_minor=''
 OR NEW.source_amount_minor GLOB '*[^0-9]*'
 OR (NEW.source_amount_minor<>'0' AND substr(NEW.source_amount_minor,1,1) NOT BETWEEN '1' AND '9')
)
BEGIN
 SELECT RAISE(ABORT,'TAHAWY journal entries require canonical source currency precision and immutable amount provenance');
END;
