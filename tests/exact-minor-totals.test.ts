import { expect, test } from "bun:test";
import { aggregateBudgetSurplusMinorTotals, aggregateCurrencyMinorTotals, CurrencyMinorTotalAccumulator } from "../src/lib/commerce/exact-minor-totals";

test("Budget Surplus totals group by currency, bucket and precision", () => {
  expect(aggregateBudgetSurplusMinorTotals([
    { currency: "EGP", bucket_key: "referral", currency_minor_digits: 2, amount_minor_text: "25" },
    { currency: "EGP", bucket_key: "referral", currency_minor_digits: 2, amount_minor_text: "75" },
    { currency: "JPY", bucket_key: "referral", currency_minor_digits: 0, amount_minor_text: "12" },
    { currency: "EGP", bucket_key: "association", currency_minor_digits: 2, amount_minor_text: "7" },
  ])).toEqual([
    { currency: "EGP", bucket_key: "association", currency_minor_digits: 2, amount_minor_exact: "7", amount_minor: 7, entries: 1 },
    { currency: "EGP", bucket_key: "referral", currency_minor_digits: 2, amount_minor_exact: "100", amount_minor: 100, entries: 2 },
    { currency: "JPY", bucket_key: "referral", currency_minor_digits: 0, amount_minor_exact: "12", amount_minor: 12, entries: 1 },
  ]);
});

test("Budget Surplus totals remain exact above JavaScript safe integer range", () => {
  const max = BigInt(Number.MAX_SAFE_INTEGER).toString();
  const [total] = aggregateBudgetSurplusMinorTotals([
    { currency: "EGP", bucket_key: "referral", currency_minor_digits: 2, amount_minor_text: max },
    { currency: "EGP", bucket_key: "referral", currency_minor_digits: 2, amount_minor_text: max },
  ]);
  expect(total).toEqual({
    currency: "EGP",
    bucket_key: "referral",
    currency_minor_digits: 2,
    amount_minor_exact: (BigInt(max) * 2n).toString(),
    amount_minor: null,
    entries: 2,
  });
});

test("Budget Surplus exact aggregation rejects malformed source facts", () => {
  expect(() => aggregateBudgetSurplusMinorTotals([
    { currency: "EGP", bucket_key: "referral", currency_minor_digits: 2, amount_minor_text: "-1" },
  ])).toThrow("Invalid Budget Surplus minor-unit amount");
  expect(() => aggregateBudgetSurplusMinorTotals([
    { currency: "EGP", bucket_key: "referral", currency_minor_digits: 2, amount_minor_text: "0" },
  ])).toThrow("Invalid Budget Surplus minor-unit amount");
  expect(() => aggregateBudgetSurplusMinorTotals([
    { currency: "EGP", bucket_key: "referral", currency_minor_digits: 5, amount_minor_text: "1" },
  ])).toThrow("Invalid Budget Surplus currency precision");
});


test("merchant sales aggregation conserves totals beyond Number.MAX_SAFE_INTEGER", () => {
  const maximum = BigInt(Number.MAX_SAFE_INTEGER).toString();
  expect(aggregateCurrencyMinorTotals([
    { currency: "EGP", currency_minor_digits: 2, amount_minor_text: maximum },
    { currency: "EGP", currency_minor_digits: 2, amount_minor_text: maximum },
    { currency: "EGP", currency_minor_digits: null, amount_minor_text: "5" },
    { currency: "JPY", currency_minor_digits: 0, amount_minor_text: "12" },
  ])).toEqual([
    { currency: "EGP", currency_minor_digits: null, amount_minor_exact: "5", amount_minor: 5, entries: 1 },
    { currency: "EGP", currency_minor_digits: 2, amount_minor_exact: (BigInt(maximum) * 2n).toString(), amount_minor: null, entries: 2 },
    { currency: "JPY", currency_minor_digits: 0, amount_minor_exact: "12", amount_minor: 12, entries: 1 },
  ]);
});

test("merchant sales aggregation rejects malformed source amounts and precision", () => {
  expect(() => aggregateCurrencyMinorTotals([
    { currency: "EGP", currency_minor_digits: 2, amount_minor_text: "-1" },
  ])).toThrow(/minor-unit amount/);
  expect(() => aggregateCurrencyMinorTotals([
    { currency: "EGP", currency_minor_digits: 5, amount_minor_text: "1" },
  ])).toThrow(/precision/);
});


test("currency total accumulator combines bounded pages without retaining source rows", () => {
  const accumulator = new CurrencyMinorTotalAccumulator();
  accumulator.addRows([
    { currency: "EGP", currency_minor_digits: 2, amount_minor_text: "9007199254740991" },
    { currency: "JPY", currency_minor_digits: 0, amount_minor_text: "10" },
  ]);
  accumulator.addRows([
    { currency: "EGP", currency_minor_digits: 2, amount_minor_text: "9007199254740991" },
    { currency: "JPY", currency_minor_digits: 0, amount_minor_text: "5" },
  ]);
  expect(accumulator.totals()).toEqual([
    { currency: "EGP", currency_minor_digits: 2, amount_minor_exact: "18014398509481982", amount_minor: null, entries: 2 },
    { currency: "JPY", currency_minor_digits: 0, amount_minor_exact: "15", amount_minor: 15, entries: 2 },
  ]);
});
