import { expect, test } from "bun:test";
import {
  canOriginMerchantMutateStockoutReferral,
  hasExactProductAndPriceMatch,
  isEligibleForAssociation,
  isEligibleForStockoutReferral,
  shouldHideProductAfterReferralLimit,
} from "../src/lib/commerce/stockout-referral-eligibility";

const exactProduct = {
  canonicalProductKey: '["brand","model","variant","spec","color","new"]',
  manufacturingYear: "2025",
  priceMinor: 125000,
  currency: "EGP",
};

test("stock-out referral requires zero stock, verified identity, three confirmed sales and remaining referral attempts", () => {
  const valid = {
    stock: 0,
    confirmedFulfilledSalesForExactProduct: 3,
    referralCountForProduct: 0,
    productIdentityVerified: true,
  };
  expect(isEligibleForStockoutReferral(valid)).toBe(true);
  expect(isEligibleForStockoutReferral({ ...valid, stock: 1 })).toBe(false);
  expect(isEligibleForStockoutReferral({ ...valid, productIdentityVerified: false })).toBe(false);
  expect(isEligibleForStockoutReferral({ ...valid, confirmedFulfilledSalesForExactProduct: 2 })).toBe(false);
  expect(isEligibleForStockoutReferral({ ...valid, referralCountForProduct: 3 })).toBe(false);
});

test("the origin merchant cannot cancel or change the system-created referral route", () => {
  expect(canOriginMerchantMutateStockoutReferral()).toBe(false);
});

test("third referral exhausts the limit and the product should be hidden from the merchant listing", () => {
  expect(shouldHideProductAfterReferralLimit(2)).toBe(false);
  expect(shouldHideProductAfterReferralLimit(3)).toBe(true);
  expect(shouldHideProductAfterReferralLimit(4)).toBe(true);
});

test("Association eligibility requires three confirmed sales, verified exact identity, exact price and another merchant", () => {
  const valid = {
    confirmedFulfilledSalesForExactProduct: 3,
    productIdentityVerified: true,
    exactProductAndPriceMatch: true,
    merchantIsOriginalSeller: false,
  };
  expect(isEligibleForAssociation(valid)).toBe(true);
  expect(isEligibleForAssociation({ ...valid, confirmedFulfilledSalesForExactProduct: 2 })).toBe(false);
  expect(isEligibleForAssociation({ ...valid, exactProductAndPriceMatch: false })).toBe(false);
  expect(isEligibleForAssociation({ ...valid, merchantIsOriginalSeller: true })).toBe(false);
});

test("exact match rejects differences in manufacturing year, listed price, currency or product identity", () => {
  expect(hasExactProductAndPriceMatch(exactProduct, { ...exactProduct })).toBe(true);
  expect(hasExactProductAndPriceMatch(exactProduct, { ...exactProduct, manufacturingYear: "2024" })).toBe(false);
  expect(hasExactProductAndPriceMatch(exactProduct, { ...exactProduct, priceMinor: 125001 })).toBe(false);
  expect(hasExactProductAndPriceMatch(exactProduct, { ...exactProduct, currency: "USD" })).toBe(false);
  expect(hasExactProductAndPriceMatch(exactProduct, { ...exactProduct, canonicalProductKey: "different-product" })).toBe(false);
});

test("missing exact fields do not grant eligibility", () => {
  expect(hasExactProductAndPriceMatch(
    { ...exactProduct, manufacturingYear: "" },
    { ...exactProduct, manufacturingYear: "" },
  )).toBe(false);
  expect(hasExactProductAndPriceMatch(
    { ...exactProduct, canonicalProductKey: "" },
    exactProduct,
  )).toBe(false);
});
