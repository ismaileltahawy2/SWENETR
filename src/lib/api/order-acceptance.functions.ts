import type { requireDb } from "../server/identity-context.server";
import { digestKey, incrementRateLimit } from "../server/request-security.server";

type Database = ReturnType<typeof requireDb>;

async function hasCommittedAcceptance(db: Database, orderId: string, merchantId: string): Promise<boolean> {
  const replay = await db.prepare(
    "SELECT 1 AS matched FROM orders o JOIN order_events e ON e.order_id=o.id WHERE o.id=? AND o.merchant_id=? AND o.status='accepted' AND e.event_type='accepted' AND e.actor_user_id=? LIMIT 1",
  ).bind(orderId, merchantId, merchantId).first<{ matched: number }>();
  return Boolean(replay?.matched);
}

/**
 * Atomically accepts a pending merchant order and records its audit event.
 * A replay is successful only when the current state and original actor-bound
 * event prove that this merchant's acceptance already committed.
 */
export async function acceptMerchantOrderAtomically(
  db: Database,
  orderId: string,
  merchantId: string,
  eventNote: string,
  clientIp: string | null,
): Promise<boolean | null> {
  try {
    if (await hasCommittedAcceptance(db, orderId, merchantId)) return true;
  } catch {
    return null;
  }

  if (!clientIp) return null;
  try {
    const rateKey = await digestKey("merchant-order-acceptance:" + merchantId + ":" + clientIp);
    if (await incrementRateLimit(db, rateKey) > 30) return null;
  } catch {
    return null;
  }

  let acceptanceEventId:string;
  let acceptanceGuardEventId:string;
  try {
    acceptanceEventId=crypto.randomUUID();
    acceptanceGuardEventId=crypto.randomUUID();
  } catch {
    return null;
  }
  let results: Array<{ success: boolean; meta?: { changes?: number } }>;
  try {
    results = await db.batch([
      db.prepare("UPDATE orders SET status='accepted' WHERE id=? AND merchant_id=? AND status='pending'")
        .bind(orderId, merchantId),
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,?,?,?,? WHERE changes()=1")
        .bind(acceptanceEventId, orderId, "accepted", eventNote, merchantId),
      // Force rollback if the transition or its exact audit event did not persist.
      db.prepare("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'acceptance_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_events e ON e.order_id=o.id AND e.id=? AND e.event_type='accepted' WHERE o.id=? AND o.merchant_id=? AND o.status='accepted')")
        .bind(acceptanceGuardEventId, merchantId, acceptanceEventId, orderId, merchantId),
    ]);
  } catch {
    // Another identical request may have committed while this batch was running.
    try {
      return await hasCommittedAcceptance(db, orderId, merchantId) ? true : null;
    } catch {
      return null;
    }
  }
  if (!Array.isArray(results) || results.length !== 3
    || results.some(result => result.success !== true)
    || Number(results[0]?.meta?.changes ?? 0) !== 1
    || Number(results[1]?.meta?.changes ?? 0) !== 1
    || Number(results[2]?.meta?.changes ?? 0) !== 0) {
    try {
      return await hasCommittedAcceptance(db, orderId, merchantId) ? true : null;
    } catch {
      return null;
    }
  }
  return true;
}
