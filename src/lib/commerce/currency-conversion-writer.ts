import type { CurrencyConversionPayload, ExistingCurrencyConversion } from "./currency-conversion-idempotency";

type SqlResult = { success?: boolean; meta?: { changes?: number } };
type SqlStatement = {
  bind(...values: Array<string | number | null>): SqlStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<SqlResult>;
};
export type CurrencyConversionDatabase = {
  prepare(query: string): SqlStatement;
};

type StoredConversionRow = {
  id: string;
  purpose: "reporting" | "comparison" | "settlement";
  reference_type: string;
  reference_id: string;
  rate_snapshot_id: string;
  source_amount_minor: string;
  source_currency: string;
  target_amount_minor: string;
  target_currency: string;
  source_minor_digits: number;
  target_minor_digits: number;
  rounding_rule: "half_up" | "half_even" | "down";
  conversion_rule_version: string;
};

function mapStoredConversion(row: StoredConversionRow): ExistingCurrencyConversion {
  return {
    id: row.id,
    purpose: row.purpose,
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    rateSnapshotId: row.rate_snapshot_id,
    sourceAmountMinor: BigInt(row.source_amount_minor),
    sourceCurrency: row.source_currency,
    targetAmountMinor: BigInt(row.target_amount_minor),
    targetCurrency: row.target_currency,
    sourceMinorDigits: row.source_minor_digits,
    targetMinorDigits: row.target_minor_digits,
    roundingRule: row.rounding_rule,
    conversionRuleVersion: row.conversion_rule_version,
  };
}

async function readExisting(
  db: CurrencyConversionDatabase,
  requested: CurrencyConversionPayload,
): Promise<ExistingCurrencyConversion | null> {
  const row = await db.prepare(`
    SELECT id, purpose, reference_type, reference_id, rate_snapshot_id,
           CAST(source_amount_minor AS TEXT) AS source_amount_minor,
           source_currency,
           CAST(target_amount_minor AS TEXT) AS target_amount_minor,
           target_currency, source_minor_digits, target_minor_digits,
           rounding_rule, conversion_rule_version
    FROM currency_conversions
    WHERE purpose = ? AND reference_type = ? AND reference_id = ? AND rate_snapshot_id = ?
    LIMIT 1
  `).bind(requested.purpose, requested.referenceType, requested.referenceId, requested.rateSnapshotId)
    .first<StoredConversionRow>();
  return row ? mapStoredConversion(row) : null;
}

/**
 * Reuse an existing conversion using only immutable business identity.
 * Stored precision and target amount remain authoritative for historical rows.
 */
export async function findExistingCurrencyConversionForRetry(
  db: CurrencyConversionDatabase,
  requested: Pick<CurrencyConversionPayload, "purpose" | "referenceType" | "referenceId" | "rateSnapshotId" | "sourceAmountMinor" | "sourceCurrency" | "targetCurrency">,
): Promise<ExistingCurrencyConversion | null> {
  const existing = await readExisting(db, {
    ...requested,
    targetAmountMinor: 0n,
    sourceMinorDigits: 0,
    targetMinorDigits: 0,
    roundingRule: "half_up",
    conversionRuleVersion: "fx-minor-units-v1",
  });
  if (!existing) return null;

  const snapshot = await db.prepare(`
    SELECT source_currency, target_currency
    FROM exchange_rate_snapshots WHERE id = ? LIMIT 1
  `).bind(requested.rateSnapshotId)
    .first<{source_currency:string;target_currency:string}>();
  if (!snapshot) throw new Error("Referenced exchange-rate snapshot does not exist");

  if (
    existing.sourceAmountMinor !== requested.sourceAmountMinor ||
    existing.sourceCurrency !== requested.sourceCurrency ||
    existing.targetCurrency !== requested.targetCurrency ||
    snapshot.source_currency !== requested.sourceCurrency ||
    snapshot.target_currency !== requested.targetCurrency
  ) {
    throw new Error("Existing conversion conflicts with the authorized business snapshot");
  }
  return existing;
}

/**
 * Legacy financial FX writes are permanently retired.
 *
 * Reporting and comparison are rejected before database access. Settlement
 * is not supported by this writer. Historical rows may only be inspected
 * through the separate read-only lookup function above.
 */
export async function persistCurrencyConversion(
  _db: CurrencyConversionDatabase,
  requested: Omit<CurrencyConversionPayload, "purpose"> & { purpose: "reporting" | "comparison" },
): Promise<{ outcome: "created" | "reused"; record: ExistingCurrencyConversion }> {
  if ((requested as { purpose: string }).purpose === "settlement") {
    throw new Error("Settlement conversions are not allowed through the reporting/comparison writer");
  }
  if (requested.purpose !== "reporting" && requested.purpose !== "comparison") {
    throw new Error("Unsupported currency conversion purpose");
  }
  throw new Error("Legacy financial FX conversions are disabled; product-display quotes require a separate read-only model");
}
