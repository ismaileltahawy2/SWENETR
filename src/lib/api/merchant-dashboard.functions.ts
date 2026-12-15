import { createServerFn } from "@tanstack/react-start";
import { currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { projectMerchantOrderPayerFields } from "../commerce/merchant-order-payer-projection";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

type Product = { id: string; owner_id: string | null; title: string; description: string; category: string; price_minor: number; currency: string; currency_minor_unit_precision?: number | null; currency_definition_version_id?: string | null; currency_definition_is_current?: number; stock: number; status: string; created_at: string; canonical_product_id?: string | null; deleted_at?: string | null; fulfilled_sales?: number; identity_verification_status?: string | null; manufacturing_year?: string | null };
type Order = { id: string; product_id: string; product_title?: string; merchant_id: string | null; customer_name: string; customer_phone: string; delivery_address: string; quantity: number; cancelled_quantity: number; remaining_quantity: number; remaining_total_minor: number; remaining_total_commission_minor: number | null; remaining_seller_commission_minor: number | null; remaining_seller_net_minor: number | null; unit_price_minor: number; total_minor: string; currency: string; currency_minor_unit_precision?: number | null; currency_definition_version_id?: string | null; status: string; referral_code: string | null; commission_status: string; commission_snapshot_required?: number; commission_policy_version?: string | null; buyer_commission_minor?: number | null; seller_commission_minor?: number | null; buyer_payable_total_minor?: number | null; seller_net_minor?: number | null; commission_payer_tahawy_rule_version: string | null; remaining_total_commission_tahawy: string | null; remaining_buyer_commission_tahawy: string | null; remaining_seller_commission_tahawy: string | null; remaining_seller_net_tahawy?: string | null; referral_distribution_policy_version?: string; created_at: string };
type MerchantDashboardOrderRow = Omit<Order, "total_minor"> & { total_minor: number; total_minor_text: string; customer_email?: string | null };

export const getMerchantDashboard = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  let user: Awaited<ReturnType<typeof currentUser>> = null;
  const emptyStats = { products: 0, orders: 0, pending: 0, fulfilledOrders: 0 };
  try {
  user = await currentUser();
  if (!user || user.role !== "merchant") return { user, products: [] as Product[], orders: [] as Order[], stats: emptyStats, readError: false as const };
  const db = requireDb();
  const ip = requestIp();
  if (!ip) {
    console.error("[merchant-dashboard] request IP unavailable");
    return { user, products: [] as Product[], orders: [] as Order[], stats: emptyStats, readError: true as const };
  }
  const rateKey = await digestKey("merchant-dashboard-read:" + user.id + ":" + ip);
  const requestCount = await incrementRateLimit(db, rateKey);
  if (requestCount > 60) {
    console.error("[merchant-dashboard] read rate limit exceeded", JSON.stringify({ requestCount }));
    return { user, products: [] as Product[], orders: [] as Order[], stats: emptyStats, readError: true as const };
  }
  const [products, orders, stats] = await Promise.all([
    db.prepare(`SELECT p.id,p.owner_id,p.title,p.description,p.category,p.price_minor,p.currency,p.currency_minor_unit_precision,p.currency_definition_version_id,CASE WHEN c.registry_status='active' AND c.definition_version_id=p.currency_definition_version_id THEN 1 ELSE 0 END AS currency_definition_is_current,p.stock,p.status,p.created_at,p.canonical_product_id,
        (SELECT COUNT(*) FROM orders o WHERE o.product_id=p.id AND o.status='fulfilled') AS fulfilled_sales,
        (SELECT c.verification_status FROM canonical_product_identities c WHERE c.id=p.canonical_product_id) AS identity_verification_status,
        (SELECT CASE WHEN json_valid(c.canonical_key) THEN json_extract(c.canonical_key,'$[2]') END FROM canonical_product_identities c WHERE c.id=p.canonical_product_id) AS manufacturing_year
        FROM products p LEFT JOIN currency_definition_registry_current c ON c.currency_code=p.currency WHERE p.owner_id=? AND p.deleted_at IS NULL ORDER BY p.created_at DESC LIMIT 50`).bind(user.id).all<Product>(),
    db.prepare(`WITH adjustment_totals AS (
        SELECT order_id,SUM(accepted_quantity) AS accepted_quantity
        FROM order_quantity_adjustments GROUP BY order_id
      ),
      latest_payer_adjustments AS (
        SELECT order_id,payer_rule_version,
          remaining_payer_commission_total_tahawy,
          remaining_payer_buyer_commission_tahawy,
          remaining_payer_seller_commission_tahawy
        FROM (
          SELECT a.*,
            ROW_NUMBER() OVER (
              PARTITION BY a.order_id,a.payer_rule_version
              ORDER BY a.sequence_number DESC
            ) AS adjustment_rank
          FROM order_quantity_adjustments a
        )
        WHERE adjustment_rank=1
      ),
      order_balances AS (
        SELECT o.*,
          CASE WHEN o.status='cancelled' THEN o.quantity
            ELSE COALESCE(a.accepted_quantity,0) END AS cancelled_quantity,
          CASE WHEN o.status='cancelled' THEN 0
            ELSE o.quantity-COALESCE(a.accepted_quantity,0) END AS remaining_quantity
        FROM orders o
        LEFT JOIN adjustment_totals a ON a.order_id=o.id
        WHERE o.merchant_id=?
      )
      SELECT orders.*,CAST(orders.total_minor AS TEXT) AS total_minor_text,
        products.title AS product_title,
        orders.cancelled_quantity,orders.remaining_quantity,
        orders.unit_price_minor*orders.remaining_quantity AS remaining_total_minor,
        CASE WHEN orders.commission_snapshot_required=1
          AND orders.commission_payer_tahawy_rule_version IS NULL
          THEN CAST(((orders.unit_price_minor*orders.remaining_quantity*250+5000)/10000) AS INTEGER)
        END AS remaining_total_commission_minor,
        CASE WHEN orders.commission_snapshot_required=1
          AND orders.commission_payer_tahawy_rule_version IS NULL
          THEN CASE WHEN orders.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
            THEN 0
            ELSE CAST(CAST(((orders.unit_price_minor*orders.remaining_quantity*250+5000)/10000) AS INTEGER)/2 AS INTEGER)
          END
        END AS remaining_seller_commission_minor,
        CASE WHEN orders.commission_snapshot_required=1
          AND orders.commission_payer_tahawy_rule_version IS NULL
          THEN orders.unit_price_minor*orders.remaining_quantity
            - CASE WHEN orders.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
              THEN 0
              ELSE CAST(CAST(((orders.unit_price_minor*orders.remaining_quantity*250+5000)/10000) AS INTEGER)/2 AS INTEGER)
            END
        END AS remaining_seller_net_minor,
        CASE WHEN orders.commission_payer_tahawy_rule_version IS NOT NULL THEN
          CASE WHEN orders.status='cancelled' THEN '0'
            WHEN payer_adjustments.order_id IS NOT NULL THEN payer_adjustments.remaining_payer_commission_total_tahawy
            ELSE orders.commission_total_tahawy END
        END AS remaining_total_commission_tahawy,
        CASE WHEN orders.commission_payer_tahawy_rule_version IS NOT NULL THEN
          CASE WHEN orders.status='cancelled' THEN '0'
            WHEN payer_adjustments.order_id IS NOT NULL THEN payer_adjustments.remaining_payer_buyer_commission_tahawy
            ELSE orders.buyer_commission_tahawy END
        END AS remaining_buyer_commission_tahawy,
        CASE WHEN orders.commission_payer_tahawy_rule_version IS NOT NULL THEN
          CASE WHEN orders.status='cancelled' THEN '0'
            WHEN payer_adjustments.order_id IS NOT NULL THEN payer_adjustments.remaining_payer_seller_commission_tahawy
            ELSE orders.seller_commission_tahawy END
        END AS remaining_seller_commission_tahawy
      FROM order_balances orders
      JOIN products ON products.id=orders.product_id AND products.owner_id=orders.merchant_id
      LEFT JOIN latest_payer_adjustments payer_adjustments
        ON payer_adjustments.order_id=orders.id
        AND payer_adjustments.payer_rule_version=orders.commission_payer_tahawy_rule_version
      ORDER BY orders.created_at DESC LIMIT 50`).bind(user.id).all<MerchantDashboardOrderRow>(),
    db.prepare("SELECT COUNT(DISTINCT CASE WHEN products.status='active' AND products.deleted_at IS NULL THEN products.id END) AS products, COUNT(orders.id) AS orders, SUM(CASE WHEN orders.status='pending' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN orders.status='fulfilled' THEN 1 ELSE 0 END) AS fulfilledOrders FROM products LEFT JOIN orders ON orders.product_id=products.id AND orders.merchant_id=products.owner_id WHERE products.owner_id=?").bind(user.id).first<{products:number;orders:number;pending:number;fulfilledOrders:number|null}>()
  ]);
  if (products.success !== true || !Array.isArray(products.results)
    || orders.success !== true || !Array.isArray(orders.results) || stats === null) {
    console.error("[merchant-dashboard] D1 read failure", JSON.stringify({
      products: products.success === true ? null : products.error ?? "unsuccessful result",
      orders: orders.success === true ? null : orders.error ?? "unsuccessful result",
      stats: stats === null ? "no row returned" : null,
    }));
    return {user,products:[] as Product[],orders:[] as Order[],stats:emptyStats,readError:true as const};
  }
  const projectedOrders = orders.results.map(({ total_minor_text, ...order }) => {
    const row = { ...order, total_minor: total_minor_text };
    delete row.customer_email;
    return projectMerchantOrderPayerFields(row);
  });
  return { user, products: products.results, orders: projectedOrders, stats: { products: stats.products ?? 0, orders: stats.orders ?? 0, pending: stats.pending ?? 0, fulfilledOrders: stats.fulfilledOrders ?? 0 }, readError:false as const };
  } catch (error) {
    console.error("[merchant-dashboard] unexpected read failure", error instanceof Error ? error.message : String(error));
    return {user,products:[] as Product[],orders:[] as Order[],stats:emptyStats,readError:true as const};
  }
});
