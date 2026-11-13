import type { D1Database } from "@cloudflare/workers-types";

/** Aggregate public counters; deliberately excludes user, order and product records. */
export type PublicPlatformStats = {
  registrations: number;
  products: number;
  orders: number;
  completed: number;
};

type PublicStatsDatabase = Pick<D1Database, "prepare">;

export async function getPublicPlatformStats(
  db: PublicStatsDatabase,
): Promise<PublicPlatformStats> {
  const row = await db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM users) AS registrations,
       (SELECT COUNT(*) FROM products
          WHERE status='active' AND deleted_at IS NULL) AS products,
       (SELECT COUNT(*) FROM orders) AS orders,
       (SELECT COUNT(*) FROM orders WHERE status='fulfilled') AS completed`,
  ).first<PublicPlatformStats>();

  return {
    registrations: row?.registrations ?? 0,
    products: row?.products ?? 0,
    orders: row?.orders ?? 0,
    completed: row?.completed ?? 0,
  };
}
