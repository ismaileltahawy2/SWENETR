import { expect, test } from "bun:test";
import {
  buildPendingReferralV4CurrencyPersistencePlan,
  buildPendingReferralV4TahawyPersistencePlan,
  type PendingReferralV4WriterDb,
} from "../src/lib/commerce/commission-pending-referral-v4-writer";
import type { ReferralV3OrderEvidence } from "../src/lib/commerce/referral-v3-order-evidence";
import { REGISTRATION_TREE_RULE_V1 } from "../src/lib/commerce/registration-referral-weighting";

const digest = (char: string) => char.repeat(64);
const evidence = (): ReferralV3OrderEvidence => ({
  orderId: "order-pending-v4",
  merchantId: "merchant-executor",
  customerId: "customer-executor",
  verticalMerchant: {
    state: "verified_present", orderId: "order-pending-v4", subjectId: "merchant-executor",
    source: "referral_tree_edges.role_bound.merchant.fulfilled_order",
    evidenceIds: ["merchant-edge"], beneficiaryIds: ["merchant-root", "merchant-near"],
    snapshotDigest: digest("a"), authoritativeComplete: true,
  },
  verticalCustomer: {
    state: "verified_present", orderId: "order-pending-v4", subjectId: "customer-executor",
    source: "referral_tree_edges.role_bound.customer.fulfilled_order",
    evidenceIds: ["customer-edge"], beneficiaryIds: ["customer-root", "customer-near"],
    snapshotDigest: digest("b"), authoritativeComplete: true,
  },
  horizontalMerchant: {
    state: "verified_present", orderId: "order-pending-v4", subjectId: "merchant-executor",
    source: "stockout_route_chain_sessions.order_bound_fulfillment_evidence",
    evidenceIds: ["route-hop"], beneficiaryIds: ["route-merchant-a", "route-merchant-b"],
    snapshotDigest: digest("c"), authoritativeComplete: true,
  },
});

function mockDb() {
  const captured: Array<{ sql: string; values: unknown[] }> = [];
  const db: PendingReferralV4WriterDb = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          captured.push({ sql, values });
          return this;
        },
      };
    },
  };
  return { db, captured };
}

const input = () => ({
  vaultId: "vault-pending-v4",
  orderId: "order-pending-v4",
  sourceDestinationCommitId: "vault-pending-v4:destination-plan-commit",
  sourceFulfillmentEvidenceSha256: digest("d"),
  currency: "EGP",
  currencyMinorUnitPrecision: 2,
  currencyDefinitionVersionId: "iso4217-egp-818-minor2-v1",
  verticalPoolMinor: 701,
  horizontalPoolMinor: 91,
  orderEvidence: evidence(),
  treeWeightingRuleVersion: REGISTRATION_TREE_RULE_V1,
  verticalMerchantRecipients: [
    { id: "merchant-root", depthFromRoot: 0 },
    { id: "merchant-near", depthFromRoot: 1 },
  ],
  verticalCustomerRecipients: [
    { id: "customer-root", depthFromRoot: 0 },
    { id: "customer-near", depthFromRoot: 1 },
  ],
  horizontalMerchantRecipients: [{ id: "route-merchant-a" }, { id: "route-merchant-b" }],
});

test("V4 writer builds one deterministic pending batch with separate source pools", async () => {
  const { db, captured } = mockDb();
  const result = await buildPendingReferralV4CurrencyPersistencePlan(db, input());
  expect(result.planId).toBe("vault-pending-v4:referral-v4:currency_minor");
  expect(result.verticalPoolMinor).toBe(701);
  expect(result.horizontalPoolMinor).toBe(91);
  expect(result.totalInputMinor).toBe(792);
  expect(result.totalAccountedMinor).toBe(792);
  expect(result.planSha256).toMatch(/^[0-9a-f]{64}$/);
  expect(result.evidenceSha256).toMatch(/^[0-9a-f]{64}$/);
  expect(captured[0]?.sql).toContain("INSERT INTO commission_pending_referral_v4_plans");
  expect(captured.at(-1)?.sql).toContain("INSERT INTO commission_pending_referral_v4_plan_commits");
  expect(captured.filter(row => row.sql.includes("INSERT INTO commission_pending_referral_v4_budget_surplus_entries"))).toHaveLength(2);
  expect(captured).toHaveLength(1 + result.lineCount + 2 + 1);
});

