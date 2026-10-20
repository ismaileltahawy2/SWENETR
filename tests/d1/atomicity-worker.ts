import { cancelPendingOrder } from "../../src/lib/commerce/cancellation";
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { fulfillAcceptedOrder } from "../../src/lib/commerce/fulfillment";

type TestEnv = { DB: D1Database };
type BindValue = string | number | null;

async function run(db: D1Database, sql: string, values: BindValue[] = []) {
  return db.prepare(sql).bind(...values).run();
}
async function first<T>(db: D1Database, sql: string, values: BindValue[] = []) {
  return db.prepare(sql).bind(...values).first<T>();
}
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
async function createMerchant(db: D1Database, id: string) {
  await run(db, "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,'merchant')",
    [id, id, id + "@example.test", "test-hash", "test-salt"]);
}
async function createProduct(db: D1Database, id: string, ownerId: string, identityId: string | null = null) {
  await run(db, "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'Test',10000,'EGP',2,'active',?)",
    [id, ownerId, id, identityId]);
}
async function createOrder(db: D1Database, id: string, productId: string, merchantId: string, identityId: string | null = null) {
  await run(db, "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id) VALUES (?,?,?,?,?,?,1,10000,10000,'EGP','accepted',?)",
    [id, productId, merchantId, "Test Buyer", "01000000000", "Isolated D1 test", identityId]);
}
async function createAllocation(db: D1Database, id: string, orderId: string) {
  await run(db, "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) VALUES (?,?,?,'EGP',10000,100,50,40,10,NULL,'pending')",
    [id, orderId, "commission:" + orderId]);
}

