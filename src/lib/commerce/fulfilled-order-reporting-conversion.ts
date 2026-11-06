import type { CurrencyConversionDatabase } from "./currency-conversion-writer";

type FulfilledOrderSnapshot = {
  id: string;
  totalMinor: bigint;
  currency: string;
};

/**
 * Retired financial-reporting FX orchestration.
 * FX is display-only; historical conversion rows are accessible only through
 * explicit read-only history queries, never by replaying a reporting workflow.
 */
export async function resolveFulfilledOrderReportingConversion(
  _db: CurrencyConversionDatabase,
  _order: FulfilledOrderSnapshot,
  _rateSnapshotId: string,
): Promise<never> {
  throw new Error("Financial reporting FX conversions are disabled; FX is display-only");
}