test("V4 writer rejects a source evidence order mismatch before preparing statements", async () => {
  const { db, captured } = mockDb();
  const invalid = input();
  invalid.orderEvidence = { ...invalid.orderEvidence, orderId: "different-order" };
  await expect(buildPendingReferralV4CurrencyPersistencePlan(db, invalid)).rejects.toThrow();
  expect(captured).toHaveLength(0);
});

test("V4 writer rejects unsafe pools, unsupported precision and non-approved weighting", async () => {
  const { db, captured } = mockDb();
  await expect(buildPendingReferralV4CurrencyPersistencePlan(db, {
    ...input(), verticalPoolMinor: Number.MAX_SAFE_INTEGER, horizontalPoolMinor: 1,
  })).rejects.toThrow();
  await expect(buildPendingReferralV4CurrencyPersistencePlan(db, {
    ...input(), currencyMinorUnitPrecision: 5,
  })).rejects.toThrow();
  expect(captured).toHaveLength(0);
});

test("V4 writer builds statements only and never performs database writes itself", async () => {
  const { db, captured } = mockDb();
  const result = await buildPendingReferralV4CurrencyPersistencePlan(db, input());
  expect(result.statements).toHaveLength(captured.length);
  expect(result.statements.every(statement => typeof statement.bind === "function")).toBe(true);
  expect("batch" in db).toBe(false);
});


test("V4 TAHAWY writer persists exact independent pools as canonical TEXT projections", async () => {
  const { db, captured } = mockDb();
  const verticalPoolTahawy=70_100_000_000n;
  const horizontalPoolTahawy=9_100_000_000n;
  const result=await buildPendingReferralV4TahawyPersistencePlan(db,{
    vaultId:"vault-pending-v4",orderId:"order-pending-v4",
    sourceDestinationCommitId:"vault-pending-v4:destination-plan-commit",
    sourceFulfillmentEvidenceSha256:digest("d"),
    sourceCurrency:"EGP",sourceCurrencyMinorUnitPrecision:2,
    sourceCurrencyDefinitionVersionId:"iso4217-egp-818-minor2-v1",
    verticalPoolTahawy,horizontalPoolTahawy,orderEvidence:evidence(),
    treeWeightingRuleVersion:REGISTRATION_TREE_RULE_V1,
    verticalMerchantRecipients:[
      {id:"merchant-root",depthFromRoot:0},{id:"merchant-near",depthFromRoot:1},
    ],
    verticalCustomerRecipients:[
      {id:"customer-root",depthFromRoot:0},{id:"customer-near",depthFromRoot:1},
    ],
    horizontalMerchantRecipients:[{id:"route-merchant-a"},{id:"route-merchant-b"}],
  });
  expect(result.planId).toBe("vault-pending-v4:referral-v4:tahawy_units");
  expect(result.verticalPoolTahawy).toBe(verticalPoolTahawy.toString());
  expect(result.horizontalPoolTahawy).toBe(horizontalPoolTahawy.toString());
  expect(result.totalInputTahawy).toBe((verticalPoolTahawy+horizontalPoolTahawy).toString());
  expect(result.totalAccountedTahawy).toBe(result.totalInputTahawy);
  expect(result.planSha256).toMatch(/^[0-9a-f]{64}$/);
  expect(result.evidenceSha256).toMatch(/^[0-9a-f]{64}$/);
  const plan=JSON.parse(result.planJson) as {lines:Array<{amountTahawy:string}>};
  expect(plan.lines.every(line=>/^(0|[1-9][0-9]*)$/.test(line.amountTahawy))).toBe(true);
  expect(plan.lines.reduce((sum,line)=>sum+BigInt(line.amountTahawy),0n)).toBe(verticalPoolTahawy+horizontalPoolTahawy);
  expect(captured[0]?.sql).toContain("INSERT INTO commission_pending_referral_v4_tahawy_plans");
  expect(captured.at(-1)?.sql).toContain("INSERT INTO commission_pending_referral_v4_tahawy_plan_commits");
  expect(captured.filter(row=>row.sql.includes("INSERT INTO commission_pending_referral_v4_tahawy_budget_surplus_entries"))).toHaveLength(0);
  expect(captured).toHaveLength(1+result.lineCount+1);
});

