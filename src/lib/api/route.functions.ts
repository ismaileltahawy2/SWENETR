import { createServerFn } from "@tanstack/react-start";
import { requireDb } from "../server/identity-context.server";

export const listPublicStockoutRouteOptions = createServerFn({ method: "GET" }).handler(async () => {
  const db = requireDb();
  const rows = await db.prepare(
    `WITH RECURSIVE route_paths AS (
       SELECT r.id AS starting_route_id,
              r.id AS terminal_route_id,
              r.receiving_product_id,
              r.receiving_merchant_id,
              r.canonical_product_id,
              r.manufacturing_year,
              r.attempt_no,
              1 AS hop_count,
              json_array(r.id) AS route_ids_json,
              origin.title AS original_product_title,
              original_owner.full_name AS original_merchant_name
       FROM stockout_referral_routes r
       JOIN products receiving
         ON receiving.id=r.receiving_product_id
        AND receiving.owner_id=r.receiving_merchant_id
        AND receiving.canonical_product_id=r.canonical_product_id
        AND receiving.status='active'
        AND receiving.deleted_at IS NULL
       JOIN products origin ON origin.id=r.original_product_id
        AND origin.owner_id=r.original_merchant_id
        AND origin.canonical_product_id=r.canonical_product_id
        AND origin.status='active' AND origin.deleted_at IS NULL
       JOIN users original_owner
         ON original_owner.id=r.original_merchant_id
        AND original_owner.role='merchant'
       JOIN canonical_product_identities c
         ON c.id=r.canonical_product_id
        AND c.verification_status='verified'
        AND json_extract(c.canonical_key,'$[2]')=r.manufacturing_year
       WHERE r.route_status IN ('restock_notified','listing_hidden')
         AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
                     WHERE episode.merchant_id=r.original_merchant_id
                       AND episode.canonical_product_id=r.canonical_product_id
                       AND episode.status='open')=1
         AND (SELECT COUNT(*) FROM orders eligible
              WHERE eligible.merchant_id=r.original_merchant_id
                AND eligible.status='fulfilled'
                AND eligible.canonical_product_id=r.canonical_product_id)>=3
         AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
              WHERE inventory.owner_id=r.original_merchant_id
                AND inventory.canonical_product_id=r.canonical_product_id
                AND inventory.deleted_at IS NULL)=0
         AND (
           r.route_status='listing_hidden'
           OR (origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0)
           OR EXISTS (
             SELECT 1 FROM stockout_referral_routes terminal
             WHERE terminal.original_product_id=r.original_product_id
               AND terminal.route_status='listing_hidden'
           )
         )
       UNION ALL
       SELECT p.starting_route_id,
              next.id,
              next.receiving_product_id,
              next.receiving_merchant_id,
              next.canonical_product_id,
              next.manufacturing_year,
              p.attempt_no,
              p.hop_count + 1,
              json_insert(p.route_ids_json,'$[#]',next.id),
              p.original_product_title,
              p.original_merchant_name
       FROM route_paths p
       JOIN stockout_referral_routes next
         ON next.original_product_id=p.receiving_product_id
        AND next.original_merchant_id=p.receiving_merchant_id
        AND next.canonical_product_id=p.canonical_product_id
        AND next.manufacturing_year=p.manufacturing_year
        AND next.route_status IN ('restock_notified','listing_hidden')
       JOIN products source
         ON source.id=next.original_product_id
        AND source.owner_id=next.original_merchant_id
        AND source.status='active'
        AND source.deleted_at IS NULL
        AND source.stock=0
        AND (SELECT COUNT(*) FROM merchant_product_stockout_episodes episode
                    WHERE episode.merchant_id=next.original_merchant_id
                      AND episode.canonical_product_id=next.canonical_product_id
                      AND episode.status='open')=1
        AND (SELECT COALESCE(SUM(inventory.stock),0) FROM products inventory
             WHERE inventory.owner_id=source.owner_id
               AND inventory.canonical_product_id=source.canonical_product_id
               AND inventory.deleted_at IS NULL)=0
       JOIN products next_receiving
         ON next_receiving.id=next.receiving_product_id
        AND next_receiving.owner_id=next.receiving_merchant_id
        AND next_receiving.status='active'
        AND next_receiving.deleted_at IS NULL
        AND next_receiving.stock>0
        AND next_receiving.canonical_product_id=next.canonical_product_id
       JOIN users next_owner
         ON next_owner.id=next.receiving_merchant_id
        AND next_owner.role='merchant'
       JOIN canonical_product_identities identity
         ON identity.id=next.canonical_product_id
        AND identity.verification_status='verified'
        AND json_extract(identity.canonical_key,'$[2]')=next.manufacturing_year
       WHERE p.hop_count < 4
         AND (SELECT COUNT(*) FROM orders eligible
              WHERE eligible.merchant_id=source.owner_id
                AND eligible.status='fulfilled'
                AND eligible.canonical_product_id=source.canonical_product_id) >= 3
         AND NOT EXISTS (
           SELECT 1
           FROM json_each(p.route_ids_json) visited_id
           JOIN stockout_referral_routes visited ON visited.id=visited_id.value
           WHERE visited.original_product_id=next.receiving_product_id
              OR visited.receiving_product_id=next.receiving_product_id
              OR visited.original_merchant_id=next.receiving_merchant_id
              OR visited.receiving_merchant_id=next.receiving_merchant_id
         )
     )
     SELECT p.starting_route_id AS route_id,
            p.terminal_route_id,
            p.receiving_product_id,
            p.original_product_title,
            p.original_merchant_name,
            p.attempt_no,
            p.hop_count
     FROM route_paths p
     JOIN products final_product
       ON final_product.id=p.receiving_product_id
      AND final_product.owner_id=p.receiving_merchant_id
      AND final_product.status='active'
      AND final_product.deleted_at IS NULL
      AND final_product.stock>0
     ORDER BY p.receiving_product_id,p.hop_count DESC,p.starting_route_id
     LIMIT 300`,
  ).all<{
    route_id:string;
    terminal_route_id:string;
    receiving_product_id:string;
    original_product_title:string;
    original_merchant_name:string;
    attempt_no:number;
    hop_count:number;
  }>();
  return { routes: rows.results ?? [] };
});
