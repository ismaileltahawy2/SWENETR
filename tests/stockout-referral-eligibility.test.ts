import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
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


import { readFileSync } from "node:fs";

test("the three-route limit is counted within the current restock epoch, not across all history", () => {
  const source = readFileSync(
    new URL("../src/lib/api/commerce.functions.ts", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("export const createStockoutReferral");
  const end = source.indexOf("\nexport const ", start + 40);
  const endpoint = source.slice(start, end);

  expect(endpoint).toContain(
    "WHERE original_product_id=? AND source_restock_epoch=?",
  );
  expect(endpoint).toContain(
    ".bind(origin.id,origin.source_restock_epoch)",
  );
});


test("a prior source chain blocks only its current restock epoch, while an active incoming chain remains continuable", () => {
  const source = readFileSync(
    new URL("../src/lib/api/commerce.functions.ts", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("export const createStockoutReferral");
  const end = source.indexOf("\nexport const ", start + 40);
  const endpoint = source.slice(start, end);
  const lineageStart = endpoint.indexOf("const existingLineage");
  const lineageEnd = endpoint.indexOf("if (existingLineage)", lineageStart);
  const lineageGuard = endpoint.slice(lineageStart, lineageEnd);

  expect(lineageGuard).toContain("source_hop.source_product_id=?");
  expect(lineageGuard).toContain("source_hop.source_restock_epoch=?");
  expect(lineageGuard).toContain("active_hop.chain_id=ch.id) < 3");
  expect(lineageGuard).toContain("last_hop.receiving_product_id");
  expect(lineageGuard).toContain(
    ".bind(origin.id,origin.source_restock_epoch,origin.id,actor.id)",
  );
  expect(lineageGuard).not.toContain("ch.root_product_id=?");
});


test("route creation persists root, source, and receiving restock epoch snapshots", () => {
  const source = readFileSync(
    new URL("../src/lib/api/commerce.functions.ts", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("export const createStockoutReferral");
  const end = source.indexOf("\nexport const ", start + 40);
  const endpoint = source.slice(start, end);

  expect(endpoint).toContain("root_restock_epoch");
  expect(endpoint).toContain("source_restock_epoch,receiving_restock_epoch");
  expect(endpoint).toContain("origin.source_restock_epoch,receiver.receiving_restock_epoch");
  expect(endpoint).toContain("receiving_restock_epoch");
});

test("candidate discovery scopes receiver membership to its current epoch and blocks unknown legacy epochs", () => {
  const source = readFileSync(
    new URL("../src/lib/api/commerce.functions.ts", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("export const listStockoutReferralCandidates");
  const end = source.indexOf("\nexport const ", start + 40);
  const endpoint = source.slice(start, end);

  expect(endpoint).toContain("prior_hop.receiving_restock_epoch IS NULL");
  expect(endpoint).toContain("prior_membership.source_restock_epoch IS NULL");
  expect(endpoint).toContain("prior_membership.receiving_restock_epoch IS NULL");
  expect(endpoint).toContain("origin.source_restock_epoch");
});

test("restock lineage SQL distinguishes renewed epochs, active incoming chains, and completed chains", () => {
  const source = readFileSync(
    new URL("../src/lib/api/commerce.functions.ts", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("const existingLineage = await db.prepare(");
  const end = source.indexOf(".bind(origin.id,origin.source_restock_epoch,origin.id,actor.id)", start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const sqlStart = source.indexOf("`", start);
  const sqlEnd = source.indexOf("`", sqlStart + 1);
  const query = source.slice(sqlStart + 1, sqlEnd);

  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE stockout_route_chains (id TEXT PRIMARY KEY);
      CREATE TABLE stockout_route_hops (
        chain_id TEXT NOT NULL,
        source_product_id TEXT,
        source_restock_epoch INTEGER,
        sequence_no INTEGER NOT NULL,
        receiving_product_id TEXT,
        receiving_merchant_id TEXT
      );
      INSERT INTO stockout_route_chains(id) VALUES
        ('old-source'),('current-source'),('active-incoming'),('completed-incoming');
      INSERT INTO stockout_route_hops VALUES
        ('old-source','product-a',0,1,'product-b','merchant-b'),
        ('current-source','product-a',1,1,'product-b','merchant-b'),
        ('active-incoming','product-x',4,1,'product-y','merchant-y'),
        ('active-incoming','product-y',4,2,'product-a','merchant-a'),
        ('completed-incoming','product-x',4,1,'product-b','merchant-b'),
        ('completed-incoming','product-b',4,2,'product-c','merchant-c'),
        ('completed-incoming','product-c',4,3,'product-a','merchant-a');
    `);

    const findLineage = (epoch: number) => db.query(query).get(
      "product-a", epoch, "product-a", "merchant-a",
    ) as { id: string } | null;

    expect(findLineage(0)).toEqual({ id: "old-source" });
    expect(findLineage(1)).toEqual({ id: "current-source" });
    // An incoming active chain blocks a parallel new chain regardless of
    // the receiver product's newly advanced source epoch.
    expect(findLineage(2)).toEqual({ id: "active-incoming" });
    expect(findLineage(4)).toEqual({ id: "active-incoming" });

    db.query("DELETE FROM stockout_route_hops WHERE chain_id='current-source'").run();
    db.query("DELETE FROM stockout_route_chains WHERE id='current-source'").run();
    db.query("INSERT INTO stockout_route_hops VALUES ('active-incoming','product-x',4,1,'product-a','merchant-a')").run();
    expect(findLineage(1)).toEqual({ id: "active-incoming" });

    db.query("DELETE FROM stockout_route_hops WHERE chain_id='active-incoming'").run();
    db.query("DELETE FROM stockout_route_chains WHERE id='active-incoming'").run();
    expect(findLineage(4)).toBeNull();
    expect(findLineage(1)).toBeNull();
  } finally {
    db.close();
  }
});


test("candidate discovery scopes the three-route limit to the current source restock epoch", () => {
  const source = readFileSync(
    new URL("../src/lib/api/commerce.functions.ts", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("export const listStockoutReferralCandidates");
  const end = source.indexOf("\nexport const listMyStockoutReferrals", start);
  const endpoint = source.slice(start, end);

  expect(endpoint).toContain("AS source_restock_epoch");
  expect(endpoint).toContain("r.source_restock_epoch=COALESCE((SELECT MAX(re.restock_epoch)");
  expect(endpoint).toContain("source_hop.source_restock_epoch=?");
  expect(endpoint).toContain("active_hop.chain_id=ch.id) < 3");
  expect(endpoint).toContain("last_hop.receiving_product_id");
  expect(endpoint).toContain("last_hop.receiving_merchant_id");
  expect(endpoint).not.toContain("ch.root_product_id=?");
  expect(endpoint).not.toContain("(h.source_product_id=? OR h.receiving_product_id=?)");
});
