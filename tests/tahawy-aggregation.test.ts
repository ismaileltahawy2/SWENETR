import { describe, expect, test } from "bun:test";
import {
  calculateTahawyAggregationPlan,
  PLANNED_SWENETR_CHOICE_THRESHOLD,
  TAHAWY_PER_CHOICE_THRESHOLD,
  TAHAWY_PER_PLANNED_SWENETR,
  summarizeTahawyAggregationLedger,
  summarizeTahawyAggregationByCurrencyContext,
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

  test("does not combine direct-live-currency claims into the SWENETR threshold", () => {
    const summary = summarizeTahawyAggregationLedger([
      { entry_kind: "claim", route_choice: "swenetr_threshold", amount_tahawy: "5000000000" },
      { entry_kind: "claim", route_choice: "direct_live_currency", amount_tahawy: "5000000000" },
    ] as const);
    expect(summary.thresholdPathTahawy).toBe(5_000_000_000n);
    expect(summary.liveCurrencyChoiceTahawy).toBe(5_000_000_000n);
    expect(summary.eligibleTahawyTotal).toBe(TAHAWY_PER_CHOICE_THRESHOLD);
    expect(summary.plan.plannedSwenetrUnits).toBe(50n);
    expect(summary.plan.choiceThresholdReached).toBe(false);
  });

  test("subtracts compensating reversals without deleting original claims", () => {
    const summary = summarizeTahawyAggregationLedger([
      { entry_kind: "claim", route_choice: "swenetr_threshold", amount_tahawy: "10000000000" },
      { entry_kind: "reversal", route_choice: "swenetr_threshold", amount_tahawy: "1000000000" },
    ] as const);
    expect(summary.eligibleTahawyTotal).toBe(9_000_000_000n);
    expect(summary.plan.choiceThresholdReached).toBe(false);
    expect(() => summarizeTahawyAggregationLedger([
      { entry_kind: "reversal", route_choice: "swenetr_threshold", amount_tahawy: "1" },
    ] as const)).toThrow(RangeError);
  });

  test("fails closed on invalid persisted ledger enum values", () => {
    expect(() => summarizeTahawyAggregationLedger([
      { entry_kind: "unexpected", route_choice: "swenetr_threshold", amount_tahawy: "1" },
    ] as never)).toThrow(TypeError);
    expect(() => summarizeTahawyAggregationLedger([
      { entry_kind: "claim", route_choice: "unknown_route", amount_tahawy: "1" },
    ] as never)).toThrow(TypeError);
  });

  test("rejects malformed or negative amounts", () => {
    for (const value of ["", "-1", "+1", "01", "1.0", "1e6", " 100 "]) {
      expect(() => calculateTahawyAggregationPlan(value)).toThrow(TypeError);
    }
    expect(() => calculateTahawyAggregationPlan(-1n)).toThrow(RangeError);
  });
});


describe("currency-scoped TAHAWY aggregation", () => {
  test("never combines balances from different source currencies", () => {
    const summaries = summarizeTahawyAggregationByCurrencyContext([
      { entry_kind: "claim", route_choice: "swenetr_threshold", amount_tahawy: "5000000000", source_currency: "EGP", source_minor_digits: 2 },
      { entry_kind: "claim", route_choice: "direct_live_currency", amount_tahawy: "5000000000", source_currency: "USD", source_minor_digits: 2 },
      { entry_kind: "reversal", route_choice: "swenetr_threshold", amount_tahawy: "1000000000", source_currency: "EGP", source_minor_digits: 2 },
    ] as const);
    expect(summaries).toHaveLength(2);
    expect(summaries[0].sourceCurrency).toBe("EGP");
    expect(summaries[0].summary.eligibleTahawyTotal).toBe(4_000_000_000n);
    expect(summaries[0].summary.plan.choiceThresholdReached).toBe(false);
    expect(summaries[1].sourceCurrency).toBe("USD");
    expect(summaries[1].summary.eligibleTahawyTotal).toBe(5_000_000_000n);
    expect(summaries[1].summary.plan.choiceThresholdReached).toBe(false);
  });

  test("keeps a 500-unit mixed-currency example partitioned by original currency", () => {
    const summaries = summarizeTahawyAggregationByCurrencyContext([
      { entry_kind: "claim", route_choice: "swenetr_threshold", amount_tahawy: "125", source_currency: "USD", source_minor_digits: 2 },
      { entry_kind: "claim", route_choice: "swenetr_threshold", amount_tahawy: "200", source_currency: "EUR", source_minor_digits: 2 },
      { entry_kind: "claim", route_choice: "direct_live_currency", amount_tahawy: "175", source_currency: "SAR", source_minor_digits: 2 },
    ] as const);

    expect(summaries).toHaveLength(3);
    expect(summaries.map((item) => [item.sourceCurrency, item.summary.eligibleTahawyTotal])).toEqual([
      ["EUR", 200n],
      ["SAR", 175n],
      ["USD", 125n],
    ]);
    // The display/reporting layer must not mistake the 500 source-context units
    // for one currency-denominated wallet balance or one SWENETR conversion base.
    expect(summaries.reduce((total, item) => total + item.summary.eligibleTahawyTotal, 0n)).toBe(500n);
  });

  test("keeps conflicting precision metadata in separate contexts", () => {
    const summaries = summarizeTahawyAggregationByCurrencyContext([
      { entry_kind: "claim", route_choice: "swenetr_threshold", amount_tahawy: "7000000000", source_currency: "EUR", source_minor_digits: 2 },
      { entry_kind: "claim", route_choice: "swenetr_threshold", amount_tahawy: "7000000000", source_currency: "EUR", source_minor_digits: 3 },
    ] as const);
    expect(summaries).toHaveLength(2);
    expect(summaries.map((item) => item.sourceMinorDigits)).toEqual([2, 3]);
    expect(summaries[0].summary.eligibleTahawyTotal).toBe(7_000_000_000n);
    expect(summaries[1].summary.eligibleTahawyTotal).toBe(7_000_000_000n);
  });

  test("fails closed on malformed currency context", () => {
    expect(() => summarizeTahawyAggregationByCurrencyContext([
      { entry_kind: "claim", route_choice: "swenetr_threshold", amount_tahawy: "1", source_currency: "egp", source_minor_digits: 2 },
    ])).toThrow(TypeError);
    expect(() => summarizeTahawyAggregationByCurrencyContext([
      { entry_kind: "claim", route_choice: "swenetr_threshold", amount_tahawy: "1", source_currency: "EGP", source_minor_digits: 5 },
    ])).toThrow(TypeError);
  });
});
