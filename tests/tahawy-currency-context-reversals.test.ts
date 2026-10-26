import { describe, expect, test } from "bun:test";
import { summarizeTahawyAggregationByCurrencyContext } from "../src/lib/commerce/tahawy-aggregation";

describe("TAHAWY currency-context reversal isolation", () => {
  test("a reversal in one currency context cannot be offset by a claim in another", () => {
    expect(() => summarizeTahawyAggregationByCurrencyContext([
      {
        entry_kind: "claim",
        route_choice: "swenetr_threshold",
        amount_tahawy: "100000000",
        source_currency: "EGP",
        source_minor_digits: 2,
      },
      {
        entry_kind: "reversal",
        route_choice: "swenetr_threshold",
        amount_tahawy: "100000000",
        source_currency: "USD",
        source_minor_digits: 2,
      },
    ])).toThrow(/net cannot be negative/);
  });

  test("a reversal cannot be offset by a different precision context of the same currency", () => {
    expect(() => summarizeTahawyAggregationByCurrencyContext([
      {
        entry_kind: "claim",
        route_choice: "direct_live_currency",
        amount_tahawy: "100000000",
        source_currency: "EUR",
        source_minor_digits: 2,
      },
      {
        entry_kind: "reversal",
        route_choice: "direct_live_currency",
        amount_tahawy: "100000000",
        source_currency: "EUR",
        source_minor_digits: 3,
      },
    ])).toThrow(/net cannot be negative/);
  });

  test("allows exact reversals only inside their matching currency and precision context", () => {
    const summaries = summarizeTahawyAggregationByCurrencyContext([
      {
        entry_kind: "claim",
        route_choice: "swenetr_threshold",
        amount_tahawy: "300000000",
        source_currency: "EGP",
        source_minor_digits: 2,
      },
      {
        entry_kind: "reversal",
        route_choice: "swenetr_threshold",
        amount_tahawy: "100000000",
        source_currency: "EGP",
        source_minor_digits: 2,
      },
    ]);

    expect(summaries).toHaveLength(1);
    expect(summaries[0].summary.eligibleTahawyTotal).toBe(200000000n);
  });
});