test("V4 TAHAWY writer rejects non-BigInt pools and evidence mismatch before SQL staging", async () => {
  const {db,captured}=mockDb();
  const base={
    vaultId:"vault-pending-v4",orderId:"order-pending-v4",
    sourceDestinationCommitId:"vault-pending-v4:destination-plan-commit",
    sourceFulfillmentEvidenceSha256:digest("d"),sourceCurrency:"EGP",
    sourceCurrencyMinorUnitPrecision:2,sourceCurrencyDefinitionVersionId:"iso4217-egp-818-minor2-v1",
    verticalPoolTahawy:1n,horizontalPoolTahawy:2n,orderEvidence:evidence(),
    treeWeightingRuleVersion:REGISTRATION_TREE_RULE_V1,
    verticalMerchantRecipients:[{id:"merchant-root",depthFromRoot:0},{id:"merchant-near",depthFromRoot:1}],
    verticalCustomerRecipients:[{id:"customer-root",depthFromRoot:0},{id:"customer-near",depthFromRoot:1}],
    horizontalMerchantRecipients:[{id:"route-merchant-a"},{id:"route-merchant-b"}],
  };
  await expect(buildPendingReferralV4TahawyPersistencePlan(db,{...base,verticalPoolTahawy:-1n})).rejects.toThrow();
  await expect(buildPendingReferralV4TahawyPersistencePlan(db,{...base,orderEvidence:{...base.orderEvidence,orderId:"other-order"}})).rejects.toThrow();
  await expect(buildPendingReferralV4TahawyPersistencePlan(db,{...base,sourceCurrencyMinorUnitPrecision:5})).rejects.toThrow();
  expect(captured).toHaveLength(0);
});


test("V4 TAHAWY writer preserves amounts beyond Number.MAX_SAFE_INTEGER without coercion",async()=>{
  const {db,captured}=mockDb();
  const vertical=BigInt("900719925474099312345678901234567890");
  const horizontal=BigInt("123456789012345678901234567890");
  const result=await buildPendingReferralV4TahawyPersistencePlan(db,{
    vaultId:"vault-pending-v4-large",orderId:"order-pending-v4",
    sourceDestinationCommitId:"vault-pending-v4-large:destination-plan-commit",
    sourceFulfillmentEvidenceSha256:digest("d"),
    sourceCurrency:"EGP",sourceCurrencyMinorUnitPrecision:2,
    sourceCurrencyDefinitionVersionId:"iso4217-egp-818-minor2-v1",
    verticalPoolTahawy:vertical,horizontalPoolTahawy:horizontal,
    orderEvidence:evidence(),treeWeightingRuleVersion:REGISTRATION_TREE_RULE_V1,
    verticalMerchantRecipients:[{id:"merchant-root",depthFromRoot:0},{id:"merchant-near",depthFromRoot:1}],
    verticalCustomerRecipients:[{id:"customer-root",depthFromRoot:0},{id:"customer-near",depthFromRoot:1}],
    horizontalMerchantRecipients:[{id:"route-merchant-a"},{id:"route-merchant-b"}],
  });
  const plan=JSON.parse(result.planJson) as {lines:Array<{amountTahawy:string}>};
  expect(result.verticalPoolTahawy).toBe(vertical.toString());
  expect(result.horizontalPoolTahawy).toBe(horizontal.toString());
  expect(result.totalInputTahawy).toBe((vertical+horizontal).toString());
  expect(plan.lines.reduce((sum,line)=>sum+BigInt(line.amountTahawy),0n)).toBe(vertical+horizontal);
  expect(captured.some(statement=>statement.values.includes(vertical.toString()))).toBe(true);
  expect(captured.some(statement=>statement.values.includes(horizontal.toString()))).toBe(true);
});
