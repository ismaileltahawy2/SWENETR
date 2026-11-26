import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/0295_automatic_partial_order_cancellation.sql", import.meta.url), "utf8");
const api = readFileSync(new URL("../src/lib/api/order-partial-cancellation.functions.ts", import.meta.url), "utf8");
const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
const fullCancellation = readFileSync(new URL("../src/lib/api/order-cancellation.functions.ts", import.meta.url), "utf8");
const customerApi = readFileSync(new URL("../src/lib/api/customer-orders.functions.ts", import.meta.url), "utf8");
const merchantApi = readFileSync(new URL("../src/lib/api/merchant-dashboard.functions.ts", import.meta.url), "utf8");
const customerUi = readFileSync(new URL("../src/routes/account.tsx", import.meta.url), "utf8");
const merchantUi = readFileSync(new URL("../src/routes/dashboard.tsx", import.meta.url), "utf8");

test("partial cancellation schema is append-only, actor-bound, idempotent and pre-fulfillment only", () => {
  expect(migration).toContain("CREATE TABLE order_quantity_adjustments");
  expect(migration).toContain("UNIQUE(order_id,sequence_number)");
  expect(migration).toContain("idempotency_key TEXT NOT NULL UNIQUE");
  expect(migration).toContain("NEW.sequence_number=COALESCE");
  expect(migration).toContain("o.status IN ('pending','accepted')");
  expect(migration).toContain("o.customer_user_id=NEW.actor_user_id");
  expect(migration).toContain("o.merchant_id=NEW.actor_user_id");
  expect(migration).toContain("NOT EXISTS(SELECT 1 FROM commission_pending_vault");
  expect(migration).toContain("NOT EXISTS(SELECT 1 FROM commission_allocations");
  expect(migration).toContain("s.status='order_pending'");
  expect(migration).toContain("CREATE TRIGGER trg_order_quantity_adjustment_no_update");
  expect(migration).toContain("CREATE TRIGGER trg_order_quantity_adjustment_no_delete");
});

test("partial cancellation records exact incremental and cumulative commission deltas", () => {
  expect(migration).toContain("adjustment_cancelled_commission_minor");
  expect(migration).toContain("adjustment_cancelled_buyer_commission_minor");
  expect(migration).toContain("adjustment_cancelled_seller_commission_minor");
  expect(migration).toContain("NEW.remaining_commission_minor=CAST((NEW.remaining_gross_minor*250+5000)/10000 AS INTEGER)");
  expect(migration).toContain("NEW.cancelled_commission_minor=o.commission_total_minor-NEW.remaining_commission_minor");
  expect(migration).toContain("NEW.remaining_quantity>0");
  expect(migration).toContain("EXISTS (SELECT 1 FROM commission_allocations a");
  expect(migration).toContain("OR EXISTS (");
});

test("customer and merchant identity are derived from the authenticated server session", () => {
  expect(api).toContain("const actor=await currentUser()");
  expect(api).toContain("actor.role!==\"customer\" && actor.role!==\"merchant\"");
  expect(api).toContain("customer_user_id=?");
  expect(api).toContain("merchant_id=?");
  expect(api).toContain("idempotencyKey:z.string()");
  expect(api).toContain("await db.batch([");
  expect(api).toContain("UPDATE products SET stock=stock+?");
  expect(api).toContain("event_type='partially_cancelled'");
});

test("fulfillment derives the remaining quantity and commission from immutable adjustments", () => {
  expect(fulfillment).toContain("ORDER BY sequence_number ASC");
  expect(fulfillment).toContain("reviseBuyerPaidCommissionOrderSnapshot");
  expect(fulfillment).toContain("quantityAdjustmentEvidenceSha256");
  expect(fulfillment).toContain("originalQuantity:originalOrderQuantity");
  expect(fulfillment).toContain("quantityAdjustmentIds:quantityAdjustments.map");
});

test("customer and merchant order projections expose remaining quantity and financial values", () => {
  expect(customerApi).toContain("AS remaining_quantity");
  expect(customerApi).toContain("AS remaining_buyer_commission_minor");
  expect(merchantApi).toContain("AS remaining_quantity");
  expect(merchantApi).toContain("AS remaining_seller_net_minor");
  expect(fullCancellation).toContain("o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0)");
  expect(customerUi).toContain("partiallyCancelOrder");
  expect(merchantUi).toContain("partiallyCancelOrder");
});
