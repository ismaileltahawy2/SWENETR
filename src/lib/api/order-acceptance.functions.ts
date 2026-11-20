import type { requireDb } from "../server/identity-context.server";

type Database = ReturnType<typeof requireDb>;

/**
 * Atomically accepts a pending merchant order and records its audit event.
 * Returns true on commit, false when the guarded transition did not occur,
 * and null when the D1 batch failed and was rolled back.
 */
export async function acceptMerchantOrderAtomically(
  db: Database,
  orderId: string,
  merchantId: string,
  eventNote: string,
): Promise<boolean | null> {
  const acceptanceEventId = crypto.randomUUID();
  let results;
  try {
    results = await db.batch([
      db.prepare("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'")
        .bind(orderId, merchantId),
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1")
        .bind(acceptanceEventId, orderId, "accepted", eventNote, merchantId),
      // Conditional inserts can silently affect zero rows. Require the exact accepted
      // event and state so an audit-event failure rolls the state transition back.
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'acceptance_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='accepted' WHERE o.id=? AND o.merchant_id=? AND o.status='accepted')")
        .bind(crypto.randomUUID(), merchantId, acceptanceEventId, orderId, merchantId),
    ]);
  } catch {
    return null;
  }
  return Boolean(results[0]?.meta?.changes);
}
