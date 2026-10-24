export type CurrencyConversionIdentity = {
  purpose: "reporting" | "comparison" | "settlement";
  referenceType: string;
  referenceId: string;
  rateSnapshotId: string;
};

export type CurrencyConversionPayload = CurrencyConversionIdentity & {
  sourceAmountMinor: bigint;
  sourceCurrency: string;
  targetAmountMinor: bigint;
  targetCurrency: string;
  sourceMinorDigits: number;
  targetMinorDigits: number;
  roundingRule: "half_up" | "half_even" | "down";
  conversionRuleVersion: string;
};

export type ExistingCurrencyConversion = CurrencyConversionPayload & {
  id: string;
};

/**
 * Determines whether an existing immutable conversion can satisfy a retry.
 * A matching logical identity is not enough: every value that affects the
 * recorded result must match. This helper does not persist records or authorize
 * settlement; callers must load the existing row from trusted storage.
 */
export function resolveCurrencyConversionRetry(
  requested: CurrencyConversionPayload,
  existing: ExistingCurrencyConversion | null | undefined,
): { outcome: "create"; record: null } | { outcome: "reuse"; record: ExistingCurrencyConversion } {
  if (existing == null) return { outcome: "create", record: null };

  const sameIdentity =
    existing.purpose === requested.purpose &&
    existing.referenceType === requested.referenceType &&
    existing.referenceId === requested.referenceId &&
    existing.rateSnapshotId === requested.rateSnapshotId;

  if (!sameIdentity) {
    throw new Error("Existing conversion does not match the requested logical identity");
  }

  const samePayload =
    existing.sourceAmountMinor === requested.sourceAmountMinor &&
    existing.sourceCurrency === requested.sourceCurrency &&
    existing.targetAmountMinor === requested.targetAmountMinor &&
    existing.targetCurrency === requested.targetCurrency &&
    existing.sourceMinorDigits === requested.sourceMinorDigits &&
    existing.targetMinorDigits === requested.targetMinorDigits &&
    existing.roundingRule === requested.roundingRule &&
    existing.conversionRuleVersion === requested.conversionRuleVersion;

  if (!samePayload) {
    throw new Error("Conflicting currency conversion retry; existing immutable result must be reviewed");
  }

  return { outcome: "reuse", record: existing };
}
