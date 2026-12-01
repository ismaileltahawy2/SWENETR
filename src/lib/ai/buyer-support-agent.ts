import type { D1Database } from "@cloudflare/workers-types";
import { listCustomerOrders, listCustomerOrderTimeline } from "../commerce/customer-order-queries";
import { projectAiCustomerOrder, projectAiOrderTimelineEvent } from "./commerce-read-projections";
import type { AgentHandler } from "./agent-orchestrator";

type BuyerReadDatabase = Pick<D1Database, "prepare">;

/** Read-only buyer adapter; order history and timeline SQL both enforce customer ownership. */
export function createBuyerSupportHandler(
  db: BuyerReadDatabase,
  now: () => string = () => new Date().toISOString(),
): AgentHandler {
  return async ({ task }) => {
    const customerId = task.principal.id;
    const resource = task.resourceScope[0];
    if (!resource || resource.type !== "customer_order") {
      throw new Error("Buyer order scope mismatch.");
    }

    let output: unknown;
    if (task.intent === "orders.customer.read-own") {
      if (resource.id !== customerId) throw new Error("Buyer order collection mismatch.");
      const data = await listCustomerOrders(db, customerId);
      output = { orders: data.orders.map(projectAiCustomerOrder) };
    } else if (task.intent === "orders.customer.timeline.read-own") {
      const data = await listCustomerOrderTimeline(db, customerId, resource.id);
      output = { events: data.events.map(projectAiOrderTimelineEvent) };
    } else {
      throw new Error("Unsupported buyer agent capability.");
    }

    return {
      schemaVersion: 1,
      taskId: task.taskId,
      tenantId: task.tenantId,
      status: "completed",
      summary: "اكتملت قراءة بيانات طلبات المشتري المصرح بها.",
      evidence: [{ resourceType: resource.type, resourceId: resource.id }],
      warnings: [],
      producedAt: now(),
      sideEffectsPerformed: false,
      output,
    };
  };
}
