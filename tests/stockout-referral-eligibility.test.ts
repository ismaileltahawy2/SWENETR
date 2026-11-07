import { expect, test } from "bun:test";
import {
canOriginMerchantMutateStockoutReferral,
hasExactProductMatch,
isEligibleForAssociation,
isEligibleForStockoutReferral,
shouldHideProductAfterReferralLimit,
MAX_STOCKOUT_REFERRALS_PER_PRODUCT,
REQUIRED_CONFIRMED_SALES_FOR_ASSOCIATION,
REQUIRED_CONFIRMED_SALES_FOR_REFERRAL,
type ExactProductMatch,
} from "../src/lib/commerce/stockout-referral-eligibility";

const exactProduct: ExactProductMatch = {
canonicalProductKey: '["brand","model","variant","spec","color","new"]',
specifications: {
brand: "Acme",
model: "Phone X",
manufacturingYear: "2025",
color: "Black",
condition: "new",
},
};

test("exports the required eligibility thresholds", () => {
expect(MAX_STOCKOUT_REFERRALS_PER_PRODUCT).toBe(3);
expect(REQUIRED_CONFIRMED_SALES_FOR_REFERRAL).toBe(3);
expect(REQUIRED_CONFIRMED_SALES_FOR_ASSOCIATION).toBe(3);
});

test("stockout referral requires zero stock, verified identity, and three fulfilled sales", () => {
expect(
isEligibleForStockoutReferral({
stock: 0,
confirmedFulfilledSalesForExactProduct: 3,
referralCountForProduct: 0,
productIdentityVerified: true,
}),
).toBe(true);
});

test("stockout referral rejects positive or negative stock", () => {
for (const stock of [1, 5, -1]) {
expect(
isEligibleForStockoutReferral({
stock,
confirmedFulfilledSalesForExactProduct: 3,
referralCountForProduct: 0,
productIdentityVerified: true,
}),
).toBe(false);
}
});

test("stockout referral rejects fewer than three fulfilled sales", () => {
for (const sales of [0, 1, 2]) {
expect(
isEligibleForStockoutReferral({
stock: 0,
confirmedFulfilledSalesForExactProduct: sales,
referralCountForProduct: 0,
productIdentityVerified: true,
}),
).toBe(false);
}
});

test("stockout referral rejects unverified product identity", () => {
expect(
isEligibleForStockoutReferral({
stock: 0,
confirmedFulfilledSalesForExactProduct: 3,
referralCountForProduct: 0,
productIdentityVerified: false,
}),
).toBe(false);
});

test("stockout referral allows attempts zero through two only", () => {
for (const referralCount of [0, 1, 2]) {
expect(
isEligibleForStockoutReferral({
stock: 0,
confirmedFulfilledSalesForExactProduct: 3,
referralCountForProduct: referralCount,
productIdentityVerified: true,
}),
).toBe(true);
}

for (const referralCount of [3, 4, -1]) {
expect(
isEligibleForStockoutReferral({
stock: 0,
confirmedFulfilledSalesForExactProduct: 3,
referralCountForProduct: referralCount,
productIdentityVerified: true,
}),
).toBe(false);
}
});

test("stockout referral rejects invalid numeric values", () => {
for (const sales of [NaN, Infinity, 2.5]) {
expect(
isEligibleForStockoutReferral({
stock: 0,
confirmedFulfilledSalesForExactProduct: sales,
referralCountForProduct: 0,
productIdentityVerified: true,
}),
).toBe(false);
}

for (const referralCount of [NaN, Infinity, 1.5]) {
expect(
isEligibleForStockoutReferral({
stock: 0,
confirmedFulfilledSalesForExactProduct: 3,
referralCountForProduct: referralCount,
productIdentityVerified: true,
}),
).toBe(false);
}
});

test("the product is hidden once the third referral is reached", () => {
expect(shouldHideProductAfterReferralLimit(2)).toBe(false);
expect(shouldHideProductAfterReferralLimit(3)).toBe(true);
expect(shouldHideProductAfterReferralLimit(4)).toBe(true);
});

