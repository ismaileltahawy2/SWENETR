import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const placement = readFileSync(new URL("../src/lib/api/order.functions.ts", import.meta.url), "utf8");
const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
const engine = readFileSync(new URL("../src/lib/commerce/commission-engine.ts", import.meta.url), "utf8");

test("new order placement enters the unified commission engine and does not call the legacy pricing helper", () => {
  expect(placement).toContain('from "../commerce/commission-engine"');
  expect(placement).toContain("snapshotCommissionOrderPayers({");
  expect(placement).not.toContain("calculateBuyerPaidCommissionOrderPrice(");
  expect(placement).toContain("const commissionSnapshotRequired = commissionLaunchEnabled ? 1 : 0");
  expect(placement).toContain("isCommissionLaunchEnabled(bindings().SWENETR_COMMISSION_LAUNCH_ENABLED)");
});

test("all commission fulfillment is routed through the canonical pending-vault path, never the legacy posting gate", () => {
  expect(fulfillment).toContain("const mustHoldCommission = true;");
  expect(fulfillment).toContain("if(mustHoldCommission){");
  expect(fulfillment).toContain("buildCommissionPendingVaultAnchorStatement({");
  expect(fulfillment).toContain("buildCommissionPendingDestinationStatements({");
  expect(fulfillment).not.toContain("buildCommissionPendingStageStatements");
  const anchor = fulfillment.indexOf("statements.push(buildCommissionPendingVaultAnchorStatement");
  const transition = fulfillment.indexOf("statements.push(buildOrderVaultFulfillmentTransition({db,orderId:order.id");
  const destinations = fulfillment.indexOf("statements.push(...buildCommissionPendingDestinationStatements");
  expect(anchor).toBeGreaterThan(-1);
  expect(transition).toBeGreaterThan(anchor);
  expect(destinations).toBeGreaterThan(transition);
  expect(fulfillment).toContain("buildVaultFulfillmentGuard({");
  expect(fulfillment).toContain("await db.batch(statements as never)");
  expect(fulfillment).not.toContain("buildCommissionAllocationInsertPlan");
  expect(fulfillment).not.toContain("buildOrderFulfillmentAtomicStatementPlan");
  expect(fulfillment).not.toContain("buildCommissionComponentAccrualStatements");

});

test("new fulfillment destination planning enters the unified engine rather than calling the legacy planner directly", () => {
  expect(fulfillment).toContain('planCommissionEntitlements');
  expect(fulfillment).toContain('from "../commerce/commission-engine"');
  expect(fulfillment).toContain("destinationPlan = planCommissionEntitlements({");
  expect(fulfillment).toContain("const commissionLineSnapshot = snapshotCommissionOrderLine({");
  expect(fulfillment).toContain("assertCommissionEntitlementConservation({");
  expect(fulfillment).toContain("lineSnapshots: [commissionLineSnapshot]");
  expect(fulfillment).toContain("destinationPlans: [destinationPlan]");
  expect(fulfillment).not.toContain("buildCommissionDestinationPlanV2(");
  expect(fulfillment).not.toContain("buildPendingDestinationLedgerStatements(");
  expect(fulfillment).toContain("buildCommissionReferralV4PendingPlan(db as never,{");
  expect(fulfillment).not.toContain("buildPendingReferralV4CurrencyPersistencePlan(db as never,{");
});

test("V4 referral compatibility rows must be an exact projection of canonical V2 vertical and horizontal entitlements", () => {
  expect(engine).toContain("destinationPlan.lines");
  expect(engine).toContain('line.sourceComponent === "vertical" || line.sourceComponent === "horizontal"');
  expect(engine).toContain("canonicalize(expectedReferralLines)");
  expect(engine).toContain("V4 referral evidence rows diverge from the canonical V2 destination entitlements");
});

test("V5 cash and TAHAWY entitlements are snapshotted and committed in the same atomic fulfillment batch", () => {
  expect(fulfillment).toContain("planCommissionTahawyEntitlements({");
  expect(fulfillment).toContain('planCommissionTahawyEntitlements,');
  expect(fulfillment).not.toContain('from "../commerce/commission-tahawy-allocation"');
  expect(engine).toContain("export function planCommissionTahawyEntitlements(");
  expect(fulfillment).toContain("commissionTahawy:tahawyPlan?.commissionTahawy ?? null");
  expect(fulfillment).toContain("tahawyRateRuleVersion:tahawyPlan?.rateRuleVersion ?? null");
  expect(fulfillment).toContain("buildCommissionPendingTahawyStatements({");
  expect(fulfillment).toContain("let destinationCommitValid:boolean;");
  expect(fulfillment).toContain("let tahawyCommitValid:boolean;");
  expect(fulfillment).toContain("const guardIndex=statements.length");
  expect(fulfillment).toContain("const requiredChangeIndexes=[0,1,fulfilledEventIndex,guardIndex,");
  expect(fulfillment).toContain("requiredChangeIndexes.some(index => { const changes=Number(results[index]?.meta?.changes ?? Number.NaN); return index===0 ? changes<1 : changes!==1; })");
  expect(fulfillment).toContain("tahawyCommitValid");
  expect(fulfillment).toContain("commit.line_count===commit.actual_ledger_count");
  expect(fulfillment).toContain("commit.actual_ledger_count");

  expect(fulfillment).toContain("لقطة العمولة المشتركة الجديدة تتطلب إصدار توزيع V2");
  expect(engine).toContain("export function buildCommissionPendingTahawyStatements(");
  expect(engine).toContain("pending commission vault and TAHAWY entitlement plan snapshots do not reconcile");
  const transition = fulfillment.indexOf("statements.push(buildOrderVaultFulfillmentTransition({db,orderId:order.id");
  const tahawy = fulfillment.indexOf("statements.push(...buildCommissionPendingTahawyStatements");
  const guard = fulfillment.indexOf("const guardIndex=statements.length");
  expect(tahawy).toBeGreaterThan(transition);
  expect(guard).toBeGreaterThan(tahawy);
});
