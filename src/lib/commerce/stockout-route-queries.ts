import type { D1Database } from "@cloudflare/workers-types";

/**
 * Public stockout route read model.
 *
 * This module owns route-option projection only. It does not create routes,
 * reserve inventory, place orders, or mutate route/financial state.
 */
export type PublicStockoutRouteOption = {
  route_id: string;
  receiving_product_id: string;
  original_product_title: string;
  original_merchant_name: string;
  attempt_no: number;
};

type StockoutRouteQueryDatabase = Pick<D1Database, "prepare">;

export async function listPublicStockoutRouteOptions(
  db: StockoutRouteQueryDatabase,
): Promise<{ routes: PublicStockoutRouteOption[] }> {
  const rows = await db.prepare(
    `    SELECT r.id AS route_id,
            r.receiving_product_id,
            origin.title AS original_product_title,
            original_owner.full_name AS original_merchant_name,
            r.attempt_no
     FROM stockout_referral_routes r
     JOIN stockout_route_legacy_hop_links l
       ON l.route_id=r.id
     JOIN stockout_route_hops h
       ON h.id=l.hop_id
      AND h.chain_id=l.chain_id
      AND h.source_product_id=r.original_product_id
      AND h.source_merchant_id=r.original_merchant_id
      AND h.receiving_product_id=r.receiving_product_id
      AND h.receiving_merchant_id=r.receiving_merchant_id
      AND h.canonical_product_id=r.canonical_product_id
      AND h.manufacturing_year=r.manufacturing_year
      AND h.source_restock_epoch IS r.source_restock_epoch
      AND h.receiving_restock_epoch IS r.receiving_restock_epoch
      AND h.sequence_no BETWEEN 1 AND 3
      AND (SELECT COUNT(*) FROM stockout_route_hops prefix
           WHERE prefix.chain_id=h.chain_id
             AND prefix.sequence_no<=h.sequence_no)=h.sequence_no
      AND (SELECT MIN(sequence_no) FROM stockout_route_hops prefix
           WHERE prefix.chain_id=h.chain_id
             AND prefix.sequence_no<=h.sequence_no)=1
      AND NOT EXISTS (
        SELECT 1
        FROM stockout_route_hops prefix
        LEFT JOIN stockout_route_hops parent
          ON parent.id=prefix.parent_hop_id
         AND parent.chain_id=prefix.chain_id
        WHERE prefix.chain_id=h.chain_id
          AND prefix.sequence_no<=h.sequence_no
          AND (
            (prefix.sequence_no=1 AND prefix.parent_hop_id IS NOT NULL)
            OR (prefix.sequence_no>1 AND
                (parent.id IS NULL
                 OR parent.sequence_no<>prefix.sequence_no-1
                 OR parent.receiving_product_id<>prefix.source_product_id
                 OR parent.receiving_merchant_id<>prefix.source_merchant_id))
          )
      )
     JOIN stockout_route_chains ch
       ON ch.id=l.chain_id
      AND ch.canonical_product_id=r.canonical_product_id
      AND ch.manufacturing_year=r.manufacturing_year
      AND ch.root_product_id=(
        SELECT root.source_product_id FROM stockout_route_hops root
        WHERE root.chain_id=ch.id AND root.sequence_no=1 LIMIT 1
      )
      AND ch.root_merchant_id=(
        SELECT root.source_merchant_id FROM stockout_route_hops root
        WHERE root.chain_id=ch.id AND root.sequence_no=1 LIMIT 1
      )
     JOIN products receiving
       ON receiving.id=r.receiving_product_id
      AND receiving.owner_id=r.receiving_merchant_id
      AND receiving.canonical_product_id=r.canonical_product_id
      AND receiving.status='active'
      AND receiving.deleted_at IS NULL
      AND receiving.stock>0
     JOIN products origin
       ON origin.id=r.original_product_id
      AND origin.owner_id=r.original_merchant_id
      AND origin.canonical_product_id=r.canonical_product_id
     JOIN users original_owner
       ON original_owner.id=r.original_merchant_id
      AND original_owner.role='merchant'
     JOIN canonical_product_identities c
       ON c.id=r.canonical_product_id
      AND c.verification_status='verified'
     WHERE r.route_status IN ('restock_notified','listing_hidden')
       AND (
         r.route_status='listing_hidden'
         OR (origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0)
         OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=r.original_product_id
             AND terminal.route_status='listing_hidden'
         )
       )
     ORDER BY r.receiving_product_id, r.created_at DESC, r.attempt_no ASC
     LIMIT 300`
`
  ).all<PublicStockoutRouteOption>();

  return { routes: rows.results ?? [] };
}

export type ValidStockoutRouteIntent = {
  id: string;
  original_product_id: string;
  original_merchant_id: string;
  receiving_product_id: string;
  receiving_merchant_id: string;
  canonical_product_id: string;
  manufacturing_year: string;
  route_status: string;
  chain_id: string;
  hop_id: string;
  sequence_no: number;
  root_product_id: string;
  root_merchant_id: string;
};

/**
 * Revalidate a submitted route ID against the authoritative chain before
 * order placement. A public route option is not an authorization token:
 * direct callers must pass the same route, hop, root, and handoff checks.
 */
export async function findValidStockoutRouteIntent(
  db: StockoutRouteQueryDatabase,
  routeId: string,
): Promise<ValidStockoutRouteIntent | null> {
  const row = await db.prepare(
    `SELECT r.id,r.original_product_id,r.original_merchant_id,
            r.receiving_product_id,r.receiving_merchant_id,
            r.canonical_product_id,r.manufacturing_year,r.route_status,
            h.chain_id,h.id AS hop_id,h.sequence_no,
            ch.root_product_id,ch.root_merchant_id
     FROM stockout_referral_routes r
     JOIN stockout_route_legacy_hop_links l
       ON l.route_id=r.id
     JOIN stockout_route_hops h
       ON h.id=l.hop_id
      AND h.chain_id=l.chain_id
      AND h.source_product_id=r.original_product_id
      AND h.source_merchant_id=r.original_merchant_id
      AND h.receiving_product_id=r.receiving_product_id
      AND h.receiving_merchant_id=r.receiving_merchant_id
      AND h.canonical_product_id=r.canonical_product_id
      AND h.manufacturing_year=r.manufacturing_year
      AND h.source_restock_epoch IS r.source_restock_epoch
      AND h.receiving_restock_epoch IS r.receiving_restock_epoch
      AND h.sequence_no BETWEEN 1 AND 3
      AND (SELECT COUNT(*) FROM stockout_route_hops prefix
           WHERE prefix.chain_id=h.chain_id
             AND prefix.sequence_no<=h.sequence_no)=h.sequence_no
      AND (SELECT MIN(sequence_no) FROM stockout_route_hops prefix
           WHERE prefix.chain_id=h.chain_id
             AND prefix.sequence_no<=h.sequence_no)=1
      AND NOT EXISTS (
        SELECT 1
        FROM stockout_route_hops prefix
        LEFT JOIN stockout_route_hops parent
          ON parent.id=prefix.parent_hop_id
         AND parent.chain_id=prefix.chain_id
        WHERE prefix.chain_id=h.chain_id
          AND prefix.sequence_no<=h.sequence_no
          AND (
            (prefix.sequence_no=1 AND prefix.parent_hop_id IS NOT NULL)
            OR (prefix.sequence_no>1 AND
                (parent.id IS NULL
                 OR parent.sequence_no<>prefix.sequence_no-1
                 OR parent.receiving_product_id<>prefix.source_product_id
                 OR parent.receiving_merchant_id<>prefix.source_merchant_id))
          )
      )
     JOIN stockout_route_chains ch
       ON ch.id=l.chain_id
      AND ch.canonical_product_id=r.canonical_product_id
      AND ch.manufacturing_year=r.manufacturing_year
      AND ch.root_product_id=(
        SELECT root.source_product_id FROM stockout_route_hops root
        WHERE root.chain_id=ch.id AND root.sequence_no=1 LIMIT 1
      )
      AND ch.root_merchant_id=(
        SELECT root.source_merchant_id FROM stockout_route_hops root
        WHERE root.chain_id=ch.id AND root.sequence_no=1 LIMIT 1
      )
     JOIN products receiving
       ON receiving.id=r.receiving_product_id
      AND receiving.owner_id=r.receiving_merchant_id
      AND receiving.canonical_product_id=r.canonical_product_id
      AND receiving.status='active'
      AND receiving.deleted_at IS NULL
      AND receiving.stock>0
     JOIN products origin
       ON origin.id=r.original_product_id
      AND origin.owner_id=r.original_merchant_id
      AND origin.canonical_product_id=r.canonical_product_id
     JOIN users original_owner
       ON original_owner.id=r.original_merchant_id
      AND original_owner.role='merchant'
     JOIN canonical_product_identities c
       ON c.id=r.canonical_product_id
      AND c.verification_status='verified'
     WHERE r.id=?
       AND r.route_status IN ('restock_notified','listing_hidden')
       AND (
         r.route_status='listing_hidden'
         OR (origin.status='active' AND origin.deleted_at IS NULL AND origin.stock=0)
         OR EXISTS (
           SELECT 1 FROM stockout_referral_routes terminal
           WHERE terminal.original_product_id=r.original_product_id
             AND terminal.route_status='listing_hidden'
         )
       )
     LIMIT 1`
  ).bind(routeId).first<ValidStockoutRouteIntent>();

  return row ?? null;
}