test("invalid referral counts do not trigger the hide rule", () => {
for (const referralCount of [-1, NaN, Infinity, 2.5]) {
expect(shouldHideProductAfterReferralLimit(referralCount)).toBe(false);
}
});

test("the origin merchant cannot mutate a stockout referral", () => {
expect(canOriginMerchantMutateStockoutReferral()).toBe(false);
});

test("exact product match accepts identical canonical identity and specifications", () => {
expect(hasExactProductMatch(exactProduct, { ...exactProduct })).toBe(true);
});

test("exact product match rejects manufacturing-year differences", () => {
const differentYear: ExactProductMatch = {
...exactProduct,
specifications: {
...exactProduct.specifications!,
manufacturingYear: "2024",
},
};

expect(hasExactProductMatch(differentYear, exactProduct)).toBe(false);
});

test("exact product match rejects color, model, and condition differences", () => {
const differentColor: ExactProductMatch = {
...exactProduct,
specifications: {
...exactProduct.specifications!,
color: "White",
},
};

const differentModel: ExactProductMatch = {
...exactProduct,
specifications: {
...exactProduct.specifications!,
model: "Phone Y",
},
};

const differentCondition: ExactProductMatch = {
...exactProduct,
specifications: {
...exactProduct.specifications!,
condition: "used",
},
};

expect(hasExactProductMatch(differentColor, exactProduct)).toBe(false);
expect(hasExactProductMatch(differentModel, exactProduct)).toBe(false);
expect(hasExactProductMatch(differentCondition, exactProduct)).toBe(false);
});

test("exact product match rejects different canonical identities", () => {
expect(
hasExactProductMatch(
{ ...exactProduct, canonicalProductKey: "different-product" },
exactProduct,
),
).toBe(false);
});

test("price differences do not affect product identity matching", () => {
// Price is deliberately not part of the identity specification object.
const candidate = {
...exactProduct,
listedPrice: 500,
};

const source = {
...exactProduct,
listedPrice: 750,
};

expect(
hasExactProductMatch(
candidate as ExactProductMatch,
source as ExactProductMatch,
),
).toBe(true);
});

test("missing or blank specification values do not establish an exact match", () => {
const blankYear: ExactProductMatch = {
...exactProduct,
specifications: {
...exactProduct.specifications!,
manufacturingYear: "",
},
};

const blankModel: ExactProductMatch = {
...exactProduct,
specifications: {
...exactProduct.specifications!,
model: "   ",
},
};

const nullColor: ExactProductMatch = {
...exactProduct,
specifications: {
...exactProduct.specifications!,
color: null,
},
};

expect(hasExactProductMatch(blankYear, exactProduct)).toBe(false);
expect(hasExactProductMatch(blankModel, exactProduct)).toBe(false);
expect(hasExactProductMatch(nullColor, exactProduct)).toBe(false);
});

test("non-scalar runtime specification values fail closed", () => {
  const malformedObject: ExactProductMatch = {
    ...exactProduct,
    specifications: {
      ...exactProduct.specifications!,
      model: { value: "Phone X" } as unknown as string,
    },
  };
  const malformedArray: ExactProductMatch = {
    ...exactProduct,
    specifications: {
      ...exactProduct.specifications!,
      model: ["Phone X"] as unknown as string,
    },
  };

  expect(hasExactProductMatch(malformedObject, malformedObject)).toBe(false);
  expect(hasExactProductMatch(malformedArray, malformedArray)).toBe(false);
});

