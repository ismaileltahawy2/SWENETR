import { describe, expect, test } from "bun:test";
import { dispatchServerCommerceRead } from "../src/lib/ai/server-commerce-read-dispatch";
import { createSessionBoundAiTask } from "../src/lib/ai/server-task-factory";

const now = new Date().toISOString();
const task = createSessionBoundAiTask({
  actor: { id: "customer-1", role: "customer" },
  capabilityId: "catalog.public.read",
  now,
  idempotencyKey: "server-read-dispatch-1",
  createId: () => "11111111-1111-4111-8111-111111111111",
})!.task;

describe("server commerce read dispatch boundary", () => {
  test("does not accept caller-supplied handler authority", async () => {
    let injectedHandlerCalls = 0;
    let databaseQueries = 0;
    const db = { prepare() { databaseQueries += 1; throw new Error("unexpected query"); } };
    const result = await dispatchServerCommerceRead({
      db: db as never,
      task,
      authorization: {
        authenticated: true,
        actorId: "different-customer",
        role: "customer",
        tenantId: "different-customer",
        now,
        resourceOwners: {},
      },
      handlers: {
        "catalog-guide": async () => {
          injectedHandlerCalls += 1;
          return {};
        },
      },
    } as never);

    expect(result).toEqual({ status: "rejected", reason: "authorization_denied" });
    expect(injectedHandlerCalls).toBe(0);
    expect(databaseQueries).toBe(0);
  });

  test("rejects unauthenticated requests before any read adapter reaches the database", async () => {
    let databaseQueries = 0;
    const db = { prepare() { databaseQueries += 1; throw new Error("unexpected query"); } };
    const result = await dispatchServerCommerceRead({
      db: db as never,
      task,
      authorization: {
        authenticated: false,
        actorId: "customer-1",
        role: "customer",
        tenantId: "customer-1",
        now,
        resourceOwners: {},
      },
    });

    expect(result).toMatchObject({ status: "rejected", reason: "authorization_denied" });
    expect(databaseQueries).toBe(0);
  });
});
