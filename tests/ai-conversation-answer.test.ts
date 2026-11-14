import { describe, expect, test } from "bun:test";
import { createSessionBoundAiTask } from "../src/lib/ai/server-task-factory";
import { buildAiConversationAnswer } from "../src/lib/ai/conversation-answer";

const now = "2026-11-14T09:00:00.000Z";
const task = createSessionBoundAiTask({
  actor: { id: "customer-1", role: "customer" },
  capabilityId: "catalog.public.read",
  now,
  idempotencyKey: "conversation-answer-test-1",
  createId: (() => {
    let n = 0;
    return () => (++n === 1
      ? "11111111-1111-4111-8111-111111111111"
      : "22222222-2222-4222-8222-222222222222");
  })(),
})!.task;

const base = {
  schemaVersion: 1 as const,
  taskId: task.taskId,
  tenantId: task.tenantId,
  summary: "تم استرجاع منتجين من الكتالوج العام.",
  evidence: [{ resourceType: "public_catalog_product", resourceId: "catalog" }],
  warnings: [],
  producedAt: now,
  sideEffectsPerformed: false as const,
};

describe("evidence-bound conversation answer composer", () => {
  test("passes through only the validated specialist projection and evidence", () => {
    const output = { products: [{
      id: "p-1", title: "Book", description: "Public item", category: "Books",
      priceMinor: 1200, currency: "EGP", currencyMinorDigits: 2,
      availableStock: 3, status: "active", createdAt: now,
    }] };
    expect(buildAiConversationAnswer(task, {
      ...base, status: "completed", output,
    }, "ar")).toEqual({
      status: "completed",
      locale: "ar",
      title: "تمت معالجة طلبك",
      summary: "تمت قراءة البيانات المطلوبة بنجاح.",
      data: output,
      evidence: base.evidence,
      warnings: [],
    });
  });

  test("does not expose arbitrary warning text in the user-facing answer", () => {
    const answer = buildAiConversationAnswer(task, {
      ...base,
      status: "completed",
      warnings: ["internal SQL: SELECT * FROM users; secret token"],
      output: { products: [] },
    }, "en");
    expect(answer).toMatchObject({
      status: "completed",
      warnings: ["This result includes additional limitations or notes."],
    });
    expect(JSON.stringify(answer)).not.toContain("SELECT * FROM users");
    expect(JSON.stringify(answer)).not.toContain("secret token");
  });

  test("renders clarification requests without evidence or data", () => {
    expect(buildAiConversationAnswer(task, {
      ...base,
      status: "needs_input",
      summary: "من فضلك حدد رقم الطلب.",
      evidence: [],
    }, "ar")).toEqual({
      status: "needs_input",
      locale: "ar",
      title: "نحتاج إلى توضيح",
      message: "يرجى تقديم البيانات المطلوبة لاستكمال الطلب.",
      warnings: [],
      evidence: [],
    });
  });

  test("does not pass through arbitrary completed or clarification summaries", () => {
    const completed = buildAiConversationAnswer(task, {
      ...base,
      status: "completed",
      summary: "internal SQL query and private customer details",
      output: { products: [] },
    }, "en");
    expect(completed).toMatchObject({
      status: "completed",
      summary: "The requested data was read successfully.",
    });
    expect(JSON.stringify(completed)).not.toContain("internal SQL");
    expect(JSON.stringify(completed)).not.toContain("private customer");

    const needsInput = buildAiConversationAnswer(task, {
      ...base,
      status: "needs_input",
      summary: "internal auth failure and private stack trace",
      evidence: [],
    }, "en");
    expect(needsInput).toMatchObject({
      status: "needs_input",
      message: "Please provide the required information to continue.",
    });
    expect(JSON.stringify(needsInput)).not.toContain("stack trace");
  });

  test("uses safe localized messages for blocked and failed outcomes", () => {
    const blocked = buildAiConversationAnswer(task, {
      ...base, status: "blocked", summary: "internal authorization stack trace", warnings: ["private auth diagnostic"],
    }, "en");
    expect(blocked).toMatchObject({
      status: "blocked",
      message: "The permissions or conditions required for this request are not available.",
      evidence: [],
    });
    expect(JSON.stringify(blocked)).not.toContain("stack trace");
    expect(JSON.stringify(blocked)).not.toContain("private auth diagnostic");

    const failed = buildAiConversationAnswer(task, {
      ...base, status: "failed", summary: "private database exception", warnings: ["database password leaked"],
    }, "ar");
    expect(failed).toMatchObject({
      status: "failed",
      message: "حدثت مشكلة أثناء معالجة الطلب. لم يتم تأكيد أي تغيير.",
      evidence: [],
    });
    expect(JSON.stringify(failed)).not.toContain("private database exception");
    expect(JSON.stringify(failed)).not.toContain("database password leaked");
  });

  test("rejects outputs that violate the task's capability-specific projection", () => {
    expect(buildAiConversationAnswer(task, {
      ...base, status: "completed", output: { products: [{ customerPhone: "01000000000" }] },
    }, "en")).toBeNull();
  });

  test("rejects mismatched task identity and side-effect claims", () => {
    expect(buildAiConversationAnswer(task, {
      ...base, taskId: "33333333-3333-4333-8333-333333333333",
      status: "completed", output: { products: [] },
    }, "en")).toBeNull();
    expect(buildAiConversationAnswer(task, {
      ...base, status: "completed", sideEffectsPerformed: true,
    }, "en")).toBeNull();
  });
  test("summarizes the latest validated customer order timeline event in Arabic", () => {
    const timelineTask = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "orders.customer.timeline.read-own",
      resourceId: "order-123",
      now,
      idempotencyKey: "conversation-answer-timeline-ar",
    })!.task;
    const timelineBase = {
      ...base,
      taskId: timelineTask.taskId,
      tenantId: timelineTask.tenantId,
      evidence: [{ resourceType: "customer_order", resourceId: "order-123" }],
    };
    const answer = buildAiConversationAnswer(timelineTask, {
      ...timelineBase,
      status: "completed",
      output: { events: [
        { id: "e1", eventType: "created", createdAt: "2026-11-13T09:00:00.000Z" },
        { id: "e2", eventType: "accepted", createdAt: "2026-11-13T10:00:00.000Z" },
      ] },
    }, "ar");
    expect(answer).toMatchObject({
      status: "completed",
      summary: "تم قبول الطلب",
    });
  });

  test("summarizes the latest timeline event in English regardless of input ordering", () => {
    const timelineTask = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "orders.customer.timeline.read-own",
      resourceId: "order-123",
      now,
      idempotencyKey: "conversation-answer-timeline-en",
    })!.task;
    const answer = buildAiConversationAnswer(timelineTask, {
      ...base,
      taskId: timelineTask.taskId,
      tenantId: timelineTask.tenantId,
      evidence: [{ resourceType: "customer_order", resourceId: "order-123" }],
      status: "completed",
      output: { events: [
        { id: "e2", eventType: "fulfilled", createdAt: "2026-11-13T11:00:00.000Z" },
        { id: "e1", eventType: "created", createdAt: "2026-11-13T09:00:00.000Z" },
      ] },
    }, "en");
    expect(answer).toMatchObject({
      status: "completed",
      summary: "Order fulfilled",
    });
  });

  test("explains an empty order timeline without implying a status change", () => {
    const timelineTask = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "orders.customer.timeline.read-own",
      resourceId: "order-123",
      now,
      idempotencyKey: "conversation-answer-timeline-empty",
    })!.task;
    const answer = buildAiConversationAnswer(timelineTask, {
      ...base,
      taskId: timelineTask.taskId,
      tenantId: timelineTask.tenantId,
      evidence: [{ resourceType: "customer_order", resourceId: "order-123" }],
      status: "completed",
      output: { events: [] },
    }, "ar");
    expect(answer).toMatchObject({
      status: "completed",
      summary: "لا توجد أحداث مسجلة لهذا الطلب حتى الآن.",
    });
  });

  test("summarizes merchant inventory counts without inventing low-stock thresholds", () => {
    const inventoryTask = createSessionBoundAiTask({
      actor: { id: "merchant-1", role: "merchant" },
      capabilityId: "inventory.merchant.read-own",
      now,
      idempotencyKey: "conversation-answer-inventory",
    })!.task;
    const inventory = [
      { id: "p-1", title: "A", category: "Books", priceMinor: 100, currency: "EGP", currencyMinorDigits: 2, stock: 4, status: "active" },
      { id: "p-2", title: "B", category: "Books", priceMinor: 200, currency: "EGP", currencyMinorDigits: 2, stock: 0, status: "active" },
    ];
    const answer = buildAiConversationAnswer(inventoryTask, {
      ...base,
      taskId: inventoryTask.taskId,
      tenantId: inventoryTask.tenantId,
      evidence: [{ resourceType: "merchant_inventory", resourceId: "merchant-1" }],
      status: "completed",
      output: inventory,
    }, "ar");
    expect(answer).toMatchObject({
      status: "completed",
      summary: "المخزون يحتوي على 2 منتج؛ 1 منها كميته صفر.",
      data: inventory,
    });
  });

  test("summarizes customer and merchant order-history result counts", () => {
    const customerTask = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "orders.customer.read-own",
      now,
      idempotencyKey: "conversation-answer-customer-orders",
    })!.task;
    const customerOrders = [{
      id: "o-1", productId: "p-1", productTitle: "Book", merchantName: "Shop",
      quantity: 1, unitPriceMinor: 100, totalMinor: 100, currency: "EGP",
      currencyMinorDigits: 2, status: "pending", createdAt: now,
    }];
    const customerAnswer = buildAiConversationAnswer(customerTask, {
      ...base,
      taskId: customerTask.taskId,
      tenantId: customerTask.tenantId,
      evidence: [{ resourceType: "customer_order", resourceId: "customer-1" }],
      status: "completed",
      output: { orders: customerOrders },
    }, "en");
    expect(customerAnswer).toMatchObject({
      status: "completed",
      summary: "1 orders were found in your purchase history.",
    });

    const merchantTask = createSessionBoundAiTask({
      actor: { id: "merchant-1", role: "merchant" },
      capabilityId: "orders.merchant.read-own",
      now,
      idempotencyKey: "conversation-answer-merchant-orders",
    })!.task;
    const merchantOrders = [{
      id: "o-2", productTitle: "Notebook", quantity: 2, unitPriceMinor: 50,
      totalMinor: 100, currency: "EGP", currencyMinorDigits: 2,
      status: "accepted", createdAt: now,
    }];
    const merchantAnswer = buildAiConversationAnswer(merchantTask, {
      ...base,
      taskId: merchantTask.taskId,
      tenantId: merchantTask.tenantId,
      evidence: [{ resourceType: "merchant_order", resourceId: "merchant-1" }],
      status: "completed",
      output: merchantOrders,
    }, "ar");
    expect(merchantAnswer).toMatchObject({
      status: "completed",
      summary: "تم العثور على 1 طلب في سجل التاجر.",
    });
  });
  test("summarizes public catalog and merchant-directory result counts", () => {
    const catalogTask = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "catalog.public.read",
      now,
      idempotencyKey: "conversation-answer-catalog-count",
    })!.task;
    const catalogAnswer = buildAiConversationAnswer(catalogTask, {
      ...base,
      taskId: catalogTask.taskId,
      tenantId: catalogTask.tenantId,
      evidence: [{ resourceType: "public_catalog_product", resourceId: "catalog" }],
      status: "completed",
      output: { products: [] },
    }, "en");
    expect(catalogAnswer).toMatchObject({
      status: "completed",
      summary: "0 products were found in the public catalog.",
    });

    const directoryTask = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "merchants.public.directory.read",
      now,
      idempotencyKey: "conversation-answer-directory-count",
    })!.task;
    const directoryAnswer = buildAiConversationAnswer(directoryTask, {
      ...base,
      taskId: directoryTask.taskId,
      tenantId: directoryTask.tenantId,
      evidence: [{ resourceType: "public_merchant_summary", resourceId: "merchants" }],
      status: "completed",
      output: { merchants: [{ displayName: "Shop", activeProductCount: 2 }] },
    }, "ar");
    expect(directoryAnswer).toMatchObject({
      status: "completed",
      summary: "تم العثور على 1 تاجر في دليل التجار.",
    });
  });

  test("summarizes validated public platform counters in Arabic", () => {
    const statsTask = createSessionBoundAiTask({
      actor: { id: "customer-1", role: "customer" },
      capabilityId: "platform.public.stats.read",
      now,
      idempotencyKey: "conversation-answer-platform-stats",
    })!.task;
    const answer = buildAiConversationAnswer(statsTask, {
      ...base,
      taskId: statsTask.taskId,
      tenantId: statsTask.tenantId,
      evidence: [{ resourceType: "public_platform_stats", resourceId: "platform" }],
      status: "completed",
      output: { stats: { registrations: 12, products: 8, orders: 5, completed: 3 } },
    }, "ar");
    expect(answer).toMatchObject({
      status: "completed",
      summary: "إحصاءات المنصة: 12 تسجيل، 8 منتج، 5 طلب، منها 3 طلب مكتمل.",
    });
  });


});
