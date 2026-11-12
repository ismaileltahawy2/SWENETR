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
        source_currency_definition_release_id: "test-egp-release-1",
      },
      {
        entry_kind: "reversal",
        route_choice: "swenetr_threshold",
        amount_tahawy: "100000000",
        source_currency: "USD",
        source_minor_digits: 2,
        source_currency_definition_release_id: "test-usd-release-1",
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
        source_currency_definition_release_id: "test-eur-release-1",
      },
      {
        entry_kind: "reversal",
        route_choice: "direct_live_currency",
        amount_tahawy: "100000000",
        source_currency: "EUR",
        source_minor_digits: 3,
        source_currency_definition_release_id: "test-eur-release-1",
      },
    ])).toThrow(/net cannot be negative/);
  });


  test("a reversal cannot be offset by a different definition release with the same currency and precision", () => {
    expect(() => summarizeTahawyAggregationByCurrencyContext([
      {
        entry_kind: "claim",
        route_choice: "swenetr_threshold",
        amount_tahawy: "100000000",
        source_currency: "EGP",
        source_minor_digits: 2,
        source_currency_definition_release_id: "test-egp-release-1",
      },
      {
        entry_kind: "reversal",
        route_choice: "swenetr_threshold",
        amount_tahawy: "100000000",
        source_currency: "EGP",
        source_minor_digits: 2,
        source_currency_definition_release_id: "test-egp-release-2",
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
        source_currency_definition_release_id: "test-egp-release-1",
      },
      {
        entry_kind: "reversal",
        route_choice: "swenetr_threshold",
        amount_tahawy: "100000000",
        source_currency: "EGP",
        source_minor_digits: 2,
        source_currency_definition_release_id: "test-egp-release-1",
      },
    ]);

    expect(summaries).toHaveLength(1);
    expect(summaries[0].summary.eligibleTahawyTotal).toBe(200000000n);
  });
});
