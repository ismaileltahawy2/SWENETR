import type { D1Database } from "@cloudflare/workers-types";

/**
 * Public catalog read contract.
 *
 * This module owns the public-offer projection only. It is read-only:
 * it cannot create orders, reserve inventory, or mutate product state.
 */
export type PublicCatalogOffer = {
  id: string;
  title: string;
  description: string;
  category: string;
  price_minor: number;
  currency: string;
  currency_minor_digits: number | null;
  stock: number;
  status: string;
  created_at: string;
};

type CatalogDatabase = Pick<D1Database, "prepare">;

export async function listPublicCatalogOffers(db: CatalogDatabase): Promise<{
  products: PublicCatalogOffer[];
}> {
  const result = await db.prepare(
    "SELECT id,title,description,category,price_minor,currency,currency_minor_digits,stock,status,created_at FROM products WHERE status='active' AND deleted_at IS NULL ORDER BY CASE WHEN owner_id IS NULL THEN 0 ELSE 1 END, created_at DESC LIMIT 60",
  ).all<PublicCatalogOffer>();

  return { products: result.results ?? [] };
}
