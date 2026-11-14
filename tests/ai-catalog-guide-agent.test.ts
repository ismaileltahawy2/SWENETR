import { describe, expect, test } from "bun:test";
import { createPublicCatalogGuideHandler } from "../src/lib/ai/catalog-guide-agent";
import { createSessionBoundAiTask } from "../src/lib/ai/server-task-factory";

describe("public catalog guide adapter", () => {
  test("uses the existing public read query and explicit projection", async () => {
    let query = "";
    const db = {
      prepare(sql: string) {
        query = sql;
        return {
          async all<T>() {
            return { results: [{
              id: "product-1", title: "Book", description: "Public item",
              category: "Books", price_minor: 2500, currency: "EGP",
              currency_minor_digits: 2, stock: 4, status: "active",
              created_at: "2026-11-14T07:00:00.000Z",
            }] as T[] };
          },
        };
      },
    };
    const task = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "catalog.public.read",
      now: "2026-11-14T08:00:00.000Z",
      idempotencyKey: "catalog-agent-test-1",
      createId: (() => {
        let n = 0;
        return () => (++n === 1
          ? "11111111-1111-4111-8111-111111111111"
          : "22222222-2222-4222-8222-222222222222");
      })(),
    })!.task;

    const handler = createPublicCatalogGuideHandler(db, () => "2026-11-14T08:01:00.000Z");
    const result = await handler({ task });
    expect(query).toContain("status='active'");
    expect(query).toContain("deleted_at IS NULL");
    expect(result).toMatchObject({
      status: "completed",
      sideEffectsPerformed: false,
      output: { products: [{
        id: "product-1", title: "Book", priceMinor: 2500,
        currency: "EGP", availableStock: 4,
      }] },
    });
    expect((result as { output: { products: Array<Record<string, unknown>> } })
      .output.products[0]).not.toHaveProperty("owner_id");
  });

  test("fails closed for an unexpected resource scope", async () => {
    const db = { prepare: () => ({ all: async () => ({ results: [] }) }) };
    const task = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "catalog.public.read",
      now: "2026-11-14T08:00:00.000Z",
      idempotencyKey: "catalog-agent-test-2",
      createId: (() => {
        let n = 0;
        return () => (++n === 1
          ? "33333333-3333-4333-8333-333333333333"
          : "44444444-4444-4444-8444-444444444444");
      })(),
    })!.task;
    const handler = createPublicCatalogGuideHandler(db, () => "2026-11-14T08:01:00.000Z");
    await expect(handler({
      task: { ...task, resourceScope: [{ ...task.resourceScope[0], id: "other" }] },
    })).rejects.toThrow();
  });
});
