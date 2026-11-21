import type { D1Database } from "@cloudflare/workers-types";

export type MerchantDashboardProduct = {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  category: string;
  price_minor: number;
  currency: string;
  currency_minor_digits: number | null;
  stock: number;
  status: string;
  created_at: string;
  canonical_product_id: string | null;
  fulfilled_sales: number;
  identity_verification_status: string | null;
  manufacturing_year: string | null;
  latest_restock_epoch: number | null;
  latest_restock_event_kind: string | null;
  latest_restock_at: string | null;
};

export type MerchantOrderTimelineEvent = {
  id: string;
  event_type: "created" | "accepted" | "fulfilled" | "cancelled";
  created_at: string;
};

type MerchantDashboardOrder = {
  id: string;
  product_title: string;
  merchant_id: string;
  customer_name: string;
  quantity: number;
  total_minor: number;
  currency: string;
  currency_minor_digits: number | null;
  status: string;
  created_at: string;
};

export type MerchantDashboardReadModel = {
  products: MerchantDashboardProduct[];
  orders: MerchantDashboardOrder[];
  stats: {
    products: number;
    orders: number;
    pending: number;
    salesByCurrency: Array<{ currency: string; currency_minor_digits: number | null; salesMinor: number }>;
  };
};

type DashboardDatabase = Pick<D1Database, "prepare">;

/** Merchant-owned lifecycle events only; customer contact and internal notes are excluded. */
export async function listMerchantOrderTimeline(
  db: DashboardDatabase,
  merchantId: string,
  orderId: string,
): Promise<{ events: MerchantOrderTimelineEvent[] }> {
  if (!merchantId.trim()) throw new Error("merchantId is required");
  if (!orderId.trim()) throw new Error("orderId is required");

  const result = await db.prepare(`
    SELECT e.id, e.event_type, e.created_at
    FROM order_events e
    JOIN orders o ON o.id = e.order_id
    WHERE o.merchant_id = ?
      AND o.id = ?
      AND e.event_type IN ('created', 'accepted', 'fulfilled', 'cancelled')
    ORDER BY e.created_at ASC, e.id ASC
    LIMIT 20
  `).bind(merchantId, orderId).all<MerchantOrderTimelineEvent>();

  return { events: result.results ?? [] };
}

/**
 * Merchant-scoped, read-only dashboard projection.
 * The caller must authenticate and authorize the merchant before invoking it.
 * Every query is constrained by the same merchant ID supplied by that caller.
 */
export async function getMerchantDashboardReadModel(
  db: DashboardDatabase,
  merchantId: string,
): Promise<MerchantDashboardReadModel> {
  if (!merchantId.trim()) throw new Error("merchantId is required");

  const [products, orders, stats, salesByCurrency] = await Promise.all([
    db.prepare(`SELECT p.id,p.owner_id,p.title,p.description,p.category,p.price_minor,p.currency,p.currency_minor_digits,p.stock,p.status,p.created_at,p.canonical_product_id,
        CASE WHEN p.canonical_product_id IS NOT NULL THEN (SELECT COUNT(*) FROM orders o WHERE o.merchant_id=p.owner_id AND o.canonical_product_id=p.canonical_product_id AND o.status='fulfilled') ELSE 0 END AS fulfilled_sales,
        (SELECT c.verification_status FROM canonical_product_identities c WHERE c.id=p.canonical_product_id) AS identity_verification_status,
        (SELECT json_extract(c.canonical_key,'$[2]') FROM canonical_product_identities c WHERE c.id=p.canonical_product_id) AS manufacturing_year,
        (SELECT r.restock_epoch FROM product_inventory_restock_events r
         WHERE r.merchant_id=p.owner_id
           AND ((p.canonical_product_id IS NOT NULL AND r.canonical_product_id=p.canonical_product_id)
             OR (p.canonical_product_id IS NULL AND r.product_id=p.id))
         ORDER BY r.rowid DESC LIMIT 1) AS latest_restock_epoch,
        (SELECT r.event_kind FROM product_inventory_restock_events r
         WHERE r.merchant_id=p.owner_id
           AND ((p.canonical_product_id IS NOT NULL AND r.canonical_product_id=p.canonical_product_id)
             OR (p.canonical_product_id IS NULL AND r.product_id=p.id))
         ORDER BY r.rowid DESC LIMIT 1) AS latest_restock_event_kind,
        (SELECT r.created_at FROM product_inventory_restock_events r
         WHERE r.merchant_id=p.owner_id
           AND ((p.canonical_product_id IS NOT NULL AND r.canonical_product_id=p.canonical_product_id)
             OR (p.canonical_product_id IS NULL AND r.product_id=p.id))
         ORDER BY r.rowid DESC LIMIT 1) AS latest_restock_at
        FROM products p WHERE p.owner_id=? AND p.deleted_at IS NULL ORDER BY p.created_at DESC LIMIT 50`).bind(merchantId).all<MerchantDashboardProduct>(),
    db.prepare(`SELECT
      orders.id,
      orders.merchant_id,
      orders.customer_name,
      orders.quantity,
      orders.total_minor,
      orders.currency,
      orders.currency_minor_digits,
      orders.status,
      orders.created_at,
      products.title AS product_title
      FROM orders
      JOIN products ON products.id=orders.product_id AND products.owner_id=orders.merchant_id
      WHERE orders.merchant_id=?
      ORDER BY orders.created_at DESC
      LIMIT 50`).bind(merchantId).all<MerchantDashboardOrder>(),
    db.prepare("SELECT COUNT(DISTINCT CASE WHEN products.status='active' AND products.deleted_at IS NULL THEN products.id END) AS products, COUNT(orders.id) AS orders, SUM(CASE WHEN orders.status='pending' THEN 1 ELSE 0 END) AS pending FROM products LEFT JOIN orders ON orders.product_id=products.id AND orders.merchant_id=products.owner_id WHERE products.owner_id=?").bind(merchantId).first<{products:number;orders:number;pending:number}>(),
    db.prepare("SELECT currency,currency_minor_digits,SUM(total_minor) AS salesMinor FROM orders WHERE merchant_id=? AND status='fulfilled' GROUP BY currency,currency_minor_digits ORDER BY currency,currency_minor_digits").bind(merchantId).all<{currency:string;currency_minor_digits:number|null;salesMinor:number}>()
  ]);

  return {
    products: products.results ?? [],
    orders: orders.results ?? [],
    stats: {
      products: stats?.products ?? 0,
      orders: stats?.orders ?? 0,
      pending: stats?.pending ?? 0,
      salesByCurrency: salesByCurrency.results ?? [],
    },
  };
}
