import type { D1Database } from "@cloudflare/workers-types";

export type MerchantOrderSummary = {
  id: string;
  product_title: string;
  quantity: number;
  unit_price_minor: number;
  total_minor: number;
  currency: string;
  currency_minor_digits: number | null;
  status: string;
  created_at: string;
};

type MerchantOrderDatabase = Pick<D1Database, "prepare">;

/**
 * Minimal merchant-owned order read model. Customer contact and delivery
 * details are intentionally not selected; ownership is enforced in SQL.
 */
export async function listMerchantOrders(
  db: MerchantOrderDatabase,
  merchantId: string,
): Promise<{ orders: MerchantOrderSummary[] }> {
  if (!merchantId.trim()) throw new Error("merchantId is required");

  const result = await db.prepare(`
    SELECT
      o.id,
      p.title AS product_title,
      o.quantity,
      o.unit_price_minor,
      o.total_minor,
      o.currency,
      o.currency_minor_digits,
      o.status,
      o.created_at
    FROM orders o
    JOIN products p ON p.id=o.product_id AND p.owner_id=o.merchant_id
    WHERE o.merchant_id=?
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 100
  `).bind(merchantId).all<MerchantOrderSummary>();

  return { orders: result.results ?? [] };
}
