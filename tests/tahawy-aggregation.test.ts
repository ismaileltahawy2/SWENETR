import { describe, expect, test } from "bun:test";
import {
  calculateTahawyAggregationPlan,
  PLANNED_SWENETR_CHOICE_THRESHOLD,
  TAHAWY_PER_CHOICE_THRESHOLD,
  TAHAWY_PER_PLANNED_SWENETR,
} from "../src/lib/commerce/tahawy-aggregation";

describe("non-issuing TAHAWY aggregation planning", () => {
  test("preserves sub-unit TAHAWY exactly", () => {
    expect(calculateTahawyAggregationPlan("99999999")).toEqual({
      eligibleTahawy: 99_999_999n,
      plannedSwenetrUnits: 0n,
      tahawyRemainder: 99_999_999n,
      choiceThresholdReached: false,
    });
  });

  test("plans one unit for each complete 100,000,000 TAHAWY block", () => {
    expect(calculateTahawyAggregationPlan("100000000")).toEqual({
      eligibleTahawy: 100_000_000n,
      plannedSwenetrUnits: 1n,
      tahawyRemainder: 0n,
      choiceThresholdReached: false,
    });
    expect(calculateTahawyAggregationPlan("250000001")).toEqual({
      eligibleTahawy: 250_000_001n,
      plannedSwenetrUnits: 2n,
      tahawyRemainder: 50_000_001n,
      choiceThresholdReached: false,
    });
  });

  test("signals the 100-unit choice threshold without issuing or settling", () => {
    expect(TAHAWY_PER_CHOICE_THRESHOLD).toBe(
      TAHAWY_PER_PLANNED_SWENETR * PLANNED_SWENETR_CHOICE_THRESHOLD,
    );
    expect(calculateTahawyAggregationPlan(TAHAWY_PER_CHOICE_THRESHOLD - 1n).choiceThresholdReached).toBe(false);
    expect(calculateTahawyAggregationPlan(TAHAWY_PER_CHOICE_THRESHOLD).choiceThresholdReached).toBe(true);
    expect(calculateTahawyAggregationPlan(TAHAWY_PER_CHOICE_THRESHOLD + 100_000_000n).plannedSwenetrUnits).toBe(101n);
  });

  test("supports arbitrary precision integer strings without floating-point loss", () => {
    const amount = "100000000000000000000000000000000000001";
    const plan = calculateTahawyAggregationPlan(amount);
    expect(plan.eligibleTahawy.toString()).toBe(amount);
    expect(plan.tahawyRemainder).toBe(1n);
  });

  test("rejects malformed or negative amounts", () => {
    for (const value of ["", "-1", "+1", "01", "1.0", "1e6", " 100 "]) {
      expect(() => calculateTahawyAggregationPlan(value)).toThrow(TypeError);
    }
    expect(() => calculateTahawyAggregationPlan(-1n)).toThrow(RangeError);
  });
});
