import { describe, expect, test } from "bun:test";
import { createSessionBoundAiTask } from "../src/lib/ai/server-task-factory";
import { resourceOwnerLookupKey } from "../src/lib/ai/task-authorization";
import { planAgentDispatch, dispatchAgentTask } from "../src/lib/ai/agent-orchestrator";
import { listRegisteredAgents } from "../src/lib/ai/agent-registry";
import { listTrustedAgentHandlerIds, resolveTrustedAgentHandler } from "../src/lib/ai/trusted-agent-handler-registry";

const now = new Date().toISOString();
const makeTask = () => createSessionBoundAiTask({
  actor: { id: "customer-1", role: "customer" },
  capabilityId: "catalog.public.read",
  now,
  idempotencyKey: "catalog-request-123",
  createId: (() => {
    let n = 0;
    return () => (++n === 1
      ? "11111111-1111-4111-8111-111111111111"
      : "22222222-2222-4222-8222-222222222222");
  })(),
})!.task;

const auth = {
  authenticated: true,
  actorId: "customer-1",
  role: "customer" as const,
  tenantId: "customer-1",
  now,
  resourceOwners: {},
};

const validResult = (task: ReturnType<typeof makeTask>) => ({
  schemaVersion: 1 as const,
  taskId: task.taskId,
  tenantId: task.tenantId,
  status: "completed" as const,
  summary: "تم استرجاع المنتجات العامة.",
  evidence: [{ resourceType: "public_catalog_product", resourceId: "catalog" }],
  warnings: [],
  producedAt: now,
  sideEffectsPerformed: false as const,
  output: { products: [] },
});

