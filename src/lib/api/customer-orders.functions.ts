import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { projectCustomerOrderPayerFields } from "../commerce/customer-order-payer-projection";
import { digestKey, incrementRateLimit, requestIp } from "../server/request-security.server";

async function allowCustomerOrderRead(actorId: string, scope: string, limit: number): Promise<boolean> {
  const ip = requestIp();
  if (!ip) return false;
  const db = requireDb();
  const rateKey = await digestKey(scope + ":" + actorId + ":" + ip);
  return (await incrementRateLimit(db, rateKey)) <= limit;
}

type CustomerOrderRow = {
  id: string;
  product_id: string;
  product_title: string;
  quantity: number;
  cancelled_quantity: number;
  remaining_quantity: number;
  remaining_total_minor: number;
  remaining_total_commission_minor: number | null;
  remaining_buyer_commission_minor: number | null;
  remaining_buyer_payable_total_minor: number | null;
  unit_price_minor: number;
  total_minor: string;
  currency: string;
  status: "pending" | "accepted" | "fulfilled" | "cancelled";
  created_at: string;
  commission_snapshot_required: number | null;
  buyer_commission_minor: number | null;
  buyer_payable_total_minor: number | null;
  commission_policy_version: string | null;
  commission_payer_tahawy_rule_version: string | null;
  currency_minor_unit_precision: number;
  remaining_total_commission_tahawy: string | null;
  remaining_buyer_commission_tahawy: string | null;
  remaining_seller_commission_tahawy: string | null;
  remaining_buyer_payable_total_tahawy: string | null;
  remaining_seller_net_tahawy: string | null;
};




/**
 * Customer-owned order history.
 *
 * The customer identity is always derived from the authenticated session.
 * No user ID, phone number, or order ID is accepted from the browser.
 * Contact and delivery details are deliberately omitted from this projection.
 */
export const getMyOrders = createServerFn({ method: "GET" }).handler(async () => {
  setPrivateNoStore();
  try {
  const actor = await currentUser();
  if (!actor || actor.role !== "customer") {
    return {
      ok: false as const,
      message: "يلزم تسجيل الدخول بحساب عميل لعرض سجل الطلبات.",
      orders: [] as CustomerOrderRow[],
    };
  }

  const db = requireDb();
  if (!await allowCustomerOrderRead(actor.id, "customer-order-history-read", 60)) {
    return { ok: false as const, message: "تعذر التحقق من اتصالك أو تم تجاوز عدد مراجعات الطلبات مؤقتًا.", orders: [] as CustomerOrderRow[] };
  }
  const result = await db.prepare(
    `SELECT
      o.id,
      o.product_id,
      COALESCE(p.title, 'منتج غير متاح') AS product_title,
      o.quantity,
      CASE WHEN o.status='cancelled' THEN o.quantity ELSE COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END AS cancelled_quantity,
      CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END AS remaining_quantity,
      o.unit_price_minor,
      o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END)) AS remaining_total_minor,
      CASE WHEN o.commission_snapshot_required=1 AND o.commission_payer_tahawy_rule_version IS NULL THEN CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER) END AS remaining_total_commission_minor,
      CASE WHEN o.commission_snapshot_required=1 AND o.commission_payer_tahawy_rule_version IS NULL THEN
        CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
          THEN CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)
          ELSE CAST((CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)+1)/2 AS INTEGER) END
      END AS remaining_buyer_commission_minor,
      CASE WHEN o.commission_snapshot_required=1 AND o.commission_payer_tahawy_rule_version IS NULL THEN
        o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))
        + CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
          THEN CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)
          ELSE CAST((CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)+1)/2 AS INTEGER) END
      END AS remaining_buyer_payable_total_minor,
      CAST(o.total_minor AS TEXT) AS total_minor,
      o.currency,
      o.status,
      o.created_at,
      o.commission_snapshot_required,
      CASE WHEN o.commission_payer_tahawy_rule_version IS NULL THEN o.buyer_commission_minor END AS buyer_commission_minor,

      CASE WHEN o.commission_payer_tahawy_rule_version IS NULL THEN o.buyer_payable_total_minor END AS buyer_payable_total_minor,

      o.commission_policy_version,

      o.commission_payer_tahawy_rule_version,

      o.currency_minor_unit_precision,

      CASE WHEN o.commission_payer_tahawy_rule_version IS NOT NULL THEN

        CASE WHEN o.status='cancelled' THEN '0'

          WHEN EXISTS(SELECT 1 FROM order_quantity_adjustments a WHERE a.order_id=o.id)

            THEN (SELECT a.remaining_payer_commission_total_tahawy FROM order_quantity_adjustments a WHERE a.order_id=o.id AND a.payer_rule_version=o.commission_payer_tahawy_rule_version ORDER BY a.sequence_number DESC LIMIT 1)

          ELSE o.commission_total_tahawy END END AS remaining_total_commission_tahawy,

      CASE WHEN o.commission_payer_tahawy_rule_version IS NOT NULL THEN

        CASE WHEN o.status='cancelled' THEN '0'

          WHEN EXISTS(SELECT 1 FROM order_quantity_adjustments a WHERE a.order_id=o.id)

            THEN (SELECT a.remaining_payer_buyer_commission_tahawy FROM order_quantity_adjustments a WHERE a.order_id=o.id AND a.payer_rule_version=o.commission_payer_tahawy_rule_version ORDER BY a.sequence_number DESC LIMIT 1)

          ELSE o.buyer_commission_tahawy END END AS remaining_buyer_commission_tahawy,

      CASE WHEN o.commission_payer_tahawy_rule_version IS NOT NULL THEN

        CASE WHEN o.status='cancelled' THEN '0'

          WHEN EXISTS(SELECT 1 FROM order_quantity_adjustments a WHERE a.order_id=o.id)

            THEN (SELECT a.remaining_payer_seller_commission_tahawy FROM order_quantity_adjustments a WHERE a.order_id=o.id AND a.payer_rule_version=o.commission_payer_tahawy_rule_version ORDER BY a.sequence_number DESC LIMIT 1)

          ELSE o.seller_commission_tahawy END END AS remaining_seller_commission_tahawy
    FROM orders o
    LEFT JOIN products p ON p.id = o.product_id
    WHERE o.customer_user_id = ?
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 50`,
  ).bind(actor.id).all<CustomerOrderRow>();

  if (result.success !== true || !Array.isArray(result.results)) {
    return {
      ok: false as const,
      message: "تعذر تأكيد قراءة سجل الطلبات؛ لن نعرض تعذر القراءة كسجل فارغ.",
      orders: [] as CustomerOrderRow[],
    };
  }
  return { ok: true as const, orders: result.results.map(projectCustomerOrderPayerFields) };
  } catch {
    return {ok:false as const,message:"تعذر قراءة سجل الطلبات بأمان؛ لم نعرض نتيجة ناقصة.",orders:[] as CustomerOrderRow[]};
  }
});


