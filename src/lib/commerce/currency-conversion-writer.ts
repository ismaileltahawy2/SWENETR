import { getRuntimeCurrencyFractionDigits } from "./currency-minor-units";
import {
  resolveCurrencyConversionRetry,
  validateCurrencyConversionWrite,
  type CurrencyConversionPayload,
  type CurrencyConversionSnapshot,
  type ExistingCurrencyConversion,
} from "./currency-conversion-idempotency";

type SqlResult = { success?: boolean; meta?: { changes?: number } };
type SqlStatement = {
  bind(...values: Array<string | number | null>): SqlStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<SqlResult>;
};
export type CurrencyConversionDatabase = {
  prepare(query: string): SqlStatement;
};

type StoredSnapshotRow = {
  id: string;
  source_currency: string;
  target_currency: string;
  rate_scaled: string;
  rate_scale: string;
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

const MIN_SQLITE_INTEGER = -(1n << 63n);
const MAX_SQLITE_INTEGER = (1n << 63n) - 1n;

function assertStorableInteger(value: bigint, label: string): void {
  if (typeof value !== "bigint" || value < MIN_SQLITE_INTEGER || value > MAX_SQLITE_INTEGER) {
    throw new RangeError(`${label} is outside the signed 64-bit database integer range`);
  }
}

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
 * Legacy financial-purpose writes are retired. Reporting and comparison are
 * rejected before database access; settlement is excluded. Historical rows
 * remain available through the separate read-only lookup API.
 * The caller must authenticate and authorize the business reference.
 * Database uniqueness is the concurrency authority; after an insert conflict,
 * the winning row is re-read and reused only if every immutable field matches.
 * No production product-display caller is currently approved or identified.
 */
export async function persistCurrencyConversion(
  db: CurrencyConversionDatabase,
  requested: Omit<CurrencyConversionPayload, "purpose"> & { purpose: "reporting" | "comparison" },
): Promise<{ outcome: "created" | "reused"; record: ExistingCurrencyConversion }> {
  // Runtime defense-in-depth: TypeScript types do not protect JavaScript callers,
  // deserialized payloads, or callers that bypass the type system.
  if ((requested as { purpose: string }).purpose === "settlement") {
    throw new Error("Settlement conversions are not allowed through the reporting/comparison writer");
  }
  if ((requested as { purpose: string }).purpose !== "reporting" &&
      (requested as { purpose: string }).purpose !== "comparison") {
    throw new Error("Unsupported currency conversion purpose");
  }
  // Owner policy: FX is display-only. No new reporting conversion may be
  // created or replayed, regardless of target currency. Historical rows remain
  // available through the separate read-only lookup API.
  if (requested.purpose === "reporting" || requested.purpose === "comparison") {
    throw new Error("Legacy financial FX conversions are disabled; product-display quotes require a separate read-only model");
  }
  assertStorableInteger(requested.sourceAmountMinor, "sourceAmountMinor");
  assertStorableInteger(requested.targetAmountMinor, "targetAmountMinor");

  const prior = await findExistingCurrencyConversionForRetry(db, requested);
  if (prior) {
    // The service-level read-only lookup may reuse history without recalculating
    // under current runtime metadata. A write retry, however, already carries
    // its claimed immutable result and must match every stored payload field.
    const exactRetry = resolveCurrencyConversionRetry(requested, prior);
    return { outcome: "reused", record: exactRetry.record };
  }

  const snapshotRow = await db.prepare(`
    SELECT id, source_currency, target_currency,
           CAST(rate_scaled AS TEXT) AS rate_scaled,
           CAST(rate_scale AS TEXT) AS rate_scale
    FROM exchange_rate_snapshots
    WHERE id = ?
    LIMIT 1
  `).bind(requested.rateSnapshotId).first<StoredSnapshotRow>();

  if (!snapshotRow) throw new Error("Referenced exchange-rate snapshot does not exist");

  const snapshot: CurrencyConversionSnapshot = {
    id: snapshotRow.id,
    sourceCurrency: snapshotRow.source_currency,
    targetCurrency: snapshotRow.target_currency,
    rateScaled: BigInt(snapshotRow.rate_scaled),
    rateScale: BigInt(snapshotRow.rate_scale),
  };

  // Never trust caller-supplied precision: resolve it from runtime currency
  // metadata and fail closed if the currency or metadata is unavailable.
  const sourceMinorDigits = getRuntimeCurrencyFractionDigits(requested.sourceCurrency);
  const targetMinorDigits = getRuntimeCurrencyFractionDigits(requested.targetCurrency);
  if (
    requested.sourceMinorDigits !== sourceMinorDigits ||
    requested.targetMinorDigits !== targetMinorDigits
  ) {
    throw new Error("Currency minor-unit precision does not match runtime currency metadata");
  }

  // Re-check immediately before validation/insertion: another request may
  // have committed the immutable row after the first retry-first lookup.
  const existing = await findExistingCurrencyConversionForRetry(db, requested);
  if (existing) {
    const exactRetry = resolveCurrencyConversionRetry(requested, existing);
    return { outcome: "reused", record: exactRetry.record };
  }

  const decision = validateCurrencyConversionWrite(requested, snapshot, null);
  if (decision.outcome === "reuse") {
    return { outcome: "reused", record: decision.record };
  }

  const id = crypto.randomUUID();
  try {
    const result = await db.prepare(`
      INSERT INTO currency_conversions (
        id, rate_snapshot_id, purpose, reference_type, reference_id,
        source_amount_minor, source_currency, target_amount_minor, target_currency,
        source_minor_digits, target_minor_digits, rounding_rule, conversion_rule_version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id,
      requested.rateSnapshotId,
      requested.purpose,
      requested.referenceType,
      requested.referenceId,
      requested.sourceAmountMinor.toString(),
      requested.sourceCurrency,
      requested.targetAmountMinor.toString(),
      requested.targetCurrency,
      requested.sourceMinorDigits,
      requested.targetMinorDigits,
      requested.roundingRule,
      requested.conversionRuleVersion,
    ).run();

    // D1/SQLite adapters should report the affected-row count. If the
    // adapter omits metadata, verify the persisted identity and generated ID
    // below before reporting success.
    if (
      result.success === false ||
      (result.meta?.changes !== undefined && result.meta.changes !== 1)
    ) {
      throw new Error("Currency conversion insert did not confirm exactly one successful row");
    }

    const created = await readExisting(db, requested);
    if (!created || created.id !== id) {
      throw new Error("Currency conversion write could not be confirmed; outcome is indeterminate");
    }
    return { outcome: "created", record: created };
  } catch (insertError) {
    // Another request may have won the unique-identity race. Only an exact
    // immutable match may be treated as a successful retry; never overwrite.
    let winner: ExistingCurrencyConversion | null;
    try {
      winner = await findExistingCurrencyConversionForRetry(db, requested);
    } catch (readError) {
      throw new Error("Currency conversion write outcome is indeterminate; retry safely after checking the record", { cause: readError });
    }
    if (!winner) throw insertError;
    const exactRetry = resolveCurrencyConversionRetry(requested, winner);
    return { outcome: "reused", record: exactRetry.record };
  }
}
