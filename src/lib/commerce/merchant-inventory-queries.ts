import type { D1Database } from "@cloudflare/workers-types";

export type MerchantInventoryItem = {
  id: string;
  title: string;
  category: string;
  price_minor: number;
  currency: string;
  currency_minor_digits: number | null;
  stock: number;
  status: string;
};

type InventoryDatabase = Pick<D1Database, "prepare">;

/**
 * Minimal merchant-owned inventory read model for AI and other bounded
 * consumers. It intentionally avoids loading orders, customer data,
 * verification internals, or dashboard aggregates.
 */
export async function listMerchantInventory(
  db: InventoryDatabase,
  merchantId: string,
): Promise<{ products: MerchantInventoryItem[] }> {
  if (!merchantId.trim()) throw new Error("merchantId is required");

  const result = await db.prepare(`
    SELECT id,title,category,price_minor,currency,currency_minor_digits,stock,status
    FROM products
    WHERE owner_id=? AND deleted_at IS NULL
    ORDER BY created_at DESC, id ASC
    LIMIT 50
  `).bind(merchantId).all<MerchantInventoryItem>();

  return { products: result.results ?? [] };
}
