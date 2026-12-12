import { expect, test } from "bun:test";
import { projectCustomerOrderPayerFields } from "../src/lib/commerce/customer-order-payer-projection";

const exactRow = {
  commission_payer_tahawy_rule_version: "commission-payer-v3-equal-125bp-tahawy",
  remaining_total_minor: 1_000,
  buyer_commission_minor: 12,
  buyer_payable_total_minor: 1_012,
  remaining_total_commission_minor: null,
  remaining_buyer_commission_minor: null,
  remaining_buyer_payable_total_minor: null,
  remaining_total_commission_tahawy: "2500000000",
  remaining_buyer_commission_tahawy: "1250000000",
  remaining_seller_commission_tahawy: "1250000000",
  remaining_buyer_payable_total_tahawy: null,
  remaining_seller_net_tahawy: null,
};

test("customer order exact payer projection masks minor fields and derives exact TAHAWY payables", () => {
  const projected = projectCustomerOrderPayerFields(exactRow);
  expect(projected.buyer_commission_minor).toBeNull();
  expect(projected.buyer_payable_total_minor).toBeNull();
  expect(projected.remaining_total_commission_minor).toBeNull();
  expect(projected.remaining_buyer_commission_minor).toBeNull();
  expect(projected.remaining_buyer_payable_total_minor).toBeNull();
  expect(projected.remaining_buyer_payable_total_tahawy).toBe("101250000000");
  expect(projected.remaining_seller_net_tahawy).toBe("98750000000");
});

test("customer order exact payer projection clears all TAHAWY values on incomplete or inconsistent snapshots", () => {
  const incomplete = projectCustomerOrderPayerFields({
    ...exactRow,
    remaining_seller_commission_tahawy: null,
  });
  expect(incomplete.remaining_total_commission_tahawy).toBeNull();
  expect(incomplete.remaining_buyer_commission_tahawy).toBeNull();
  expect(incomplete.remaining_seller_commission_tahawy).toBeNull();
  expect(incomplete.remaining_buyer_payable_total_tahawy).toBeNull();
  expect(incomplete.remaining_seller_net_tahawy).toBeNull();

  const inconsistent = projectCustomerOrderPayerFields({
    ...exactRow,
    remaining_buyer_commission_tahawy: "1250000001",
  });
  expect(inconsistent.remaining_total_commission_tahawy).toBeNull();
  expect(inconsistent.remaining_buyer_commission_tahawy).toBeNull();
  expect(inconsistent.remaining_seller_commission_tahawy).toBeNull();
  expect(inconsistent.remaining_buyer_payable_total_tahawy).toBeNull();
  expect(inconsistent.remaining_seller_net_tahawy).toBeNull();
});

test("customer order unknown payer versions never fall back to minor or unvalidated TAHAWY values", () => {
  const projected = projectCustomerOrderPayerFields({
    ...exactRow,
    commission_payer_tahawy_rule_version: "unsupported-payer-version",
  });
  expect(projected.buyer_commission_minor).toBeNull();
  expect(projected.buyer_payable_total_minor).toBeNull();
  expect(projected.remaining_total_commission_tahawy).toBeNull();
  expect(projected.remaining_buyer_commission_tahawy).toBeNull();
  expect(projected.remaining_seller_commission_tahawy).toBeNull();
  expect(projected.remaining_buyer_payable_total_tahawy).toBeNull();
  expect(projected.remaining_seller_net_tahawy).toBeNull();
});

test("customer legacy orders retain minor fields only when no TAHAWY snapshot exists", () => {
  const projected = projectCustomerOrderPayerFields({
    ...exactRow,
    commission_payer_tahawy_rule_version: null,
    buyer_commission_minor: 13,
    buyer_payable_total_minor: 1_013,
    remaining_total_commission_minor: 25,
    remaining_buyer_commission_minor: 13,
    remaining_buyer_payable_total_minor: 1_013,
    remaining_total_commission_tahawy: null,
    remaining_buyer_commission_tahawy: null,
    remaining_seller_commission_tahawy: null,
  });
  expect(projected.buyer_commission_minor).toBe(13);
  expect(projected.buyer_payable_total_minor).toBe(1_013);
  expect(projected.remaining_buyer_commission_minor).toBe(13);
  expect(projected.remaining_buyer_payable_total_minor).toBe(1_013);
});

test("customer unversioned TAHAWY values cannot fall back to legacy minor projections", () => {
  const projected = projectCustomerOrderPayerFields({
    ...exactRow,
    commission_payer_tahawy_rule_version: null,
  });
  expect(projected.buyer_commission_minor).toBeNull();
  expect(projected.buyer_payable_total_minor).toBeNull();
  expect(projected.remaining_total_commission_tahawy).toBeNull();
  expect(projected.remaining_seller_net_tahawy).toBeNull();
});
