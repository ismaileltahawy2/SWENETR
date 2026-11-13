import type { D1Database } from "@cloudflare/workers-types";

/**
 * Public merchant directory read model.
 *
 * This projection exposes only the merchant display name and active listing
 * count. It is read-only and does not expose account identifiers or contact data.
 */
export type PublicMerchantSummary = {
  full_name: string;
  product_count: number;
};

type PublicMerchantDatabase = Pick<D1Database, "prepare">;

export async function listPublicMerchantSummaries(
  db: PublicMerchantDatabase,
): Promise<{ merchants: PublicMerchantSummary[] }> {
  const rows = await db.prepare(
    `SELECT users.full_name, COUNT(products.id) AS product_count
     FROM users
     LEFT JOIN products
       ON products.owner_id=users.id
      AND products.status='active'
      AND products.deleted_at IS NULL
     WHERE users.role='merchant'
     GROUP BY users.id, users.full_name
     HAVING COUNT(products.id)>0
     ORDER BY product_count DESC, users.full_name ASC
     LIMIT 100`,
  ).all<PublicMerchantSummary>();

  return { merchants: rows.results ?? [] };
}
