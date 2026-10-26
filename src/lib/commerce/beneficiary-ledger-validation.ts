/**
 * Pure validation for a loaded beneficiary-ledger slice.
 * Callers must fetch the complete slice for one currency/scale and enforce database
 * transactionality; this helper does not write D1 or perform settlements.
 */
export type BeneficiaryLedgerValidationEntry = {
  id: string;
  allocationId: string;
  mechanism: "generation_tree" | "merchant_reroute" | "association" | "project" | "compensation";
  beneficiaryId: string;
  currency: string;
  currencyMinorExponent: number;
  unitsPerMinorUnit: string;
  scaleVersion: string;
  entryKind: "earning" | "reversal" | "adjustment";
  amountUnits: string;
  idempotencyKey: string;
  reversesEntryId: string | null;
};

function units(value: string, label: string): bigint {
  if (!/^(0|[1-9][0-9]*)$/.test(value) || value === "0") {
    throw new TypeError(`${label} must be a canonical positive decimal integer string`);
  }
  return BigInt(value);
}

/**
 * Validates schema-level invariants, uniqueness, and reversal links for the
 * supplied ledger slice. Multiple partial reversals may reference one earning,
 * but their exact BigInt sum must never exceed that earning. The caller must
 * provide the complete reversal history for every referenced earning and make
 * validation plus insertion atomic; this helper alone is not a concurrency guard.
 */
export function validateBeneficiaryLedgerReversals(
  entries: BeneficiaryLedgerValidationEntry[],
): { entryCount: number; reversalCount: number } {
  const ids = new Map<string, BeneficiaryLedgerValidationEntry>();
  const idempotencyKeys = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    if (!entry.id.trim()) throw new TypeError(`entries[${index}].id must not be empty`);
    if (!entry.allocationId.trim()) throw new TypeError(`entries[${index}].allocationId must not be empty`);
    if (!["generation_tree", "merchant_reroute", "association", "project", "compensation"].includes(entry.mechanism)) {
      throw new TypeError(`entries[${index}].mechanism is not recognized`);
    }
    if (!entry.beneficiaryId.trim()) throw new TypeError(`entries[${index}].beneficiaryId must not be empty`);
    if (!/^[A-Z]{3}$/.test(entry.currency)) throw new TypeError(`entries[${index}].currency must be a 3-letter uppercase currency code`);
    if (!Number.isInteger(entry.currencyMinorExponent) || entry.currencyMinorExponent < 0 || entry.currencyMinorExponent > 4) {
      throw new RangeError(`entries[${index}].currencyMinorExponent must be an integer from 0 to 4`);
    }
    if (entry.unitsPerMinorUnit !== "100000000") throw new TypeError(`entries[${index}].unitsPerMinorUnit must be 100000000`);
    if (!entry.scaleVersion.trim()) throw new TypeError(`entries[${index}].scaleVersion must not be empty`);
    if (!entry.idempotencyKey.trim()) throw new TypeError(`entries[${index}].idempotencyKey must not be empty`);
    if (!["earning", "reversal", "adjustment"].includes(entry.entryKind)) {
      throw new TypeError(`entries[${index}].entryKind is not recognized`);
    }
    if (ids.has(entry.id)) throw new Error(`duplicate ledger entry id at index ${index}`);
    if (idempotencyKeys.has(entry.idempotencyKey)) {
      throw new Error(`duplicate idempotency key at index ${index}`);
    }
    ids.set(entry.id, entry);
    idempotencyKeys.add(entry.idempotencyKey);
    units(entry.amountUnits, `entries[${index}].amountUnits`);
    if (entry.entryKind === "earning" && entry.reversesEntryId !== null) {
      throw new Error("earning entries cannot reference a reversal target");
    }
    if (entry.entryKind === "reversal" && !entry.reversesEntryId) {
      throw new Error("reversal requires reversesEntryId");
    }
    if (entry.entryKind === "adjustment") {
      throw new Error("adjustment entries require an approved policy before reconciliation");
    }
  }

  const reversedUnitsByOriginal = new Map<string, bigint>();
  let reversalCount = 0;
  for (const entry of entries) {
    if (entry.entryKind !== "reversal") continue;
    reversalCount += 1;
    const original = ids.get(entry.reversesEntryId!);
    if (!original || original.entryKind !== "earning") {
      throw new Error("reversal must reference an earning in the supplied ledger slice");
    }
    if (
      original.allocationId !== entry.allocationId ||
      original.mechanism !== entry.mechanism ||
      original.beneficiaryId !== entry.beneficiaryId ||
      original.currency !== entry.currency ||
      original.currencyMinorExponent !== entry.currencyMinorExponent ||
      original.unitsPerMinorUnit !== entry.unitsPerMinorUnit ||
      original.scaleVersion !== entry.scaleVersion
    ) {
      throw new Error("reversal must match original allocation, mechanism, beneficiary, and currency scale");
    }

    const originalUnits = units(original.amountUnits, `earning ${original.id}.amountUnits`);
    const reversalUnits = units(entry.amountUnits, `reversal ${entry.id}.amountUnits`);
    const cumulative = (reversedUnitsByOriginal.get(original.id) ?? 0n) + reversalUnits;
    if (cumulative > originalUnits) {
      throw new RangeError("cumulative reversal amount must not exceed original earning");
    }
    reversedUnitsByOriginal.set(original.id, cumulative);
  }

  return { entryCount: entries.length, reversalCount };
}
