import { describe, expect, test } from "bun:test";
import { calculateBeneficiaryPeriodTotals } from "../src/lib/commerce/beneficiary-period";

describe("exact beneficiary monthly carry-forward arithmetic", () => {
  test("carries opening fractional units forward and reconciles earnings and reversals", () => {
    expect(calculateBeneficiaryPeriodTotals({
      openingBalanceUnits: "50000001",
      earnedAmountsUnits: ["100000000", "7"],
      reversedAmountsUnits: ["20000000"],
    })).toEqual({
      openingBalanceUnits: "50000001",
      earnedUnits: "100000007",
      reversedUnits: "20000000",
      closingBalanceUnits: "130000008",
    });
  });

  test("uses BigInt arithmetic for totals beyond Number.MAX_SAFE_INTEGER", () => {
    expect(calculateBeneficiaryPeriodTotals({
      openingBalanceUnits: "900719925474099312345678",
      earnedAmountsUnits: ["999999999999999999999999", "1"],
      reversedAmountsUnits: ["123456789012345678901234"],
    }).closingBalanceUnits).toBe("1777263136461759634444444");
  });

  test("keeps separate calls independent so beneficiaries or currencies cannot be mixed by this helper", () => {
    const beneficiaryA = calculateBeneficiaryPeriodTotals({
      openingBalanceUnits: "10", earnedAmountsUnits: ["5"], reversedAmountsUnits: [],
    });
    const beneficiaryB = calculateBeneficiaryPeriodTotals({
      openingBalanceUnits: "100", earnedAmountsUnits: ["20"], reversedAmountsUnits: [],
    });
    expect(beneficiaryA.closingBalanceUnits).toBe("15");
    expect(beneficiaryB.closingBalanceUnits).toBe("120");
  });

  test("rejects over-reversals rather than clamping or transferring the deficit to surplus", () => {
    expect(() => calculateBeneficiaryPeriodTotals({
      openingBalanceUnits: "5", earnedAmountsUnits: ["2"], reversedAmountsUnits: ["8"],
    })).toThrow("reversals exceed");
  });

  test("rejects non-canonical or negative decimal strings", () => {
    for (const invalid of ["", "-1", "01", "1.0", "1e3", " 2"]) {
      expect(() => calculateBeneficiaryPeriodTotals({
        openingBalanceUnits: invalid, earnedAmountsUnits: [], reversedAmountsUnits: [],
      })).toThrow(TypeError);
    }
  });

  test("preserves an empty period balance exactly", () => {
    expect(calculateBeneficiaryPeriodTotals({
      openingBalanceUnits: "0", earnedAmountsUnits: [], reversedAmountsUnits: [],
    }).closingBalanceUnits).toBe("0");
  });
});
