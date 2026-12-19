import { expect, test } from "bun:test";
import { planCommissionTahawyEntitlements } from "../src/lib/commerce/commission-tahawy-allocation";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";

function evidence(overrides: Record<string, unknown> = {}) {
  return {
    sellerMerchantId: "seller-1",
    customerId: "customer-1",
    associationMerchantIds: [],
    associationState: "verified_absent" as const,
    verticalMerchant: { state: "verified_absent" as const, recipients: [] },
    verticalCustomer: { state: "verified_absent" as const, recipients: [] },
    horizontalMerchant: { state: "verified_absent" as const, recipients: [] },
    treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
    ...overrides,
  } as Parameters<typeof planCommissionTahawyEntitlements>[0]["evidence"];
}

test("computes exact 2.5% TAHAWY and conserves the 50/20/20/10 component split", () => {
  const plan = planCommissionTahawyEntitlements({ grossMinor: 20, evidence: evidence() });
  expect(plan).toMatchObject({
    commissionTahawy: "50000000",
    projectTahawy: "25000000",
    referralTreeTahawy: "10000000",
    transactionReferralTahawy: "10000000",
    associationTahawy: "5000000",
    rateRuleVersion: "commission-tahawy-v2-250bp",
    splitRuleVersion: "commission-tahawy-v1-50-20-20-10",
    totalAccountedTahawy: "50000000",
  });
  expect(plan.lines.reduce((sum,line)=>sum+BigInt(line.amountTahawy),0n)).toBe(50_000_000n);
});

test("holds unverified TAHAWY paths and sends verified-absent pools to Budget Surplus", () => {
  const plan = planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({
      associationState: "unverified",
      verticalMerchant: {state:"unverified",recipients:[]},
      verticalCustomer: {state:"verified_absent",recipients:[]},
      horizontalMerchant: {state:"verified_absent",recipients:[]},
    }),
  });
  expect(plan.lines).toContainEqual(expect.objectContaining({
    component:"association",disposition:"held",reason:"evidence_unverified",amountTahawy:"5000000",
  }));
  expect(plan.lines).toContainEqual(expect.objectContaining({
    component:"vertical",disposition:"held",reason:"evidence_unverified",amountTahawy:"10000000",
  }));
  expect(plan.lines).toContainEqual(expect.objectContaining({
    component:"horizontal",disposition:"budget_surplus",reason:"verified_absent",amountTahawy:"10000000",
  }));
});

test("uses 1:2:4 weighting for vertical merchant recipients and preserves ancestry depth", () => {
  const plan = planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({
      verticalMerchant: {
        state:"verified_present",
        recipients:[
          {id:"root",depthFromRoot:0},
          {id:"middle",depthFromRoot:1},
          {id:"leaf",depthFromRoot:2},
        ],
      },
      verticalCustomer: {state:"verified_absent",recipients:[]},
    }),
  });
  const vertical = plan.lines.filter(line=>line.component==="vertical" && line.disposition==="reward");
  expect(vertical.map(line=>[line.recipientId,line.amountTahawy,line.depthFromRoot])).toEqual([
    ["root","1428571",0],
    ["middle","2857143",1],
    ["leaf","5714286",2],
  ]);
});

test("association and horizontal equal shares preserve indivisible TAHAWY remainders in Budget Surplus", () => {
  const plan = planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({
      associationState:"verified_present",
      associationMerchantIds:["assoc-c","assoc-a","assoc-b"],
      horizontalMerchant: {
        state:"verified_present",
        recipients:[{id:"route-b"},{id:"route-a"}],
      },
    }),
  });
  const association = plan.lines.filter(line=>line.component==="association");
  expect(association.filter(line=>line.disposition==="reward").map(line=>line.amountTahawy)).toEqual([
    "1666666","1666666","1666666",
  ]);
  expect(association.find(line=>line.disposition==="budget_surplus")?.amountTahawy).toBe("2");
  const horizontal = plan.lines.filter(line=>line.component==="horizontal");
  expect(horizontal.filter(line=>line.disposition==="reward").map(line=>line.amountTahawy)).toEqual([
    "5000000","5000000",
  ]);
});


test("excludes buyer and seller from Association TAHAWY rewards while retaining other eligible merchants", () => {
  const plan = planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({
      associationState: "verified_present",
      associationMerchantIds: ["seller-1", "customer-1", "association-eligible"],
    }),
  });
  const association = plan.lines.filter(line => line.component === "association");
  expect(association.filter(line => line.disposition === "reward").map(line => line.recipientId))
    .toEqual(["association-eligible"]);
  expect(association.filter(line => line.disposition === "reward").reduce((sum, line) => sum + BigInt(line.amountTahawy), 0n))
    .toBe(5_000_000n);
});

test("routes Association TAHAWY pool to Budget Surplus when verified candidates are only transaction principals", () => {
  const plan = planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({
      associationState: "verified_present",
      associationMerchantIds: ["seller-1", "customer-1"],
    }),
  });
  expect(plan.lines.filter(line => line.component === "association" && line.disposition === "reward"))
    .toEqual([]);
  expect(plan.lines).toContainEqual(expect.objectContaining({
    component: "association", destination: "budget_surplus", disposition: "budget_surplus",
    reason: "verified_absent", amountTahawy: "5000000",
  }));
  expect(plan.totalAccountedTahawy).toBe("50000000");
});

test("rejects verified-present Association evidence without source candidates", () => {
  expect(() => planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({ associationState: "verified_present", associationMerchantIds: [] }),
  })).toThrow("verified association presence requires source candidates");
});

test("rejects association candidates when the TAHAWY evidence is absent or unverified", () => {
  expect(() => planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({
      associationState: "unverified",
      associationMerchantIds: ["unverified-candidate"],
    }),
  })).toThrow("non-present association evidence cannot carry beneficiary candidates");
  expect(() => planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({
      associationState: "verified_absent",
      associationMerchantIds: ["stale-candidate"],
    }),
  })).toThrow("non-present association evidence cannot carry beneficiary candidates");
});

test("rejects unknown vertical and horizontal TAHAWY path states", () => {
  expect(() => planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({
      verticalMerchant: { state: "unknown", recipients: [] },
    }),
  })).toThrow("vertical merchant evidence state is invalid");
  expect(() => planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({
      horizontalMerchant: { state: "unknown", recipients: [] },
    }),
  })).toThrow("horizontal merchant evidence state is invalid");
});

test("rejects unknown TAHAWY association evidence states instead of treating them as absence", () => {
  expect(() => planCommissionTahawyEntitlements({
    grossMinor: 20,
    evidence: evidence({ associationState: "unknown" }),
  })).toThrow("association evidence state is invalid");
});

test("rejects unverified identities and seller self-referral in TAHAWY entitlements", () => {
  expect(() => planCommissionTahawyEntitlements({
    grossMinor:20,
    evidence:evidence({
      verticalMerchant:{state:"verified_present",recipients:[{id:"seller-1",depthFromRoot:0}]},
      verticalCustomer:{state:"verified_absent",recipients:[]},
    }),
  })).toThrow(/excluding order principals/);
});
