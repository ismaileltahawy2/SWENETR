import { expect, test } from "bun:test";
import { orderPayerResponseFields } from "../src/lib/commerce/order-payer-response";

const exactPayerRow = {
  total_minor: 1_000,
  currency_minor_unit_precision: 2,
  buyer_commission_minor: 12,
  seller_commission_minor: 12,
  buyer_payable_total_minor: 1_012,
  commission_payer_tahawy_rule_version: "commission-payer-v3-equal-125bp-tahawy",
  commission_total_tahawy: "2500000000",
  buyer_commission_tahawy: "1250000000",
  seller_commission_tahawy: "1250000000",
};

test("exact payer response uses TAHAWY authority and suppresses lossy minor projections", () => {
  expect(orderPayerResponseFields(exactPayerRow)).toEqual({
    currencyMinorUnitPrecision: 2,
    buyerCommissionMinor: null,
    sellerCommissionMinor: null,
    buyerPayableTotalMinor: null,
    commissionPayerTahawyRuleVersion: "commission-payer-v3-equal-125bp-tahawy",
    commissionTotalTahawy: "2500000000",
    buyerCommissionTahawy: "1250000000",
    sellerCommissionTahawy: "1250000000",
    buyerPayableTotalTahawy: "101250000000",
    sellerNetTahawy: "98750000000",
  });
});

test("exact payer response rejects incomplete TAHAWY fields instead of falling back to minor projections", () => {
  expect(() => orderPayerResponseFields({
    ...exactPayerRow,
    commission_total_tahawy: null,
  })).toThrow("exact TAHAWY payer response is incomplete or noncanonical");
  expect(() => orderPayerResponseFields({
    ...exactPayerRow,
    buyer_commission_tahawy: null,
  })).toThrow("exact TAHAWY payer response is incomplete or noncanonical");
});

test("exact payer response rejects unsupported non-null payer versions", () => {
  expect(() => orderPayerResponseFields({
    ...exactPayerRow,
    commission_payer_tahawy_rule_version: "unsupported-payer-version",
  })).toThrow("unsupported TAHAWY payer response version");
});

test("legacy response uses only its recorded minor projection when no TAHAWY version exists", () => {
  expect(orderPayerResponseFields({
    ...exactPayerRow,
    buyer_commission_minor: 13,
    seller_commission_minor: 12,
    buyer_payable_total_minor: 1_013,
    commission_payer_tahawy_rule_version: null,
    commission_total_tahawy: null,
    buyer_commission_tahawy: null,
    seller_commission_tahawy: null,
  })).toEqual({
    currencyMinorUnitPrecision: 2,
    buyerCommissionMinor: 13,
    sellerCommissionMinor: 12,
    buyerPayableTotalMinor: 1_013,
    commissionPayerTahawyRuleVersion: null,
    commissionTotalTahawy: null,
    buyerCommissionTahawy: null,
    sellerCommissionTahawy: null,
    buyerPayableTotalTahawy: null,
    sellerNetTahawy: null,
  });
});

test("unversioned TAHAWY values cannot silently fall back to legacy minor projections", () => {
  expect(() => orderPayerResponseFields({
    ...exactPayerRow,
    commission_payer_tahawy_rule_version: null,
  })).toThrow("unversioned TAHAWY payer response data");
});
