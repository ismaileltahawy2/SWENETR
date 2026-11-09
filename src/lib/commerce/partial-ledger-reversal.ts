/**
 * Exact, pure validation for immutable partial ledger reversals.
 * The release ID field is caller-supplied provenance context only, not proof of registry membership.
 *
 * This helper does not persist, authorize, or settle reversals. The database
 * writer must serialize the read/validate/append sequence and enforce the same
 * source/context/idempotency constraints atomically.
 */

export type ExactLedgerAmount = {
  amount: string;
  currency: string;
  sourceMinorDigits: number;
  currencyDefinitionReleaseId: string;
};

export type PartialReversalValidationInput = {
  original: ExactLedgerAmount;
  priorReversals: readonly ExactLedgerAmount[];
  candidate: ExactLedgerAmount;
};

export type PartialReversalValidation = {
  currency: string;
  sourceMinorDigits: number;
  currencyDefinitionReleaseId: string;
  amountScale: number;
  originalCoefficient: bigint;
  priorReversedCoefficient: bigint;
  candidateCoefficient: bigint;
  cumulativeReversedCoefficient: bigint;
  remainingCoefficient: bigint;
};

type ParsedAmount = {
  coefficient: bigint;
  scale: number;
};

const MAX_LEDGER_AMOUNT_INTEGER_DIGITS = 256;

function parseCanonicalAmount(value: string): ParsedAmount {
  if (typeof value !== "string") {
    throw new TypeError("Ledger reversal amounts must be exact decimal strings");
  }
  const match = /^(0|[1-9][0-9]*)(?:\.([0-9]+))?$/.exec(value);
  if (!match) {
    throw new TypeError("Ledger reversal amount must be a canonical non-negative decimal string");
  }
  const integerDigits = match[1].length;
  if (integerDigits > MAX_LEDGER_AMOUNT_INTEGER_DIGITS) {
    throw new RangeError("Ledger reversal integer precision exceeds the supported exact bound");
  }
  const fraction = match[2] ?? "";
  if (fraction.length > 18) {
    throw new RangeError("Ledger reversal amount scale exceeds the supported exact precision");
  }
  const coefficient = BigInt(match[1] + fraction);
  if (coefficient <= 0n) {
    throw new RangeError("Ledger reversal amount must be positive");
  }
  return { coefficient, scale: fraction.length };
}

function assertContext(
  value: ExactLedgerAmount,
  expected: { currency: string; sourceMinorDigits: number; currencyDefinitionReleaseId: string; amountScale: number },
  label: string,
): ParsedAmount {
  if (
    !value ||
    typeof value.currency !== "string" ||
    !/^[A-Z]{3}$/.test(value.currency) ||
    value.currency !== expected.currency
  ) {
    throw new TypeError(`${label} currency context does not match the original earning`);
  }
  if (
    typeof value.currencyDefinitionReleaseId !== "string" ||
    value.currencyDefinitionReleaseId.length < 1 ||
    value.currencyDefinitionReleaseId.length > 128 ||
    value.currencyDefinitionReleaseId !== value.currencyDefinitionReleaseId.trim() ||
    value.currencyDefinitionReleaseId !== expected.currencyDefinitionReleaseId
  ) {
    throw new TypeError(`${label} currency definition release ID does not match the original earning`);
  }
  if (
    !Number.isInteger(value.sourceMinorDigits) ||
    value.sourceMinorDigits < 0 ||
    value.sourceMinorDigits > 4 ||
    value.sourceMinorDigits !== expected.sourceMinorDigits
  ) {
    throw new TypeError(`${label} source precision context does not match the original earning`);
  }
  const parsed = parseCanonicalAmount(value.amount);
  if (parsed.scale !== expected.amountScale) {
    throw new TypeError(`${label} amount scale does not match the original earning`);
  }
  return parsed;
}

/**
 * Validate a proposed partial reversal against the original earning and all
 * previously appended reversals. Call only with server-resolved source context and authoritative ledger rows.
 * The release ID is an equality token; this helper does not resolve, authenticate,
 * or validate registry membership. Every amount is parsed as BigInt; no floating-point
 * or SQLite numeric SUM is used.
 */
export function validatePartialLedgerReversal(
  input: PartialReversalValidationInput,
): PartialReversalValidation {
  if (!input || !Array.isArray(input.priorReversals)) {
    throw new TypeError("Partial reversal input must include an original, candidate, and prior reversal array");
  }
  const { original, candidate } = input;
  if (
    !original ||
    typeof original.currency !== "string" ||
    !/^[A-Z]{3}$/.test(original.currency) ||
    !Number.isInteger(original.sourceMinorDigits) ||
    original.sourceMinorDigits < 0 ||
    original.sourceMinorDigits > 4 ||
    typeof original.currencyDefinitionReleaseId !== "string" ||
    original.currencyDefinitionReleaseId.length < 1 ||
    original.currencyDefinitionReleaseId.length > 128 ||
    original.currencyDefinitionReleaseId !== original.currencyDefinitionReleaseId.trim()
  ) {
    throw new TypeError("Original earning currency context is invalid");
  }

  const parsedOriginal = parseCanonicalAmount(original.amount);
  const context = {
    currency: original.currency,
    sourceMinorDigits: original.sourceMinorDigits,
    currencyDefinitionReleaseId: original.currencyDefinitionReleaseId,
    amountScale: parsedOriginal.scale,
  };

  let priorReversedCoefficient = 0n;
  for (const [index, reversal] of input.priorReversals.entries()) {
    const parsed = assertContext(reversal, context, `Prior reversal ${index + 1}`);
    priorReversedCoefficient += parsed.coefficient;
    if (priorReversedCoefficient > parsedOriginal.coefficient) {
      throw new RangeError("Prior reversals already exceed the original earning");
    }
  }

  const parsedCandidate = assertContext(candidate, context, "Candidate reversal");
  const cumulativeReversedCoefficient = priorReversedCoefficient + parsedCandidate.coefficient;
  if (cumulativeReversedCoefficient > parsedOriginal.coefficient) {
    throw new RangeError("Cumulative reversals cannot exceed the original earning");
  }

  return {
    ...context,
    originalCoefficient: parsedOriginal.coefficient,
    priorReversedCoefficient,
    candidateCoefficient: parsedCandidate.coefficient,
    cumulativeReversedCoefficient,
    remainingCoefficient: parsedOriginal.coefficient - cumulativeReversedCoefficient,
  };
}
