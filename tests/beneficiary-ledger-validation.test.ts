import { describe, expect, test } from "bun:test";
import {
  validateBeneficiaryLedgerReversals,
  type BeneficiaryLedgerValidationEntry,
} from "../src/lib/commerce/beneficiary-ledger-validation";

function earning(overrides: Partial<BeneficiaryLedgerValidationEntry> = {}): BeneficiaryLedgerValidationEntry {
  return {
    id: "earn-1",
    beneficiaryId: "person-1",
    currency: "EGP",
    currencyMinorExponent: 2,
    unitsPerMinorUnit: "100000000",
    scaleVersion: "internal-units-per-minor-v1",
    entryKind: "earning",
    amountUnits: "100",
    idempotencyKey: "earn-key",
    reversesEntryId: null,
    ...overrides,
  };
}

function reversal(overrides: Partial<BeneficiaryLedgerValidationEntry> = {}): BeneficiaryLedgerValidationEntry {
  return {
    ...earning(),
    id: "reverse-1",
    entryKind: "reversal",
    amountUnits: "40",
    idempotencyKey: "reverse-key",
    reversesEntryId: "earn-1",
    ...overrides,
  };
}

describe("beneficiary ledger reversal validation", () => {
  test("accepts multiple partial reversals up to the original earning", () => {
    expect(validateBeneficiaryLedgerReversals([
      earning(),
      reversal(),
      reversal({ id: "reverse-2", idempotencyKey: "reverse-key-2", amountUnits: "60" }),
    ])).toEqual({ entryCount: 3, reversalCount: 2 });
  });

  test("rejects cumulative reversals above the original earning", () => {
    expect(() => validateBeneficiaryLedgerReversals([
      earning(),
      reversal(),
      reversal({ id: "reverse-2", idempotencyKey: "reverse-key-2", amountUnits: "61" }),
    ])).toThrow("cumulative reversals exceed");
  });

  test("rejects missing or non-earning reversal targets", () => {
    expect(() => validateBeneficiaryLedgerReversals([
      reversal({ reversesEntryId: "missing" }),
    ])).toThrow("must reference an earning");
    expect(() => validateBeneficiaryLedgerReversals([
      earning(),
      reversal({ reversesEntryId: "reverse-1" }),
    ])).toThrow("must reference an earning");
  });

  test("rejects a reversal for another beneficiary or currency scale", () => {
    expect(() => validateBeneficiaryLedgerReversals([
      earning(),
      reversal({ beneficiaryId: "person-2" }),
    ])).toThrow("match original beneficiary");
    expect(() => validateBeneficiaryLedgerReversals([
      earning(),
      reversal({ currency: "USD" }),
    ])).toThrow("match original beneficiary");
  });

  test("rejects duplicate ids, idempotency keys, and non-canonical amounts", () => {
    expect(() => validateBeneficiaryLedgerReversals([earning(), earning()])).toThrow("duplicate ledger entry id");
    expect(() => validateBeneficiaryLedgerReversals([
      earning(),
      reversal(),
      reversal({ id: "reverse-2" }),
    ])).toThrow("duplicate idempotency key");
    expect(() => validateBeneficiaryLedgerReversals([
      earning({ amountUnits: "010" }),
    ])).toThrow(TypeError);
  });

  test("fails closed on adjustment entries until their policy is defined", () => {
    expect(() => validateBeneficiaryLedgerReversals([
      earning({ entryKind: "adjustment" }),
    ])).toThrow("approved policy");
  });
});
