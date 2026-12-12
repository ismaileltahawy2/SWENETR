import { requireDb } from "../server/identity-context.server";
import { digestKey, incrementRateLimit } from "../server/request-security.server";

async function hasCommittedCancellation(
  db: ReturnType<typeof requireDb>,
  orderId: string,
  merchantId: string,
): Promise<boolean> {
  const replay = await db.prepare(
    "SELECT 1 AS matched FROM orders o JOIN order_events e ON e.order_id=o.id WHERE o.id=? AND o.merchant_id=? AND o.status='cancelled' AND e.event_type='cancelled' AND e.actor_user_id=? AND NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id) AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL) OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_events je ON je.journey_id=s.id WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='cancelled' AND je.to_status='cancelled' AND je.order_id=o.id)) LIMIT 1",
  ).bind(orderId, merchantId, merchantId).first<{ matched: number }>();
  return Boolean(replay?.matched);
}

/**
 * Atomically cancel a merchant-owned pending/accepted order and restore stock.
 * A replay is successful only when the current state and original actor-bound
 * cancellation event prove that this merchant's operation already committed.
 */
export async function cancelMerchantOrderAtomically(
  db: ReturnType<typeof requireDb>,
  orderId: string,
  merchantId: string,
  eventNote: string,
  clientIp: string | null,
): Promise<boolean | null> {
  try {
    if (await hasCommittedCancellation(db, orderId, merchantId)) return true;
  } catch {
    return null;
  }

  if (!clientIp) return null;
  try {
    const rateKey = await digestKey("merchant-order-cancellation:" + merchantId + ":" + clientIp);
    if (await incrementRateLimit(db, rateKey) > 30) return null;
  } catch {
    return null;
  }

  let cancellationEventId:string;
  let journeyCancellationEventId:string;
  let cancellationGuardEventId:string;
  try {
    cancellationEventId=crypto.randomUUID();
    journeyCancellationEventId=crypto.randomUUID();
    cancellationGuardEventId=crypto.randomUUID();
  } catch {
    return null;
  }
  try {
    const results = await db.batch([
      db.prepare("UPDATE orders SET status='cancelled', commission_status=CASE WHEN referral_code IS NOT NULL THEN 'cancelled' ELSE commission_status END WHERE id=? AND merchant_id=? AND status IN ('pending','accepted')").bind(orderId,merchantId),
      db.prepare("UPDATE products SET stock=stock+(SELECT o.quantity-COALESCE((SELECT SUM(a.accepted_quantity) FROM order_quantity_adjustments a WHERE a.order_id=o.id),0) FROM orders o WHERE o.id=? AND o.status='cancelled') WHERE id=(SELECT product_id FROM orders WHERE id=? AND status='cancelled') AND changes()=1").bind(orderId,orderId),
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(cancellationEventId,orderId,"cancelled",eventNote,merchantId),
      db.prepare("UPDATE stockout_route_chain_sessions SET status='cancelled' WHERE order_id=? AND status='order_pending' AND EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=? AND i.journey_id=stockout_route_chain_sessions.id)").bind(orderId,orderId),
      db.prepare("INSERT INTO stockout_route_chain_events (id,journey_id,order_id,from_status,to_status,idempotency_key,note) SELECT ?,s.id,o.id,'order_pending','cancelled',?,'Bound order cancelled before commission allocation' FROM stockout_route_chain_sessions s JOIN orders o ON o.id=s.order_id JOIN stockout_route_order_intents i ON i.order_id=o.id AND i.journey_id=s.id WHERE o.id=? AND o.status='cancelled' AND s.status='cancelled' AND NOT EXISTS (SELECT 1 FROM commission_allocations a WHERE a.order_id=o.id) AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.id=? AND e.event_type='cancelled')").bind(journeyCancellationEventId,"journey-cancel:"+orderId+":"+cancellationEventId,orderId,cancellationEventId),
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'cancellation_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='cancelled' WHERE o.id=? AND o.merchant_id=? AND o.status='cancelled' AND (NOT EXISTS (SELECT 1 FROM stockout_route_order_intents i WHERE i.order_id=o.id AND i.journey_id IS NOT NULL) OR EXISTS (SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_chain_sessions s ON s.id=i.journey_id JOIN stockout_route_chain_events je ON je.journey_id=s.id WHERE i.order_id=o.id AND s.order_id=o.id AND s.status='cancelled' AND je.to_status='cancelled' AND je.order_id=o.id)))").bind(cancellationGuardEventId,merchantId,cancellationEventId,orderId,merchantId)
    ]);
    if (!Array.isArray(results) || results.length !== 6
      || results.some(result => result.success !== true)
      || Number(results[0]?.meta?.changes ?? 0) !== 1
      || Number(results[1]?.meta?.changes ?? 0) !== 1
      || Number(results[2]?.meta?.changes ?? 0) !== 1
      || Number(results[5]?.meta?.changes ?? 0) !== 0) {
      return await hasCommittedCancellation(db, orderId, merchantId);
    }
    return true;
  } catch {
    // Another identical request may have committed while this batch was running.
    try {
      return await hasCommittedCancellation(db, orderId, merchantId) ? true : null;
    } catch {
      return null;
    }
  }
}
