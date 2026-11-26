import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { currentUser, requireDb } from "../server/identity-context.server";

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
};

/**
 * Customer-owned order history.
 *
 * The customer identity is always derived from the authenticated session.
 * No user ID, phone number, or order ID is accepted from the browser.
 * Contact and delivery details are deliberately omitted from this projection.
 */
export const getMyOrders = createServerFn({ method: "GET" }).handler(async () => {
  const actor = await currentUser();
  if (!actor || actor.role !== "customer") {
    return {
      ok: false as const,
      message: "يلزم تسجيل الدخول بحساب عميل لعرض سجل الطلبات.",
      orders: [] as CustomerOrderRow[],
    };
  }

  const db = requireDb();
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
      CASE WHEN o.commission_snapshot_required=1 THEN CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER) END AS remaining_total_commission_minor,
      CASE WHEN o.commission_snapshot_required=1 THEN
        CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
          THEN CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)
          ELSE CAST((CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)+1)/2 AS INTEGER) END
      END AS remaining_buyer_commission_minor,
      CASE WHEN o.commission_snapshot_required=1 THEN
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
      o.buyer_commission_minor,
      o.buyer_payable_total_minor,
      o.commission_policy_version
    FROM orders o
    LEFT JOIN products p ON p.id = o.product_id
    WHERE o.customer_user_id = ?
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 50`,
  ).bind(actor.id).all<CustomerOrderRow>();

  return { ok: true as const, orders: result.results ?? [] };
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
    const actor = await currentUser();
    if (!actor || actor.role !== "customer") {
      return {
        ok: false as const,
        message: "يلزم تسجيل الدخول بحساب عميل لعرض تفاصيل الطلب.",
      };
    }

    const db = requireDb();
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
        CASE WHEN o.commission_snapshot_required=1 THEN CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER) END AS remaining_total_commission_minor,
      CASE WHEN o.commission_snapshot_required=1 THEN
        CASE WHEN o.commission_policy_version='commission-policy-v4-ordinary-250bp-buyer-pays'
          THEN CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)
          ELSE CAST((CAST(((o.unit_price_minor*((CASE WHEN o.status='cancelled' THEN 0 ELSE o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) END))*250+5000)/10000) AS INTEGER)+1)/2 AS INTEGER) END
      END AS remaining_buyer_commission_minor,
        CASE WHEN o.commission_snapshot_required=1 THEN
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
        o.buyer_commission_minor,
        o.buyer_payable_total_minor,
        o.commission_policy_version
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

    return {
      ok: true as const,
      order: {
        id: order.id,
        product_id: order.product_id,
        product_title: order.product_title,
        quantity: order.quantity,
        cancelled_quantity: order.cancelled_quantity,
        remaining_quantity: order.remaining_quantity,
        remaining_total_minor: order.remaining_total_minor,
        remaining_total_commission_minor: order.remaining_total_commission_minor,
        remaining_buyer_commission_minor: order.remaining_buyer_commission_minor,
        remaining_buyer_payable_total_minor: order.remaining_buyer_payable_total_minor,
        unit_price_minor: order.unit_price_minor,
        total_minor: order.total_minor,
        currency: order.currency,
        status: order.status,
        created_at: order.created_at,
        commission_snapshot_required: order.commission_snapshot_required,
        buyer_commission_minor: order.buyer_commission_minor,
        buyer_payable_total_minor: order.buyer_payable_total_minor,
        commission_policy_version: order.commission_policy_version,
      },
      events: eventResult.results ?? [],
    };
  });