export default {
  async fetch(request: Request, env: TestEnv): Promise<Response> {
    if (new URL(request.url).pathname !== "/__test/run") {
      return new Response("not found", { status: 404 });
    }
    try {
      const db = env.DB;

      // D1 batch rollback: first statement can succeed, second must fail on unique order allocation.
      await createMerchant(db, "d1-rollback-merchant");
      await createProduct(db, "d1-rollback-product", "d1-rollback-merchant");
      await createOrder(db, "d1-rollback-order", "d1-rollback-product", "d1-rollback-merchant");
      await createAllocation(db, "d1-rollback-allocation", "d1-rollback-order");
      let batchFailed = false;
      try {
        await db.batch([
          db.prepare("UPDATE orders SET status='fulfilled' WHERE id=? AND status='accepted'").bind("d1-rollback-order"),
          db.prepare("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) VALUES (?,?,?,'EGP',10000,100,50,40,10,NULL,'pending')")
            .bind("d1-rollback-duplicate", "d1-rollback-order", "commission:d1-rollback-order"),
        ]);
      } catch {
        batchFailed = true;
      }
      const rollbackOrder = await first<{status:string}>(db, "SELECT status FROM orders WHERE id=?", ["d1-rollback-order"]);
      const rollbackAllocations = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id=?", ["d1-rollback-order"]);
      assert(batchFailed, "duplicate allocation should fail the D1 batch");
      assert(rollbackOrder?.status === "accepted", "D1 batch failure must roll back the earlier fulfillment update");
      assert(rollbackAllocations?.count === 1, "failed batch must not add a duplicate allocation");

      // The safe sequence: allocation first, then fulfillment, with the DB trigger enforcing the invariant.
      await createMerchant(db, "d1-safe-merchant");
      await createProduct(db, "d1-safe-product", "d1-safe-merchant");
      await createOrder(db, "d1-safe-order", "d1-safe-product", "d1-safe-merchant");
      const safeResult = await fulfillAcceptedOrder(db, "d1-safe-merchant", "d1-safe-order");
      assert(safeResult.ok, "actual fulfillment service should succeed on an accepted order");
      const safeOrder = await first<{status:string}>(db, "SELECT status FROM orders WHERE id=?", ["d1-safe-order"]);
      const safeAllocationCount = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id=?", ["d1-safe-order"]);
      assert(safeOrder?.status === "fulfilled", "allocation-first fulfillment should complete the order");
      assert(safeAllocationCount?.count === 1, "actual fulfillment service should write exactly one allocation");

      // Every Association pool unit must be either rewarded or explicitly reserved.
      const safePool = await first<{association_pool_minor:number}>(db,
        "SELECT association_pool_minor FROM commission_allocations WHERE order_id=?", ["d1-safe-order"]);
      const safeRewards = await first<{amount:number}>(db,
        "SELECT COALESCE(SUM(amount_minor),0) AS amount FROM association_pool_rewards WHERE order_id=?", ["d1-safe-order"]);
      const safeAssociationReserve = await first<{amount:number}>(db,
        "SELECT COALESCE(SUM(amount_minor),0) AS amount FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND bucket_key='association'", ["d1-safe-order"]);
      assert(safePool?.association_pool_minor === (safeRewards?.amount ?? 0) + (safeAssociationReserve?.amount ?? 0),
        "Association rewards plus Association reserve must equal the allocation pool exactly");

      // Stale Association eligibility must be rejected at the exact reward-write boundary.
      await createMerchant(db, "d1-eligibility-seller");
      await createMerchant(db, "d1-eligibility-candidate");
      await run(db, "INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status) VALUES (?,?,?,'new',?,'verified')",
        ["d1-eligibility-identity", "TestBrand", "ExactModel", "testbrand-exactmodel"]);
      await createProduct(db, "d1-eligibility-seller-product", "d1-eligibility-seller", "d1-eligibility-identity");
      await createProduct(db, "d1-eligibility-candidate-product", "d1-eligibility-candidate", "d1-eligibility-identity");
      await createOrder(db, "d1-eligibility-order", "d1-eligibility-seller-product", "d1-eligibility-seller", "d1-eligibility-identity");
      const racingDb = {
        prepare: (sql: string) => db.prepare(sql),
        batch: async (statements: D1PreparedStatement[]) => {
          // Inject the eligibility change after the real service's candidate read and immediately before its D1 batch.
          await run(db, "UPDATE merchant_association_memberships SET status='suspended' WHERE merchant_id=?", ["d1-eligibility-candidate"]);
          return db.batch(statements);
        },
      } as unknown as D1Database;
      let staleRewardRejected = false;
      try {
        await fulfillAcceptedOrder(racingDb, "d1-eligibility-seller", "d1-eligibility-order");
      } catch {
        staleRewardRejected = true;
      }
      const staleOrder = await first<{status:string}>(db, "SELECT status FROM orders WHERE id=?", ["d1-eligibility-order"]);
      const staleAllocations = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id=?", ["d1-eligibility-order"]);
      const staleRewards = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE order_id=?", ["d1-eligibility-order"]);
      const staleReserves = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?)", ["d1-eligibility-order"]);
      assert(staleRewardRejected, "stale Association eligibility should abort the actual fulfillment service batch");
      assert(staleOrder?.status === "accepted", "stale eligibility failure must not leave the order fulfilled");
      assert(staleAllocations?.count === 0 && staleRewards?.count === 0 && staleReserves?.count === 0, "stale eligibility failure must roll back allocation, rewards, and reserves");

      // Race the actual cancellation and fulfillment services against one reserved unit of stock.
      await createMerchant(db, "d1-race-merchant");
      await createProduct(db, "d1-race-product", "d1-race-merchant");
      await createOrder(db, "d1-race-order", "d1-race-product", "d1-race-merchant");
      await run(db, "UPDATE products SET stock=stock-1 WHERE id=?", ["d1-race-product"]);
      const [fulfillmentOutcome, cancellationOutcome] = await Promise.allSettled([
        fulfillAcceptedOrder(db, "d1-race-merchant", "d1-race-order"),
        cancelPendingOrder(db, "d1-race-merchant", "d1-race-order"),
      ]);
      const raceState = await first<{status:string;stock:number}>(db,
        "SELECT o.status,p.stock FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id=?",
        ["d1-race-order"]);
      const raceAllocations = await first<{count:number}>(db,
        "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id=?", ["d1-race-order"]);
      assert(raceState?.status === "cancelled" || raceState?.status === "fulfilled", "race must end in exactly one terminal order state");
      const cancelRetry = await cancelPendingOrder(db, "d1-race-merchant", "d1-race-order");
      const stockAfterRetry = await first<{stock:number}>(db, "SELECT stock FROM products WHERE id=?", ["d1-race-product"]);
      assert(!cancelRetry.ok, "a repeated cancellation must not transition the order again");
      if (raceState.status === "cancelled") {
        assert(raceState.stock === 2 && stockAfterRetry?.stock === 2, "cancellation must restore stock exactly once");
        assert(raceAllocations?.count === 0, "cancelled order must not retain a commission allocation");
        assert(cancellationOutcome.status === "fulfilled" && cancellationOutcome.value.ok, "cancellation should win the cancelled outcome");
      } else {
        assert(raceState.stock === 1 && stockAfterRetry?.stock === 1, "fulfilled order must not restore sold stock");
        assert(raceAllocations?.count === 1, "fulfilled order must have exactly one allocation");
        assert(fulfillmentOutcome.status === "fulfilled" && fulfillmentOutcome.value.ok, "fulfillment should win the fulfilled outcome");
        assert(cancellationOutcome.status === "fulfilled" && !cancellationOutcome.value.ok, "cancellation must lose cleanly after fulfillment");
      }

      // Race two independent checkout batches against one remaining unit of stock.
      // This mirrors placeOrder's conditional decrement + INSERT ... SELECT WHERE changes()=1.
      await createMerchant(db, "d1-checkout-race-merchant");
      await createProduct(db, "d1-checkout-race-product", "d1-checkout-race-merchant");
      await run(db, "UPDATE products SET stock=1 WHERE id=?", ["d1-checkout-race-product"]);
      const checkout = (orderId: string, customerName: string) => db.batch([
        db.prepare("UPDATE products SET stock=stock-1 WHERE id=? AND status='active' AND stock>=1").bind("d1-checkout-race-product"),
        db.prepare("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,commission_status) SELECT ?,? ,? ,? ,'01000000000','Isolated concurrent checkout',1,10000,10000,'EGP','pending','not_applicable' WHERE changes()=1")
          .bind(orderId, "d1-checkout-race-product", "d1-checkout-race-merchant", customerName),
      ]);
      const checkoutOutcomes = await Promise.allSettled([
        checkout("d1-checkout-race-order-a", "Buyer A"),
        checkout("d1-checkout-race-order-b", "Buyer B"),
      ]);
      const checkoutStock = await first<{stock:number}>(db, "SELECT stock FROM products WHERE id=?", ["d1-checkout-race-product"]);
      const checkoutOrders = await first<{count:number;quantity:number}>(db,
        "SELECT COUNT(*) AS count, COALESCE(SUM(quantity),0) AS quantity FROM orders WHERE product_id=?",
        ["d1-checkout-race-product"]);
      assert(checkoutOutcomes.every((outcome) => outcome.status === "fulfilled"), "both concurrent checkout attempts should complete without unhandled database errors");
      assert(checkoutStock?.stock === 0, "concurrent checkout must never drive stock below zero");
      assert(checkoutOrders?.count === 1 && checkoutOrders.quantity === 1,
        "only one checkout may reserve the single remaining unit");

      return Response.json({ ok: true, d1BatchRollback: true, allocationFirstFulfillment: true, staleAssociationEligibilityRejected: true, cancellationFulfillmentRaceConservedStock: true, concurrentCheckoutLimitedStockConserved: true });
    } catch (error) {
      return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 500 });
    }
  },
};