test("missing, null, or empty specification objects fail closed", () => {
const missingSpecifications = {
canonicalProductKey: exactProduct.canonicalProductKey,
} as ExactProductMatch;

const nullSpecifications: ExactProductMatch = {
canonicalProductKey: exactProduct.canonicalProductKey,
specifications: null,
};

const emptySpecifications: ExactProductMatch = {
canonicalProductKey: exactProduct.canonicalProductKey,
specifications: {},
};

const undefinedSpecifications: ExactProductMatch = {
canonicalProductKey: exactProduct.canonicalProductKey,
specifications: undefined,
};

expect(
hasExactProductMatch(missingSpecifications, exactProduct),
).toBe(false);
expect(
hasExactProductMatch(nullSpecifications, exactProduct),
).toBe(false);
expect(
hasExactProductMatch(emptySpecifications, exactProduct),
).toBe(false);
expect(
hasExactProductMatch(undefinedSpecifications, exactProduct),
).toBe(false);
});

test("exact product match rejects different sets of specification fields", () => {
const extraField: ExactProductMatch = {
...exactProduct,
specifications: {
...exactProduct.specifications!,
capacity: "256GB",
},
};

expect(hasExactProductMatch(extraField, exactProduct)).toBe(false);
});

test("exact product match normalizes case and whitespace", () => {
const normalizedCandidate: ExactProductMatch = {
canonicalProductKey: exactProduct.canonicalProductKey,
specifications: {
brand: "  ACME ",
model: " phone   x ",
manufacturingYear: "2025",
color: " BLACK ",
condition: "NEW",
},
};

expect(
hasExactProductMatch(normalizedCandidate, exactProduct),
).toBe(true);
});

test("invalid canonical identity keys fail closed", () => {
expect(
hasExactProductMatch(
{ ...exactProduct, canonicalProductKey: "" },
exactProduct,
),
).toBe(false);

expect(
hasExactProductMatch(
{ ...exactProduct, canonicalProductKey: "   " },
exactProduct,
),
).toBe(false);
});

test("null or undefined match records fail closed at runtime", () => {
expect(
hasExactProductMatch(
null as unknown as ExactProductMatch,
exactProduct,
),
).toBe(false);

expect(
hasExactProductMatch(
undefined as unknown as ExactProductMatch,
exactProduct,
),
).toBe(false);

expect(
hasExactProductMatch(
exactProduct,
null as unknown as ExactProductMatch,
),
).toBe(false);
});

test("Association requires verified identity, exact match, and three fulfilled sales", () => {
expect(
isEligibleForAssociation({
confirmedFulfilledSalesForExactProduct: 3,
productIdentityVerified: true,
exactProductMatch: true,
merchantIsOriginalSeller: false,
}),
).toBe(true);
});

test("Association rejects fewer than three fulfilled sales", () => {
for (const sales of [0, 1, 2]) {
expect(
isEligibleForAssociation({
confirmedFulfilledSalesForExactProduct: sales,
productIdentityVerified: true,
exactProductMatch: true,
merchantIsOriginalSeller: false,
}),
).toBe(false);
}
});

test("Association rejects unverified or non-matching products", () => {
expect(
isEligibleForAssociation({
confirmedFulfilledSalesForExactProduct: 3,
productIdentityVerified: false,
exactProductMatch: true,
merchantIsOriginalSeller: false,
}),
).toBe(false);

expect(
isEligibleForAssociation({
confirmedFulfilledSalesForExactProduct: 3,
productIdentityVerified: true,
exactProductMatch: false,
merchantIsOriginalSeller: false,
}),
).toBe(false);
});

test("the original seller cannot receive the Association reward for its own product", () => {
expect(
isEligibleForAssociation({
confirmedFulfilledSalesForExactProduct: 3,
productIdentityVerified: true,
exactProductMatch: true,
merchantIsOriginalSeller: true,
}),
).toBe(false);
});

test("Association rejects invalid fulfilled-sale counts", () => {
for (const sales of [NaN, Infinity, 2.5, -1]) {
expect(
isEligibleForAssociation({
confirmedFulfilledSalesForExactProduct: sales,
productIdentityVerified: true,
exactProductMatch: true,
merchantIsOriginalSeller: false,
}),
).toBe(false);
}
});

