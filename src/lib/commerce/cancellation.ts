import type { D1Database } from "@cloudflare/workers-types";

type CancellationResult = { ok: true } | { ok: false; message: string };

/** Cancel one pending/accepted order and restore reserved inventory exactly once. */
export async function cancelPendingOrder(
  db: D1Database,
  merchantId: string,
  orderId: string,
): Promise<CancellationResult> {
  const results = await db.batch([
    db.prepare("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')")
      .bind(orderId, merchantId),
    db.prepare("UPDATE products SET stock=stock+(SELECT quantity FROM orders WHERE id=? AND status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1")
      .bind(orderId, orderId),
    db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1")
      .bind(crypto.randomUUID(), orderId, "cancelled", "تم إلغاء الطلب وإعادة الكمية إلى المخزون", merchantId),
  ]);
  if (!results[0]?.meta?.changes) {
    return { ok: false, message: "لم يتم تحديث الطلب. لا يُسمح بهذه الخطوة من الحالة الحالية، أو أن الطلب لا يتبع حسابك." };
  }
  return { ok: true };
}
