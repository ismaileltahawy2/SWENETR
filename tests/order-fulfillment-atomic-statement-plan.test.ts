import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";
import { buildOrderFulfillmentAtomicStatementPlan } from "../src/lib/commerce/order-fulfillment-atomic-statement-plan";

type Prepared = { sql: string; values: unknown[]; bind: (...values: unknown[]) => Prepared };
function createDb() {
  const prepared: Prepared[] = [];
  const db = {
    prepare(sql: string) {
      const statement: Prepared = {
        sql,
        values: [],
        bind(...values: unknown[]) {
          statement.values = values;
          prepared.push(statement);
          return statement;
        },
      };
      return statement;
    },
  };
  return { db, prepared };
}

function buildPlan(withV2Evidence = false) {
  const { db, prepared } = createDb();
  let id = 0;
  const plan = buildOrderFulfillmentAtomicStatementPlan({
    db,
    createId: () => `generated-${++id}`,
    orderId: "order-atomic-plan",
    merchantId: "merchant-atomic-plan",
    customerId: withV2Evidence ? "customer-atomic-plan" : null,
    currency: "EGP",
    allocationId: "allocation-atomic-plan",
    allocationRuleVersion: "commission-split-v2-50-20-20-10",
    allocationInsert: { sql: "INSERT ALLOCATION", values: ["allocation-atomic-plan", "order-atomic-plan"] },
    horizontalEligibilityDecisionRows: [{
      id: "horizontal-decision-1",
      decision: {
        merchantId: "merchant-prior",
        canonicalProductId: "canonical-product-1",
        routeHopId: "route-hop-1",
        priorFulfilledSales: 3,
        stockAtDecision: 0,
        stockoutEpisodeId: "stockout-1",
        entitlementCountBefore: 0,
        entitlementSequence: 1,
        eligible: true,
        reason: "eligible",
        snapshotJson: "{}",
      },
    }],
    componentAmounts: {
      project: 100n,
      referralTree: 200n,
      transactionReferral: 300n,
      association: 400n,
    },
    referralShareMinor: 50,
    associationPoolMinor: 0,
    associationPoolTahawy: 0n,
    eligibleMerchantIds: [],
    associationRewards: [],
    matchedProductByMerchant: new Map(),
    canonicalProductId: null,
    identityNeedsReview: false,
    routeFulfilledEvidenceId: "route-evidence-1",
    routeFulfilledEventId: "route-event-1",
    referralV2Evidence: withV2Evidence ? {
      evidenceInsert: {
        sql: "INSERT V2 EVIDENCE",
        values: ["v2-evidence-1", "allocation-atomic-plan"],
        expected: { id: "v2-evidence-1", snapshot_sha256: "a".repeat(64) },
      },
      ancestryGuard: { sql: "V2 ANCESTRY GUARD", values: [] },
    } : null,
  });
  return { plan, prepared };
}

test("preserves the legacy fulfillment statement order and transition result index", () => {
  const { plan, prepared } = buildPlan();
  expect(plan.statements[0]).toMatchObject({ sql: "INSERT ALLOCATION" });
  const horizontalIndex = plan.statements.findIndex((statement) =>
    (statement as Prepared).sql.includes("INSERT INTO horizontal_referral_eligibility_decisions"),
  );
  const accrualIndexes = plan.statements
    .map((statement, index) => ({ statement: statement as Prepared, index }))
    .filter(({ statement }) => statement.sql.includes("INSERT INTO commission_component_accruals"))
    .map(({ index }) => index);
  const transitionIndex = plan.statements.findIndex((statement) =>
    (statement as Prepared).sql.includes("UPDATE orders SET status='fulfilled'"),
  );
  const reserveIndex = plan.statements.findIndex((statement) =>
    (statement as Prepared).sql.includes("INSERT INTO commission_reserves") &&
    (statement as Prepared).sql.includes("'referral'"),
  );
  const associationIndex = plan.statements.findIndex((statement) =>
    (statement as Prepared).sql.includes("INSERT INTO association_pool_rewards"),
  );
  const commissionEventIndex = plan.statements.findIndex((statement) =>
    (statement as Prepared).sql.includes("'commission_allocated'"),
  );
  const terminalGuardIndex = plan.statements.findIndex((statement) =>
    (statement as Prepared).sql.includes("'fulfillment_guard'"),
  );

  expect(horizontalIndex).toBeGreaterThan(0);
  expect(accrualIndexes).toHaveLength(4);
  expect(accrualIndexes.every((index) => index > horizontalIndex && index < transitionIndex)).toBe(true);
  expect(plan.fulfillmentTransitionResultIndex).toBe(transitionIndex);
  expect(plan.fulfillmentTransitionResultIndex).toBe(1 + 1 + 4);
  const v3PreTransitionStatements = plan.statements.slice(1, plan.fulfillmentTransitionResultIndex);
  const v3TransitionResultIndex = 1 + 1 + v3PreTransitionStatements.length;
  expect(v3TransitionResultIndex).toBe(plan.fulfillmentTransitionResultIndex + 1);
  expect(reserveIndex).toBeGreaterThan(transitionIndex);
  expect(associationIndex).toBe(-1);
  expect(commissionEventIndex).toBeGreaterThan(transitionIndex);
  expect(terminalGuardIndex).toBeGreaterThan(commissionEventIndex);
  expect(prepared[0]?.sql).toBe("INSERT ALLOCATION");
});

