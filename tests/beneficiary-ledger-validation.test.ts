import { describe, expect, test } from "bun:test";
import {
  validateBeneficiaryLedgerReversals,
  type BeneficiaryLedgerValidationEntry,
} from "../src/lib/commerce/beneficiary-ledger-validation";

function earning(overrides: Partial<BeneficiaryLedgerValidationEntry> = {}): BeneficiaryLedgerValidationEntry {
  return {
    id: "earn-1",
    allocationId: "allocation-1",
    mechanism: "generation_tree",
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
  test("accepts one full reversal or multiple partial reversals within the original amount", () => {
    expect(validateBeneficiaryLedgerReversals([
      earning(),
      reversal({ amountUnits: "100" }),
    ])).toEqual({ entryCount: 2, reversalCount: 1 });

    expect(validateBeneficiaryLedgerReversals([
      earning(),
      reversal({ amountUnits: "15" }),
      reversal({ id: "reverse-2", idempotencyKey: "reverse-key-2", amountUnits: "25" }),
      reversal({ id: "reverse-3", idempotencyKey: "reverse-key-3", amountUnits: "60" }),
    ])).toEqual({ entryCount: 4, reversalCount: 3 });
  });

  test("rejects cumulative partial reversals above the original earning", () => {
    expect(() => validateBeneficiaryLedgerReversals([
      earning(),
      reversal({ amountUnits: "60" }),
      reversal({ id: "reverse-2", idempotencyKey: "reverse-key-2", amountUnits: "41" }),
    ])).toThrow("cumulative reversal amount must not exceed original earning");
  });

  test("uses exact BigInt arithmetic for very large reversal totals", () => {
    expect(() => validateBeneficiaryLedgerReversals([
      earning({ amountUnits: "900719925474099300000" }),
      reversal({ amountUnits: "900719925474099300000" }),
      reversal({ id: "reverse-2", idempotencyKey: "reverse-key-2", amountUnits: "1" }),
    ])).toThrow("cumulative reversal amount must not exceed original earning");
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

  test("rejects a reversal for another allocation, mechanism, beneficiary, or currency scale", () => {
    expect(() => validateBeneficiaryLedgerReversals([
      earning(),
      reversal({ allocationId: "allocation-2" }),
    ])).toThrow("original allocation, mechanism");
    expect(() => validateBeneficiaryLedgerReversals([
      earning(),
      reversal({ mechanism: "merchant_reroute" }),
    ])).toThrow("original allocation, mechanism");
    expect(() => validateBeneficiaryLedgerReversals([
      earning(),
      reversal({ beneficiaryId: "person-2" }),
    ])).toThrow("match original allocation, mechanism, beneficiary, and currency scale");
    expect(() => validateBeneficiaryLedgerReversals([
      earning(),
      reversal({ currency: "USD" }),
    ])).toThrow("match original allocation, mechanism, beneficiary, and currency scale");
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

  test("rejects entries that violate ledger schema invariants", () => {
    expect(() => validateBeneficiaryLedgerReversals([earning({ id: "" })])).toThrow("id must not be empty");
    expect(() => validateBeneficiaryLedgerReversals([earning({ allocationId: "" })])).toThrow("allocationId must not be empty");
    expect(() => validateBeneficiaryLedgerReversals([earning({ idempotencyKey: " " })])).toThrow("idempotencyKey must not be empty");
    expect(() => validateBeneficiaryLedgerReversals([earning({ currency: "EG" })])).toThrow("3-letter uppercase currency code");
    expect(() => validateBeneficiaryLedgerReversals([earning({ currency: "egp" })])).toThrow("3-letter uppercase currency code");
    expect(() => validateBeneficiaryLedgerReversals([earning({ currency: " E " })])).toThrow("3-letter uppercase currency code");
    expect(() => validateBeneficiaryLedgerReversals([earning({ currencyMinorExponent: 5 })])).toThrow("must be an integer from 0 to 4");
    expect(() => validateBeneficiaryLedgerReversals([earning({ unitsPerMinorUnit: "100" })])).toThrow("must be 100000000");
  });

  test("fails closed on adjustment entries until their policy is defined", () => {
    expect(() => validateBeneficiaryLedgerReversals([
      earning({ entryKind: "adjustment" }),
    ])).toThrow("approved policy");
  });
});