test("exact product match rejects duplicate specification keys after normalization", () => {
  const ambiguousSpecifications: ExactProductMatch = {
    ...exactProduct,
    specifications: {
      ...exactProduct.specifications!,
      Brand: "Acme",
    },
  };

  expect(hasExactProductMatch(ambiguousSpecifications, exactProduct)).toBe(false);
  expect(hasExactProductMatch(exactProduct, ambiguousSpecifications)).toBe(false);
});


import {
  evaluateHorizontalReferralEligibility,
  HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
  resolveEligibleHorizontalRouteReferrers,
  MAX_POST_STOCKOUT_HORIZONTAL_ENTITLEMENTS,
  REQUIRED_PRIOR_FULFILLED_SALES_FOR_HORIZONTAL_REFERRAL,
} from "../src/lib/commerce/horizontal-referral-eligibility";

const eligibleHorizontalInput = {
  stock: 0,
  confirmedFulfilledSalesForExactProduct: 3,
  stockoutEpisodeActive: true,
  postStockoutEntitlementsInCurrentEpisode: 0,
  productIdentityVerified: true,
  exactCanonicalProductMatch: true,
};

test("horizontal referral policy uses a versioned independent three-sale qualification threshold", () => {
  expect(HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION).toBe("horizontal-referral-eligibility-v1");
  expect(REQUIRED_PRIOR_FULFILLED_SALES_FOR_HORIZONTAL_REFERRAL).toBe(3);
  expect(MAX_POST_STOCKOUT_HORIZONTAL_ENTITLEMENTS).toBe(3);
  for (const sales of [0, 1, 2]) {
    expect(evaluateHorizontalReferralEligibility({
      ...eligibleHorizontalInput,
      confirmedFulfilledSalesForExactProduct: sales,
    })).toEqual({ eligible: false, reason: "insufficient_sales" });
  }
  expect(evaluateHorizontalReferralEligibility(eligibleHorizontalInput)).toEqual({
    eligible: true,
    reason: "eligible_within_post_stockout_allowance",
  });
});

test("an in-stock merchant remains eligible after the three-sale threshold", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 7,
    stockoutEpisodeActive: false,
    postStockoutEntitlementsInCurrentEpisode: 0,
  })).toEqual({ eligible: true, reason: "eligible_in_stock" });
});

test("a stockout merchant receives only three post-stockout horizontal entitlements", () => {
  for (const count of [0, 1, 2]) {
    expect(evaluateHorizontalReferralEligibility({
      ...eligibleHorizontalInput,
      postStockoutEntitlementsInCurrentEpisode: count,
    }).eligible).toBe(true);
  }
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    postStockoutEntitlementsInCurrentEpisode: 3,
  })).toEqual({ eligible: false, reason: "post_stockout_allowance_exhausted" });
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    postStockoutEntitlementsInCurrentEpisode: 4,
  }).eligible).toBe(false);
});

test("restock reactivates eligibility when the caller supplies the new episode counter", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 1,
    stockoutEpisodeActive: false,
    postStockoutEntitlementsInCurrentEpisode: 0,
  })).toEqual({ eligible: true, reason: "eligible_in_stock" });
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 0,
    postStockoutEntitlementsInCurrentEpisode: 0,
  })).toEqual({ eligible: true, reason: "eligible_within_post_stockout_allowance" });
});

test("horizontal referral eligibility fails closed for invalid stock, counters, or identity", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: -1,
  }).reason).toBe("stock_invalid");
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    postStockoutEntitlementsInCurrentEpisode: -1,
  }).reason).toBe("entitlement_count_invalid");
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    postStockoutEntitlementsInCurrentEpisode: 1.5,
  }).reason).toBe("entitlement_count_invalid");
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    productIdentityVerified: false,
  }).reason).toBe("product_identity_unverified");
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    exactCanonicalProductMatch: false,
  }).reason).toBe("product_identity_mismatch");
});