describe("AI agent orchestrator and first runtime", () => {
  test("keeps registered agent identities and policy arrays immutable at runtime", () => {
    const agents = listRegisteredAgents();
    expect(Object.isFrozen(agents)).toBe(true);
    for (const agent of agents) {
      expect(Object.isFrozen(agent)).toBe(true);
      expect(Object.isFrozen(agent.capabilityIds)).toBe(true);
      expect(Object.isFrozen(agent.allowedRoles)).toBe(true);
    }
  });

  test("durable handler registry is deployment-owned and closed by default", () => {
    expect(listTrustedAgentHandlerIds()).toEqual([]);
    expect(resolveTrustedAgentHandler("catalog-guide")).toBeUndefined();
    expect(resolveTrustedAgentHandler("attacker-injected-agent")).toBeUndefined();
  });

  test("routes a public catalog read to the single registered catalog guide", () => {
    const plan = planAgentDispatch(makeTask(), auth);
    expect(plan).toMatchObject({
      accepted: true,
      agent: { id: "catalog-guide", capabilityIds: ["catalog.public.read"] },
    });
  });

  test("rejects multi-capability or multi-resource tasks before routing", () => {
    const task = makeTask();
    expect(planAgentDispatch({
      ...task,
      capabilityIds: ["catalog.public.read", "merchants.public.directory.read"],
    }, auth)).toEqual({ accepted: false, reason: "unsupported_task_shape" });
    expect(planAgentDispatch({
      ...task,
      resourceScope: [...task.resourceScope, { ...task.resourceScope[0], id: "other" }],
    }, auth)).toEqual({ accepted: false, reason: "unsupported_task_shape" });
  });

  test("rejects a task whose authenticated principal does not match", () => {
    expect(planAgentDispatch(makeTask(), { ...auth, actorId: "another-user" }))
      .toEqual({ accepted: false, reason: "authorization_denied" });
  });

  test("does not dispatch if the server has no handler for the selected agent", async () => {
    const result = await dispatchAgentTask({ task: makeTask(), authorization: auth, handlers: {} });
    expect(result).toEqual({
      status: "failed", agentId: "catalog-guide", reason: "handler_unavailable",
    });
  });

  test("rejects top-level dispatcher accessors without evaluating them", async () => {
    let getterCalls = 0;
    const input = Object.defineProperty({
      task: makeTask(),
      authorization: auth,
    }, "handlers", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return { "catalog-guide": async () => validResult(makeTask()) };
      },
    });
    const result = await dispatchAgentTask(input as never);
    expect(getterCalls).toBe(0);
    expect(result).toEqual({ status: "rejected", reason: "invalid_task" });
  });

  test("rejects unknown dispatcher input keys before invoking a handler", async () => {
    let invoked = false;
    const result = await dispatchAgentTask({
      task: makeTask(),
      authorization: auth,
      handlers: { "catalog-guide": async () => { invoked = true; return validResult(makeTask()); } },
      injectedContext: "must-not-be-accepted",
    } as never);
    expect(invoked).toBe(false);
    expect(result).toEqual({ status: "rejected", reason: "invalid_task" });
  });

  test("does not dispatch an inherited handler that is absent from the server registry", async () => {
    let invoked = false;
    const handlers = Object.create({
      "catalog-guide": async () => { invoked = true; return {}; },
    }) as Record<string, ((context: { task: ReturnType<typeof makeTask> }) => Promise<unknown>) | undefined>;
    const result = await dispatchAgentTask({
      task: makeTask(),
      authorization: auth,
      handlers,
    });
    expect(invoked).toBe(false);
    expect(result).toEqual({
      status: "failed",
      agentId: "catalog-guide",
      reason: "handler_unavailable",
    });
  });

  test("does not invoke accessor-backed handler registry entries", async () => {
    let getterCalls = 0;
    const handlers = Object.defineProperty({}, "catalog-guide", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return async () => validResult(makeTask());
      },
    }) as Record<string, ((context: { task: ReturnType<typeof makeTask> }) => Promise<unknown>) | undefined>;
    const result = await dispatchAgentTask({
      task: makeTask(),
      authorization: auth,
      handlers,
    });
    expect(getterCalls).toBe(0);
    expect(result).toEqual({
      status: "failed",
      agentId: "catalog-guide",
      reason: "handler_unavailable",
    });
  });

  test("passes a deeply frozen task scope to the registered agent handler", async () => {
    const task = makeTask();
    let frozenScope = false;
    const result = await dispatchAgentTask({
      task,
      authorization: auth,
      handlers: { "catalog-guide": async ({ task: handlerTask }) => {
        frozenScope =
          Object.isFrozen(handlerTask) &&
          Object.isFrozen(handlerTask.principal) &&
          Object.isFrozen(handlerTask.capabilityIds) &&
          Object.isFrozen(handlerTask.resourceScope) &&
          Object.isFrozen(handlerTask.resourceScope[0]);
        return validResult(task);
      } },
    });
    expect(frozenScope).toBe(true);
    expect(result.status).toBe("succeeded");
  });

  test("validates handler output and rejects attempted side effects or sensitive fields", async () => {
    const task = makeTask();
    const good = await dispatchAgentTask({
      task, authorization: auth,
      handlers: { "catalog-guide": async () => validResult(task) },
    });
    expect(good.status).toBe("succeeded");

    const bad = await dispatchAgentTask({
      task, authorization: auth,
      handlers: { "catalog-guide": async () => ({
        ...validResult(task), sideEffectsPerformed: true,
      }) },
    });
    expect(bad).toMatchObject({ status: "failed", reason: "invalid_agent_result" });

    const sensitive = await dispatchAgentTask({
      task, authorization: auth,
      handlers: { "catalog-guide": async () => ({
        ...validResult(task), output: { products: [{ id: "p", customerPhone: "01000000000" }] },
      }) },
    });
    expect(sensitive).toMatchObject({ status: "failed", reason: "invalid_agent_result" });
  });

  test("aborts a read handler at the immutable task deadline even if the handler ignores cancellation", async () => {
    const task = { ...makeTask(), expiresAt: new Date(Date.now() + 15).toISOString() };
    let observedAbort = false;
    const result = await dispatchAgentTask({
      task, authorization: auth,
      handlers: { "catalog-guide": async ({ signal }) => {
        signal?.addEventListener("abort", () => { observedAbort = true; }, { once: true });
        return await new Promise(() => undefined);
      } },
    });
    expect(result).toEqual({
      status: "timed_out", agentId: "catalog-guide", reason: "deadline_exceeded",
    });
    expect(observedAbort).toBe(true);
  });

  test("does not start a handler when the caller has already cancelled dispatch", async () => {
    const controller = new AbortController();
    controller.abort();
    let invoked = false;
    const result = await dispatchAgentTask({
      task: makeTask(), authorization: auth, signal: controller.signal,
      handlers: { "catalog-guide": async () => { invoked = true; return {}; } },
    });
    expect(result).toEqual({
      status: "timed_out", agentId: "catalog-guide", reason: "cancelled",
    });
    expect(invoked).toBe(false);
  });

  test("forwards in-flight caller cancellation and terminates the dispatch", async () => {
    const task = makeTask();
    const controller = new AbortController();
    const pending = dispatchAgentTask({
      task,
      authorization: auth,
      signal: controller.signal,
      handlers: {
        "catalog-guide": async ({ signal }) => await new Promise((resolve) => {
          signal?.addEventListener("abort", () => resolve(validResult(task)), { once: true });
        }),
      },
    });
    await Promise.resolve();
    controller.abort("caller_cancelled");
    expect(await pending).toEqual({
      status: "timed_out",
      agentId: "catalog-guide",
      reason: "cancelled",
    });
  });

  test("contains handler failures without retrying or leaking exception data", async () => {
    const result = await dispatchAgentTask({
      task: makeTask(), authorization: auth,
      handlers: { "catalog-guide": async () => { throw new Error("private database detail"); } },
    });
    expect(result).toEqual({
      status: "failed", agentId: "catalog-guide", reason: "handler_failed",
    });
  });


  test("routes merchant inventory and orders to the merchant specialist", () => {
    for (const capabilityId of ["inventory.merchant.read-own", "orders.merchant.read-own"] as const) {
      const task = createSessionBoundAiTask({
        actor: { id: "merchant-1", role: "merchant" },
        capabilityId,
        now,
        idempotencyKey: `merchant-${capabilityId}-123`,
        createId: (() => {
          let n = 0;
          return () => (++n === 1
            ? "55555555-5555-4555-8555-555555555555"
            : "66666666-6666-4666-8666-666666666666");
        })(),
      })!.task;
      const merchantAuth = {
        ...auth, actorId: "merchant-1", tenantId: "merchant-1", role: "merchant" as const,
        resourceOwners: {
          [resourceOwnerLookupKey(task.resourceScope[0].type, task.resourceScope[0].id)]: "merchant-1",
        },
      };
      expect(planAgentDispatch(task, merchantAuth)).toMatchObject({
        accepted: true, agent: { id: "merchant-operations" },
      });
    }
  });

  test("routes public merchant directory and aggregate statistics to platform intelligence", () => {
    for (const capabilityId of [
      "merchants.public.directory.read",
      "platform.public.stats.read",
    ] as const) {
      const task = createSessionBoundAiTask({
        actor: { id: "customer-public", role: "customer" },
        capabilityId,
        now,
        idempotencyKey: `public-${capabilityId}-123`,
        createId: (() => {
          let n = 0;
          return () => (++n === 1
            ? "99999999-9999-4999-8999-999999999991"
            : "99999999-9999-4999-8999-999999999992");
        })(),
      })!.task;
      const publicAuth = {
        ...auth, actorId: "customer-public", tenantId: "customer-public",
        resourceOwners: {},
      };
      expect(planAgentDispatch(task, publicAuth)).toMatchObject({
        accepted: true,
        agent: { id: "platform-intelligence" },
      });
    }
  });

  test("routes customer order history to buyer support without granting merchant capabilities", () => {
    const task = createSessionBoundAiTask({
      actor: { id: "customer-2", role: "customer" },
      capabilityId: "orders.customer.read-own",
      now,
      idempotencyKey: "buyer-orders-request-123",
      createId: (() => {
        let n = 0;
        return () => (++n === 1
          ? "77777777-7777-4777-8777-777777777777"
          : "88888888-8888-4888-8888-888888888888");
      })(),
    })!.task;
    const buyerAuth = {
      ...auth, actorId: "customer-2", tenantId: "customer-2", role: "customer" as const,
      resourceOwners: {
        [resourceOwnerLookupKey(task.resourceScope[0].type, task.resourceScope[0].id)]: "customer-2",
      },
    };
    expect(planAgentDispatch(task, buyerAuth)).toMatchObject({
      accepted: true, agent: { id: "buyer-support" },
    });
  });


  test("denies role escalation before invoking any merchant-only specialist", () => {
    const merchantTask = createSessionBoundAiTask({
      actor: { id: "customer-role-probe", role: "customer" },
      capabilityId: "inventory.merchant.read-own",
      now,
      idempotencyKey: "customer-cannot-read-merchant-inventory",
      createId: (() => {
        let n = 0;
        return () => (++n === 1
          ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"
          : "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2");
      })(),
    });
    expect(merchantTask).toBeNull();
  });

  test("denies direct task routing when authenticated role is outside the assigned agent role set", () => {
    const task = createSessionBoundAiTask({
      actor: { id: "merchant-role-probe", role: "merchant" },
      capabilityId: "inventory.merchant.read-own",
      now,
      idempotencyKey: "merchant-role-routing-probe",
      createId: (() => {
        let n = 0;
        return () => (++n === 1
          ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1"
          : "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2");
      })(),
    })!.task;
    const denied = planAgentDispatch(task, {
      ...auth,
      actorId: "merchant-role-probe",
      tenantId: "merchant-role-probe",
      role: "customer",
      resourceOwners: {
        [resourceOwnerLookupKey(task.resourceScope[0].type, task.resourceScope[0].id)]: "merchant-role-probe",
      },
    });
    expect(denied).toEqual({ accepted: false, reason: "agent_role_denied" });
  });

  test("does not route prepare-only supplier capabilities to read specialists", () => {
    const task = createSessionBoundAiTask({
      actor: { id: "supplier-role-probe", role: "supplier" },
      capabilityId: "supplier.workspace.prepare",
      now,
      idempotencyKey: "supplier-prepare-routing-probe",
      createId: (() => {
        let n = 0;
        return () => (++n === 1
          ? "cccccccc-cccc-4ccc-8ccc-ccccccccccc1"
          : "cccccccc-cccc-4ccc-8ccc-ccccccccccc2");
      })(),
    })!.task;
    expect(planAgentDispatch(task, {
      ...auth,
      actorId: "supplier-role-probe",
      tenantId: "supplier-role-probe",
      role: "supplier",
      resourceOwners: {
        [resourceOwnerLookupKey(task.resourceScope[0].type, task.resourceScope[0].id)]: "supplier-role-probe",
      },
    })).toEqual({ accepted: false, reason: "unsupported_task_shape" });
  });

  test("private resource ownership remains resolved only through exact typed keys", () => {
    expect(resourceOwnerLookupKey("public_catalog_product", "catalog"))
      .toBe('["public_catalog_product","catalog"]');
  });
});
