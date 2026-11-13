import type { D1Database } from "@cloudflare/workers-types";

export type CustomerOrderSummary = {
  id: string;
  product_id: string;
  product_title: string;
  merchant_name: string | null;
  quantity: number;
  unit_price_minor: number;
  total_minor: number;
  currency: string;
  currency_minor_digits: number | null;
  status: string;
  created_at: string;
};

type CustomerOrderDatabase = Pick<D1Database, "prepare">;

/**
 * Read-only customer order history.
 * The caller must authenticate and authorize a customer before invoking.
 * Ownership is enforced again in SQL through orders.customer_user_id.
 */
export async function listCustomerOrders(
  db: CustomerOrderDatabase,
  customerUserId: string,
): Promise<{ orders: CustomerOrderSummary[] }> {
  if (!customerUserId.trim()) throw new Error("customerUserId is required");

  const result = await db.prepare(`
    SELECT
      o.id,
      o.product_id,
      p.title AS product_title,
      merchant.full_name AS merchant_name,
      o.quantity,
      o.unit_price_minor,
      o.total_minor,
      o.currency,
      o.currency_minor_digits,
      o.status,
      o.created_at
    FROM orders o
    JOIN products p ON p.id = o.product_id
    LEFT JOIN users merchant ON merchant.id = o.merchant_id
    WHERE o.customer_user_id = ?
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 100
  `).bind(customerUserId).all<CustomerOrderSummary>();

  return { orders: result.results ?? [] };
}


export type CustomerOrderTimelineEvent = {
  id: string;
  event_type: "created" | "accepted" | "fulfilled" | "cancelled";
  created_at: string;
};

const CUSTOMER_VISIBLE_ORDER_EVENTS = ["created", "accepted", "fulfilled", "cancelled"] as const;

/**
 * Returns only customer-visible lifecycle facts. Internal guard, commission,
 * referral and operational event types and free-text notes are never exposed.
 * The order ownership predicate is repeated in the event query.
 */
export async function listCustomerOrderTimeline(
  db: CustomerOrderDatabase,
  customerUserId: string,
  orderId: string,
): Promise<{ events: CustomerOrderTimelineEvent[] }> {
  if (!customerUserId.trim()) throw new Error("customerUserId is required");
  if (!orderId.trim()) throw new Error("orderId is required");

  const result = await db.prepare(`
    SELECT e.id, e.event_type, e.created_at
    FROM order_events e
    JOIN orders o ON o.id = e.order_id
    WHERE o.customer_user_id = ?
      AND o.id = ?
      AND e.event_type IN ('created', 'accepted', 'fulfilled', 'cancelled')
    ORDER BY e.created_at ASC, e.id ASC
    LIMIT 20
  `).bind(customerUserId, orderId).all<CustomerOrderTimelineEvent>();

  return { events: result.results ?? [] };
}
