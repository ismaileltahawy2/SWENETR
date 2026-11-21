import { getCurrencyMinorDigits } from "./currency-minor-units";
import {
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

type StoredSourceOrderRow = {
  id: string;
  currency: string;
  total_minor: string;
  currency_minor_digits: number | null;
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

const INITIAL_FX_CURRENCY_CODES = new Set(["EGP", "USD"]);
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
 * Persist an immutable FX conversion for reporting/comparison only.
 *
 * The caller must authenticate and authorize the business reference before
 * calling this function. Settlement is intentionally excluded from this API.
 * Database uniqueness is the concurrency authority; after an insert conflict,
 * the winning row is re-read and reused only if every immutable field matches.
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
  assertStorableInteger(requested.sourceAmountMinor, "sourceAmountMinor");
  assertStorableInteger(requested.targetAmountMinor, "targetAmountMinor");

  if (requested.referenceType !== "order") {
    throw new Error("Reporting/comparison conversion currently requires an order source snapshot");
  }
  const sourceOrder = await db.prepare(`
    SELECT id,currency,CAST(total_minor AS TEXT) AS total_minor,currency_minor_digits
    FROM orders
    WHERE id=? AND status='fulfilled'
    LIMIT 1
  `).bind(requested.referenceId).first<StoredSourceOrderRow>();
  if (!sourceOrder
    || sourceOrder.currency !== requested.sourceCurrency
    || !/^(0|[1-9][0-9]*)$/.test(sourceOrder.total_minor)
    || BigInt(sourceOrder.total_minor) !== requested.sourceAmountMinor
    || typeof sourceOrder.currency_minor_digits !== "number"
    || !Number.isInteger(sourceOrder.currency_minor_digits)
    || sourceOrder.currency_minor_digits < 0
    || sourceOrder.currency_minor_digits > 4
    || sourceOrder.currency_minor_digits !== requested.sourceMinorDigits) {
    throw new Error("Conversion source amount, currency, or precision does not match its fulfilled order snapshot");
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

  // The initially reviewed FX source scope is USD <-> EGP only. Do not let
  // runtime Intl/ICU metadata silently admit a different target currency
  // whose CLDR display digits may differ from its ISO minor-unit exponent.
  if (
    !INITIAL_FX_CURRENCY_CODES.has(snapshot.sourceCurrency)
    || !INITIAL_FX_CURRENCY_CODES.has(snapshot.targetCurrency)
    || snapshot.sourceCurrency === snapshot.targetCurrency
  ) {
    throw new Error("Only the initially reviewed USD/EGP reporting conversion pair is supported");
  }

  // Source precision is read from the immutable order snapshot. Only the
  // target precision remains runtime-derived until the versioned registry lands.
  const sourceMinorDigits = sourceOrder.currency_minor_digits;
  const targetMinorDigits = getCurrencyMinorDigits(requested.targetCurrency);
  if (
    snapshot.sourceCurrency !== sourceOrder.currency
    || snapshot.targetCurrency !== requested.targetCurrency
    || requested.sourceMinorDigits !== sourceMinorDigits
    || requested.targetMinorDigits !== targetMinorDigits
  ) {
    throw new Error("Currency precision or currency pair does not match the stored source/rate snapshots");
  }

  const existing = await readExisting(db, requested);
  const decision = validateCurrencyConversionWrite(requested, snapshot, existing);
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
      winner = await readExisting(db, requested);
    } catch (readError) {
      throw new Error("Currency conversion write outcome is indeterminate; retry safely after checking the record", { cause: readError });
    }
    if (!winner) throw insertError;

    const retry = validateCurrencyConversionWrite(requested, snapshot, winner);
    if (retry.outcome !== "reuse") {
      throw new Error("Currency conversion conflict could not be reconciled safely", { cause: insertError });
    }
    return { outcome: "reused", record: retry.record };
  }
}
