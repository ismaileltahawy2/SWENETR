import { createServerFn } from "@tanstack/react-start";
import { currentUser, requireDb } from "../server/identity-context.server";

type CustomerOrderRow = {
  id: string;
  product_id: string;
  product_title: string;
  quantity: number;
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
      p.title AS product_title,
      o.quantity,
      o.unit_price_minor,
      CAST(o.total_minor AS TEXT) AS total_minor,
      o.currency,
      o.status,
      o.created_at,
      o.commission_snapshot_required,
      o.buyer_commission_minor,
      o.buyer_payable_total_minor,
      o.commission_policy_version
    FROM orders o
    JOIN products p ON p.id = o.product_id
    WHERE o.customer_user_id = ?
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 50`,
  ).bind(actor.id).all<CustomerOrderRow>();

  return { ok: true as const, orders: result.results ?? [] };
});