test("inserts V2 evidence immediately after the transition without shifting its result index", () => {
  const { plan } = buildPlan(true);
  const transitionIndex = plan.fulfillmentTransitionResultIndex;
  expect((plan.statements[transitionIndex] as Prepared).sql)
    .toContain("UPDATE orders SET status='fulfilled'");
  expect((plan.statements[transitionIndex + 1] as Prepared).sql).toBe("INSERT V2 EVIDENCE");
  expect((plan.statements[plan.statements.length - 2] as Prepared).sql).toBe("V2 ANCESTRY GUARD");
  expect((plan.statements[plan.statements.length - 1] as Prepared).sql)
    .toContain("'fulfillment_guard'");
});

test("merchant fulfillment API throttles accepted attempts before quantity and financial evidence while preserving replay", () => {
  const source = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export const updateOrderStatus");
  const handler = source.slice(start);
  const auth = handler.indexOf('user.role !== "merchant"');
  const fulfillmentGate = handler.indexOf('if (data.status === "fulfilled")');
  const limiter = handler.indexOf('digestKey("merchant-order-fulfillment:" + user.id + ":" + ip)');
  const orderStateRead = handler.indexOf('let order = await (async()=>{try{return await db.prepare("SELECT id,product_id,merchant_id');
  const replayLimiter = handler.indexOf('digestKey("merchant-order-fulfillment-replay:"');
  const quantityEvidenceRead = handler.indexOf("SELECT id,sequence_number,accepted_quantity,remaining_quantity");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(handler).toContain("requireSameOriginRequest()");
  expect(handler).toContain("requestIp()");
  expect(handler).toContain("incrementRateLimit(db, rateKey) > 20");
  expect(auth).toBeGreaterThanOrEqual(0);
  expect(fulfillmentGate).toBeGreaterThan(auth);
  expect(limiter).toBeGreaterThan(fulfillmentGate);
  expect(orderStateRead).toBeGreaterThan(fulfillmentGate);
  expect(replayLimiter).toBeGreaterThan(orderStateRead);
  expect(limiter).toBeGreaterThan(replayLimiter);
  expect(quantityEvidenceRead).toBeGreaterThan(limiter);
});

test("merchant acceptance and cancellation throttle new mutations only after actor-bound replay reconciliation", () => {
  const acceptance = readFileSync(new URL("../src/lib/api/order-acceptance.functions.ts", import.meta.url), "utf8");
  const cancellation = readFileSync(new URL("../src/lib/api/order-cancellation.functions.ts", import.meta.url), "utf8");
  const endpoint = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
  for (const [source, replay, scope, mutation] of [
    [acceptance, "hasCommittedAcceptance(db, orderId, merchantId)", "merchant-order-acceptance:", "acceptanceEventId=crypto.randomUUID()"],
    [cancellation, "hasCommittedCancellation(db, orderId, merchantId)", "merchant-order-cancellation:", "cancellationEventId=crypto.randomUUID()"],
  ] as const) {
    const replayIndex = source.indexOf(replay);
    const ipGate = source.indexOf("if (!clientIp) return null;");
    const limiter = source.indexOf('digestKey("' + scope + '" + merchantId + ":" + clientIp)');
    const writePlan = source.indexOf(mutation);
    expect(source).toContain("clientIp: string | null");
    expect(source).toContain("incrementRateLimit(db, rateKey) > 30");
    expect(replayIndex).toBeGreaterThanOrEqual(0);
    expect(ipGate).toBeGreaterThan(replayIndex);
    expect(limiter).toBeGreaterThan(ipGate);
    expect(writePlan).toBeGreaterThan(limiter);
  }
  expect(endpoint).toContain("cancelMerchantOrderAtomically(db,data.orderId,user.id,eventNote,clientIp)");
  expect(endpoint).toContain("acceptMerchantOrderAtomically(db,data.orderId,user.id,eventNote,clientIp)");
  expect(endpoint).toContain("تعذر التحقق من عنوان الاتصال لتنفيذ إلغاء الطلب");
  expect(endpoint).toContain("تعذر التحقق من عنوان الاتصال لتنفيذ قبول الطلب");
  expect(endpoint).not.toContain("cancelMerchantOrderAtomically(db,data.orderId,user.id,eventNote,requestIp())");
  expect(endpoint).not.toContain("acceptMerchantOrderAtomically(db,data.orderId,user.id,eventNote,requestIp())");
});