type CustomerOrderDetail = CustomerOrderRow;

type CustomerOrderEvent = {
  event_type: "created" | "accepted" | "fulfilled" | "cancelled" | "partially_cancelled";
  created_at: string;
};

/**
 * Customer-owned order detail and public lifecycle timeline.
 * The order ID is only a lookup key; ownership is always enforced by the
 * authenticated customer principal in the same query.
 * Private contact/delivery fields and internal financial audit events are omitted.
 */
export const getMyOrderDetails = createServerFn({ method: "GET" })
  .validator(z.object({ orderId: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    setPrivateNoStore();
    try {
    const actor = await currentUser();
    if (!actor || actor.role !== "customer") {
      return {
        ok: false as const,
        message: "يلزم تسجيل الدخول بحساب عميل لعرض تفاصيل الطلب.",
      };
    }

    const db = requireDb();
    if (!await allowCustomerOrderRead(actor.id, "customer-order-detail-read", 120)) {
      return { ok: false as const, message: "تعذر التحقق من اتصالك أو تم تجاوز عدد مراجعات تفاصيل الطلب مؤقتًا." };
    }
    const order = await db.prepare(
      `SELECT
        o.id,
        o.product_id,
        COALESCE(p.title, 'منتج غير متاح') AS product_title,
        o.quantity,
        CASE WHEN o.status='cancelled' THEN o.quantity ELSE COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END AS cancelled_quantity,
        CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END AS remaining_quantity,
        o.unit_price_minor,
        o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END)) AS remaining_total_minor,
        CASE WHEN o.commission_snapshot_required=1 AND o.commission_payer_tahawy_rule_version IS NULL THEN CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER) END AS remaining_total_commission_minor,
      CASE WHEN o.commission_snapshot_required=1 AND o.commission_payer_tahawy_rule_version IS NULL THEN
        CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
          THEN CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)
          ELSE CAST((CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)+1)/2 AS INTEGER) END
      END AS remaining_buyer_commission_minor,
        CASE WHEN o.commission_snapshot_required=1 AND o.commission_payer_tahawy_rule_version IS NULL THEN
          o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))
          + CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
            THEN CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)
            ELSE CAST((CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)+1)/2 AS INTEGER) END
        END AS remaining_buyer_payable_total_minor,
        CAST(o.total_minor AS TEXT) AS total_minor,
        o.currency,
        o.status,
        o.created_at,
        o.commission_snapshot_required,
        CASE WHEN o.commission_payer_tahawy_rule_version IS NULL THEN o.buyer_commission_minor END AS buyer_commission_minor,

        CASE WHEN o.commission_payer_tahawy_rule_version IS NULL THEN o.buyer_payable_total_minor END AS buyer_payable_total_minor,

        o.commission_policy_version,

        o.commission_payer_tahawy_rule_version,

        o.currency_minor_unit_precision,

        CASE WHEN o.commission_payer_tahawy_rule_version IS NOT NULL THEN

          CASE WHEN o.status='cancelled' THEN '0'

            WHEN EXISTS(SELECT 1 FROM order_quantity_adjustments a WHERE a.order_id=o.id)

              THEN (SELECT a.remaining_payer_commission_total_tahawy FROM order_quantity_adjustments a WHERE a.order_id=o.id AND a.payer_rule_version=o.commission_payer_tahawy_rule_version ORDER BY a.sequence_number DESC LIMIT 1)

            ELSE o.commission_total_tahawy END END AS remaining_total_commission_tahawy,

        CASE WHEN o.commission_payer_tahawy_rule_version IS NOT NULL THEN

          CASE WHEN o.status='cancelled' THEN '0'

            WHEN EXISTS(SELECT 1 FROM order_quantity_adjustments a WHERE a.order_id=o.id)

              THEN (SELECT a.remaining_payer_buyer_commission_tahawy FROM order_quantity_adjustments a WHERE a.order_id=o.id AND a.payer_rule_version=o.commission_payer_tahawy_rule_version ORDER BY a.sequence_number DESC LIMIT 1)

            ELSE o.buyer_commission_tahawy END END AS remaining_buyer_commission_tahawy,

        CASE WHEN o.commission_payer_tahawy_rule_version IS NOT NULL THEN

          CASE WHEN o.status='cancelled' THEN '0'

            WHEN EXISTS(SELECT 1 FROM order_quantity_adjustments a WHERE a.order_id=o.id)

              THEN (SELECT a.remaining_payer_seller_commission_tahawy FROM order_quantity_adjustments a WHERE a.order_id=o.id AND a.payer_rule_version=o.commission_payer_tahawy_rule_version ORDER BY a.sequence_number DESC LIMIT 1)

            ELSE o.seller_commission_tahawy END END AS remaining_seller_commission_tahawy
      FROM orders o
      LEFT JOIN products p ON p.id = o.product_id
      WHERE o.id = ? AND o.customer_user_id = ?
      LIMIT 1`,
    ).bind(data.orderId, actor.id).first<CustomerOrderDetail>();

    if (!order) {
      return {
        ok: false as const,
        message: "الطلب غير موجود ضمن الطلبات المرتبطة بهذا الحساب.",
      };
    }

    const eventResult = await db.prepare(
      `SELECT event_type, created_at
      FROM order_events
      WHERE order_id = ?
        AND event_type IN ('created', 'accepted', 'fulfilled', 'cancelled', 'partially_cancelled')
      ORDER BY created_at ASC, id ASC
      LIMIT 20`,
    ).bind(order.id).all<CustomerOrderEvent>();

    if (eventResult.success !== true || !Array.isArray(eventResult.results)) {
      return { ok: false as const, message: "تعذر تأكيد قراءة سجل أحداث الطلب؛ أوقفنا عرض التفاصيل بدلاً من إظهار سجل ناقص." };
    }

    const projectedOrder = projectCustomerOrderPayerFields(order);
    return {
      ok: true as const,
      order: {
        id: projectedOrder.id,
        product_id: projectedOrder.product_id,
        product_title: projectedOrder.product_title,
        quantity: projectedOrder.quantity,
        cancelled_quantity: projectedOrder.cancelled_quantity,
        remaining_quantity: projectedOrder.remaining_quantity,
        remaining_total_minor: projectedOrder.remaining_total_minor,
        remaining_total_commission_minor: projectedOrder.remaining_total_commission_minor,
        remaining_buyer_commission_minor: projectedOrder.remaining_buyer_commission_minor,
        remaining_buyer_payable_total_minor: projectedOrder.remaining_buyer_payable_total_minor,
        unit_price_minor: projectedOrder.unit_price_minor,
        total_minor: projectedOrder.total_minor,
        currency: projectedOrder.currency,
        status: projectedOrder.status,
        created_at: projectedOrder.created_at,
        commission_snapshot_required: projectedOrder.commission_snapshot_required,
        buyer_commission_minor: projectedOrder.buyer_commission_minor,
        buyer_payable_total_minor: projectedOrder.buyer_payable_total_minor,
        commission_policy_version: projectedOrder.commission_policy_version,
        commission_payer_tahawy_rule_version: projectedOrder.commission_payer_tahawy_rule_version,
        currency_minor_unit_precision: projectedOrder.currency_minor_unit_precision,
        remaining_total_commission_tahawy: projectedOrder.remaining_total_commission_tahawy,
        remaining_buyer_commission_tahawy: projectedOrder.remaining_buyer_commission_tahawy,
        remaining_seller_commission_tahawy: projectedOrder.remaining_seller_commission_tahawy,
        remaining_buyer_payable_total_tahawy: projectedOrder.remaining_buyer_payable_total_tahawy,
        remaining_seller_net_tahawy: projectedOrder.remaining_seller_net_tahawy,
      },
      events: eventResult.results,
    };
    } catch {
      return {ok:false as const,message:"تعذر قراءة تفاصيل الطلب وسجل أحداثه بأمان؛ لم نعرض سجلًا ناقصًا."};
    }
  });
