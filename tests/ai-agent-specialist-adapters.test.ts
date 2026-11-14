import { describe, expect, test } from "bun:test";
import { createSessionBoundAiTask } from "../src/lib/ai/server-task-factory";
import { createPublicPlatformIntelligenceHandler } from "../src/lib/ai/public-platform-intelligence-agent";
import { createMerchantOperationsHandler } from "../src/lib/ai/merchant-operations-agent";
import { createBuyerSupportHandler } from "../src/lib/ai/buyer-support-agent";

function makeTask(actor: { id: string; role: "customer" | "merchant" }, capabilityId: string, suffix: string) {
  let id = 0;
  return createSessionBoundAiTask({
    actor,
    capabilityId: capabilityId as never,
    now: "2026-11-14T08:00:00.000Z",
    idempotencyKey: `specialist-${suffix}-123`,
    createId: () => (++id === 1
      ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
      : "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"),
  })!.task;
}

describe("read-only specialist adapter boundaries", () => {
  test("platform statistics use aggregate query results only", async () => {
    let sql = "";
    const db = {
      prepare(query: string) {
        sql = query;
        return {
          async first() {
            return { registrations: 12, products: 7, orders: 5, completed: 3 };
          },
        };
      },
    };
    const task = makeTask({ id: "customer-1", role: "customer" }, "platform.public.stats.read", "stats");
    const result = await createPublicPlatformIntelligenceHandler(db as never, () => "2026-11-14T08:01:00.000Z")({ task });
    expect(sql).toContain("COUNT(*) FROM users");
    expect(sql).toContain("COUNT(*) FROM products");
    expect(sql).toContain("COUNT(*) FROM orders");
    expect(result).toMatchObject({
      sideEffectsPerformed: false,
      output: { stats: { registrations: 12, products: 7, orders: 5, completed: 3 } },
    });
  });

  test("merchant inventory binds the authenticated merchant and returns an allow-listed projection", async () => {
    let sql = "";
    let bindings: unknown[] = [];
    const db = {
      prepare(query: string) {
        sql = query;
        return {
          bind(...values: unknown[]) {
            bindings = values;
            return {
              async all() {
                return { results: [{
                  id: "product-1", title: "Item", category: "General",
                  price_minor: 1200, currency: "EGP", currency_minor_digits: 2,
                  stock: 4, status: "active",
                }] };
              },
            };
          },
        };
      },
    };
    const task = makeTask({ id: "merchant-1", role: "merchant" }, "inventory.merchant.read-own", "inventory");
    const result = await createMerchantOperationsHandler(db as never, () => "2026-11-14T08:01:00.000Z")({ task });
    expect(sql).toContain("WHERE owner_id=? AND deleted_at IS NULL");
    expect(bindings).toEqual(["merchant-1"]);
    expect(result).toMatchObject({
      sideEffectsPerformed: false,
      output: { products: [{ id: "product-1", title: "Item", stock: 4 }] },
    });
    expect(JSON.stringify(result)).not.toContain("owner_id");
  });

  test("buyer order history binds the authenticated customer and excludes contact data", async () => {
    let sql = "";
    let bindings: unknown[] = [];
    const db = {
      prepare(query: string) {
        sql = query;
        return {
          bind(...values: unknown[]) {
            bindings = values;
            return {
              async all() {
                return { results: [{
                  id: "order-1", product_id: "product-1", product_title: "Item",
                  merchant_name: "Merchant", quantity: 2, unit_price_minor: 500,
                  total_minor: 1000, currency: "EGP", currency_minor_digits: 2,
                  status: "fulfilled", created_at: "2026-11-14T07:00:00.000Z",
                }] };
              },
            };
          },
        };
      },
    };
    const task = makeTask({ id: "customer-1", role: "customer" }, "orders.customer.read-own", "buyer");
    const result = await createBuyerSupportHandler(db as never, () => "2026-11-14T08:01:00.000Z")({ task });
    expect(sql).toContain("WHERE o.customer_user_id = ?");
    expect(bindings).toEqual(["customer-1"]);
    expect(result).toMatchObject({
      sideEffectsPerformed: false,
      output: { orders: [{ id: "order-1", merchantName: "Merchant" }] },
    });
    expect(JSON.stringify(result)).not.toContain("customer_phone");
    expect(JSON.stringify(result)).not.toContain("delivery_address");
  });

  test("merchant order timeline is constrained by both authenticated merchant and order", async () => {
    let sql = "";
    let bindings: unknown[] = [];
    const db = {
      prepare(query: string) {
        sql = query;
        return {
          bind(...values: unknown[]) {
            bindings = values;
            return {
              async all() {
                return { results: [{ id: "event-1", event_type: "accepted", created_at: "2026-11-14T07:30:00.000Z" }] };
              },
            };
          },
        };
      },
    };
    const task = makeTask({ id: "merchant-1", role: "merchant" }, "orders.merchant.timeline.read-own", "merchant-timeline");
    const scopedTask = { ...task, resourceScope: task.resourceScope.map((resource) => ({ ...resource, id: "order-9" })) };
    const result = await createMerchantOperationsHandler(db as never)({ task: scopedTask });
    expect(sql).toContain("WHERE o.merchant_id = ?");
    expect(sql).toContain("AND o.id = ?");
    expect(sql).toContain("e.event_type IN ('created', 'accepted', 'fulfilled', 'cancelled')");
    expect(bindings).toEqual(["merchant-1", "order-9"]);
    expect(result).toMatchObject({ sideEffectsPerformed: false, output: { events: [{ id: "event-1", eventType: "accepted" }] } });
    expect(JSON.stringify(result)).not.toContain("note");
  });

  test("buyer order timeline is constrained by both authenticated customer and order", async () => {
    let sql = "";
    let bindings: unknown[] = [];
    const db = {
      prepare(query: string) {
        sql = query;
        return {
          bind(...values: unknown[]) {
            bindings = values;
            return {
              async all() {
                return { results: [{ id: "event-2", event_type: "fulfilled", created_at: "2026-11-14T07:45:00.000Z" }] };
              },
            };
          },
        };
      },
    };
    const task = makeTask({ id: "customer-1", role: "customer" }, "orders.customer.timeline.read-own", "buyer-timeline");
    const scopedTask = { ...task, resourceScope: task.resourceScope.map((resource) => ({ ...resource, id: "order-10" })) };
n    const result = await createBuyerSupportHandler(db as never)({ task: scopedTask });
    expect(sql).toContain("WHERE o.customer_user_id = ?");
    expect(sql).toContain("AND o.id = ?");
    expect(sql).toContain("e.event_type IN ('created', 'accepted', 'fulfilled', 'cancelled')");
    expect(bindings).toEqual(["customer-1", "order-10"]);
    expect(result).toMatchObject({ sideEffectsPerformed: false, output: { events: [{ id: "event-2", eventType: "fulfilled" }] } });
    expect(JSON.stringify(result)).not.toContain("note");
  });

  test("specialists reject a mismatched resource before touching the database", async () => {
    let queries = 0;
    const db = { prepare() { queries += 1; throw new Error("query must not run"); } };
    const task = makeTask({ id: "merchant-1", role: "merchant" }, "inventory.merchant.read-own", "scope");
    await expect(createMerchantOperationsHandler(db as never)({
      task: { ...task, resourceScope: [{ ...task.resourceScope[0], id: "merchant-2" }] },
    })).rejects.toThrow("Merchant inventory scope mismatch");
    expect(queries).toBe(0);
  });
});