test("cancellation stock restoration does not reset an open exhausted stockout episode", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 2,
    stockoutEpisodeActive: true,
    postStockoutEntitlementsInCurrentEpisode: 3,
  })).toEqual({ eligible: false, reason: "post_stockout_allowance_exhausted" });

  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 2,
    stockoutEpisodeActive: true,
    postStockoutEntitlementsInCurrentEpisode: 2,
  })).toEqual({ eligible: true, reason: "eligible_in_stock" });
});

test("zero stock without a persisted stockout episode fails closed", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stockoutEpisodeActive: false,
    postStockoutEntitlementsInCurrentEpisode: 0,
  })).toEqual({ eligible: false, reason: "stockout_episode_missing" });
});

test("a closed episode must not carry a stale entitlement counter", () => {
  expect(evaluateHorizontalReferralEligibility({
    ...eligibleHorizontalInput,
    stock: 5,
    stockoutEpisodeActive: false,
    postStockoutEntitlementsInCurrentEpisode: 1,
  })).toEqual({ eligible: false, reason: "stockout_episode_missing" });
});


test("horizontal route beneficiaries are filtered independently and preserve route order", () => {
  const result = resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [
      { merchantId: "merchant-a", hopIndex: 1 },
      { merchantId: "merchant-b", hopIndex: 2 },
    ],
    participantEvidence: [
      { merchantId: "merchant-a", eligibility: eligibleHorizontalInput },
      {
        merchantId: "merchant-b",
        eligibility: {
          ...eligibleHorizontalInput,
          postStockoutEntitlementsInCurrentEpisode: 3,
        },
      },
    ],
  });

  expect(result.eligibleMerchantIds).toEqual(["merchant-a"]);
  expect(result.decisions).toEqual([
    {
      merchantId: "merchant-a",
      hopIndex: 1,
      eligible: true,
      reason: "eligible_within_post_stockout_allowance",
    },
    {
      merchantId: "merchant-b",
      hopIndex: 2,
      eligible: false,
      reason: "post_stockout_allowance_exhausted",
    },
  ]);
});

test("horizontal beneficiary resolver rejects missing or non-route eligibility evidence", () => {
  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [{ merchantId: "merchant-a", hopIndex: 1 }],
    participantEvidence: [],
  })).toThrow();

  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [{ merchantId: "merchant-a", hopIndex: 1 }],
    participantEvidence: [{
      merchantId: "merchant-outsider",
      eligibility: eligibleHorizontalInput,
    }],
  })).toThrow();
});

test("horizontal beneficiary resolver rejects duplicate, unordered, and executing merchants", () => {
  const evidence = [
    { merchantId: "merchant-a", eligibility: eligibleHorizontalInput },
    { merchantId: "merchant-b", eligibility: eligibleHorizontalInput },
  ];

  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [
      { merchantId: "merchant-a", hopIndex: 1 },
      { merchantId: "merchant-a", hopIndex: 2 },
    ],
    participantEvidence: evidence,
  })).toThrow();

  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [
      { merchantId: "merchant-a", hopIndex: 2 },
      { merchantId: "merchant-b", hopIndex: 1 },
    ],
    participantEvidence: evidence,
  })).toThrow();

  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [{ merchantId: "merchant-c", hopIndex: 1 }],
    participantEvidence: [{
      merchantId: "merchant-c",
      eligibility: eligibleHorizontalInput,
    }],
  })).toThrow();
});

test("an ordinary route with no prior merchants yields no horizontal beneficiaries", () => {
  expect(resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-final",
    routeParticipants: [],
    participantEvidence: [],
  })).toEqual({ eligibleMerchantIds: [], decisions: [] });
});


test("horizontal beneficiary resolver rejects gaps in route hop indexes", () => {
  expect(() => resolveEligibleHorizontalRouteReferrers({
    executingMerchantId: "merchant-c",
    routeParticipants: [{ merchantId: "merchant-a", hopIndex: 2 }],
    participantEvidence: [{
      merchantId: "merchant-a",
      eligibility: eligibleHorizontalInput,
    }],
  })).toThrow();
});
