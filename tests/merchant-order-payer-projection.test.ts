import { expect, test } from "bun:test";
import { projectMerchantOrderPayerFields } from "../src/lib/commerce/merchant-order-payer-projection";

const exactRow = {
  commission_payer_tahawy_rule_version: "commission-payer-v3-equal-125bp-tahawy",
  remaining_total_minor: 1_000,
  buyer_commission_minor: 12,
  seller_commission_minor: 12,
  buyer_payable_total_minor: 1_012,
  seller_net_minor: 988,
  remaining_total_commission_minor: null,
  remaining_seller_commission_minor: null,
  remaining_seller_net_minor: null,
  remaining_total_commission_tahawy: "2500000000",
  remaining_buyer_commission_tahawy: "1250000000",
  remaining_seller_commission_tahawy: "1250000000",
  remaining_seller_net_tahawy: null,
};

test("merchant dashboard exact payer projection masks every lossy minor field", () => {
  const projected = projectMerchantOrderPayerFields(exactRow);
  expect(projected.buyer_commission_minor).toBeNull();
  expect(projected.seller_commission_minor).toBeNull();
  expect(projected.buyer_payable_total_minor).toBeNull();
  expect(projected.seller_net_minor).toBeNull();
  expect(projected.remaining_total_commission_minor).toBeNull();
  expect(projected.remaining_seller_commission_minor).toBeNull();
  expect(projected.remaining_seller_net_minor).toBeNull();
  expect(projected.remaining_seller_net_tahawy).toBe("98750000000");
});

test("merchant dashboard clears all exact fields when the TAHAWY snapshot is incomplete or inconsistent", () => {
  const incomplete = projectMerchantOrderPayerFields({
    ...exactRow,
    remaining_buyer_commission_tahawy: null,
  });
  expect(incomplete.remaining_total_commission_tahawy).toBeNull();
  expect(incomplete.remaining_buyer_commission_tahawy).toBeNull();
  expect(incomplete.remaining_seller_commission_tahawy).toBeNull();
  expect(incomplete.remaining_seller_net_tahawy).toBeNull();

  const inconsistent = projectMerchantOrderPayerFields({
    ...exactRow,
    remaining_seller_commission_tahawy: "1250000001",
  });
  expect(inconsistent.remaining_total_commission_tahawy).toBeNull();
  expect(inconsistent.remaining_buyer_commission_tahawy).toBeNull();
  expect(inconsistent.remaining_seller_commission_tahawy).toBeNull();
  expect(inconsistent.remaining_seller_net_tahawy).toBeNull();
});

test("merchant dashboard never falls back to minor projections for an unknown payer version", () => {
  const projected = projectMerchantOrderPayerFields({
    ...exactRow,
    commission_payer_tahawy_rule_version: "unsupported-payer-version",
  });
  expect(projected.buyer_commission_minor).toBeNull();
  expect(projected.seller_commission_minor).toBeNull();
  expect(projected.buyer_payable_total_minor).toBeNull();
  expect(projected.seller_net_minor).toBeNull();
  expect(projected.remaining_total_commission_tahawy).toBeNull();
  expect(projected.remaining_buyer_commission_tahawy).toBeNull();
  expect(projected.remaining_seller_commission_tahawy).toBeNull();
  expect(projected.remaining_seller_net_tahawy).toBeNull();
});

test("merchant dashboard preserves legacy minor projections only when TAHAWY data is absent", () => {
  const projected = projectMerchantOrderPayerFields({
    ...exactRow,
    commission_payer_tahawy_rule_version: null,
    buyer_commission_minor: 13,
    seller_commission_minor: 12,
    buyer_payable_total_minor: 1_013,
    seller_net_minor: 988,
    remaining_total_commission_minor: 25,
    remaining_seller_commission_minor: 12,
    remaining_seller_net_minor: 988,
    remaining_total_commission_tahawy: null,
    remaining_buyer_commission_tahawy: null,
    remaining_seller_commission_tahawy: null,
  });
  expect(projected.buyer_commission_minor).toBe(13);
  expect(projected.seller_commission_minor).toBe(12);
  expect(projected.remaining_seller_commission_minor).toBe(12);
  expect(projected.remaining_seller_net_minor).toBe(988);
});

test("merchant dashboard rejects unversioned TAHAWY values without exposing either projection", () => {
  const projected = projectMerchantOrderPayerFields({
    ...exactRow,
    commission_payer_tahawy_rule_version: null,
  });
  expect(projected.buyer_commission_minor).toBeNull();
  expect(projected.remaining_total_commission_tahawy).toBeNull();
  expect(projected.remaining_seller_net_tahawy).toBeNull();
});
