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
