import { getCurrencyMinorDigits } from "./currency-minor-units";
import { calculateTargetMinorUnits } from "./currency-conversion-arithmetic";
import {
  findExistingCurrencyConversionForRetry,
  persistCurrencyConversion,
  type CurrencyConversionDatabase,
} from "./currency-conversion-writer";

const MAX_SQLITE_INTEGER = (1n << 63n) - 1n;

type FulfilledOrderSnapshot = {
  id: string;
  totalMinor: bigint;
  currency: string;
};

type ReportingConversionResult = {
  outcome: "created" | "reused";
  conversionId: string;
  targetAmountMinor: string;
  targetCurrency: string;
};

/**
 * Runtime-testable reporting conversion orchestration.
 * The caller must authenticate the merchant and load an owned fulfilled order.
 * This service never settles, collects, or pays funds.
 */
export async function resolveFulfilledOrderReportingConversion(
  db: CurrencyConversionDatabase,
  order: FulfilledOrderSnapshot,
  rateSnapshotId: string,
): Promise<ReportingConversionResult> {
  if (order.totalMinor < 0n || order.totalMinor > MAX_SQLITE_INTEGER) {
    throw new Error("Order amount is outside the supported range");
  }

  const snapshot = await db.prepare(
    "SELECT id,source_currency,target_currency,CAST(rate_scaled AS TEXT) AS rate_scaled,CAST(rate_scale AS TEXT) AS rate_scale FROM exchange_rate_snapshots WHERE id=? LIMIT 1",
  ).bind(rateSnapshotId).first<{
    id: string;
    source_currency: string;
    target_currency: string;
    rate_scaled: string;
    rate_scale: string;
  }>();

  if (!snapshot || snapshot.source_currency !== order.currency) {
    throw new Error("Rate snapshot is missing or does not match the fulfilled order currency");
  }

  // Temporary owner-approved reporting safeguard: keep EGP targets available,
  // but do not create or replay conversions into other target currencies until
  // precision metadata has an approved immutable source and release identity.
  if (snapshot.target_currency !== "EGP") {
    throw new Error("Reporting conversions to non-EGP target currencies are temporarily disabled");
  }

  const existing = await findExistingCurrencyConversionForRetry(db, {
    purpose: "reporting",
    referenceType: "order",
    referenceId: order.id,
    rateSnapshotId: snapshot.id,
    sourceAmountMinor: order.totalMinor,
    sourceCurrency: order.currency,
    targetCurrency: snapshot.target_currency,
  });
  if (existing) {
    return {
      outcome: "reused",
      conversionId: existing.id,
      targetAmountMinor: existing.targetAmountMinor.toString(),
      targetCurrency: existing.targetCurrency,
    };
  }

  const sourceMinorDigits = getCurrencyMinorDigits(order.currency);
  const targetMinorDigits = getCurrencyMinorDigits(snapshot.target_currency);
  const rateScaled = BigInt(snapshot.rate_scaled);
  const rateScale = BigInt(snapshot.rate_scale);
  const targetAmountMinor = calculateTargetMinorUnits({
    sourceAmountMinor: order.totalMinor,
    sourceMinorDigits,
    targetMinorDigits,
    rateScaled,
    rateScale,
  });

  const saved = await persistCurrencyConversion(db, {
    purpose: "reporting",
    referenceType: "order",
    referenceId: order.id,
    rateSnapshotId: snapshot.id,
    sourceAmountMinor: order.totalMinor,
    sourceCurrency: order.currency,
    targetAmountMinor,
    targetCurrency: snapshot.target_currency,
    sourceMinorDigits,
    targetMinorDigits,
    roundingRule: "half_up",
    conversionRuleVersion: "fx-minor-units-v1",
  });

  return {
    outcome: saved.outcome,
    conversionId: saved.record.id,
    targetAmountMinor: saved.record.targetAmountMinor.toString(),
    targetCurrency: saved.record.targetCurrency,
  };
}
