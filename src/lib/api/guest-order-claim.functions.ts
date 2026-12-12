import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { bindings } from "../bindings.server";
import { requireSameOriginRequest, currentUser, requireDb } from "../server/identity-context.server";
import { setPrivateNoStore } from "../server/response-cache.server";
import { incrementRateLimit, requestIp } from "../server/request-security.server";

type ContactType = "email" | "phone";

// Deliberately disabled until the internal provider's versioned delivery
// receipt contract is implemented and reviewed. HTTP 2xx alone is not proof
// that an OTP reached the destination.
const GUEST_ORDER_CLAIM_DELIVERY_CONTRACT_READY = false;

function normalizeContact(type: ContactType, value: string): string | null {
  if (type === "email") {
    const normalized = value.trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) && normalized.length <= 254 ? normalized : null;
  }
  const normalized = value.trim().replace(/[\s().-]/g, "");
  return /^\+?[0-9]{7,15}$/.test(normalized) ? normalized : null;
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i += 1) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

function randomClaimCode(): string {
  // Rejection sampling avoids modulo bias for the eight-digit code space.
  const ceiling = Math.floor(0x1_0000_0000 / 100_000_000) * 100_000_000;
  const buffer = new Uint32Array(1);
  do { crypto.getRandomValues(buffer); } while (buffer[0] >= ceiling);
  return String(buffer[0] % 100_000_000).padStart(8, "0");
}

function unavailable() {
  // Deliberately identical for unknown, already-claimed, and non-claimable orders.
  return {
    ok: false as const,
    messageAr: "تعذر بدء التحقق من الطلب بهذه البيانات. راجع بيانات الطلب أو حاول لاحقًا.",
    messageEn: "Could not start verification with these order details. Check the order information or try again later.",
  };
}

function deliveryContractUnavailable() {
  // Do not expose a fake request token or invite OTP entry while dispatch is disabled.
  return {
    ok: false as const,
    messageAr: "التحقق من طلبات الضيوف غير متاح حاليًا. حاول لاحقًا.",
    messageEn: "Guest-order verification is temporarily unavailable. Try again later.",
  };
}

function requestAcknowledged(requestToken?: string) {
  // Only a token persisted for a usable challenge is returned. Generic
  // acknowledgements never create a fake OTP-entry state in the account UI.
  return {
    ok: true as const,
    ...(requestToken ? { requestToken } : {}),
    messageAr: "تم استلام طلب التحقق. إذا كان الطلب مؤهلًا، ستظهر الخطوة التالية هنا؛ ويمكنك استخدام رمز وصلك بالفعل.",
    messageEn: "Your verification request was received. If the order is eligible, the next step will appear here; you can also use a code you already received.",
  };
}

export const requestGuestOrderClaim = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: z.string().trim().min(1).max(120), contactType: z.enum(["email", "phone"]) }))
  .handler(async ({ data }) => {
    requireSameOriginRequest();
    setPrivateNoStore();
    try {
      const user = await currentUser();
      if (!user || user.role !== "customer") return requestAcknowledged();

      const env = bindings();
      const pepper = env.SWENETR_GUEST_ORDER_CLAIM_PEPPER;
      const delivery = env.GUEST_ORDER_CLAIM_DELIVERY;
      if (!GUEST_ORDER_CLAIM_DELIVERY_CONTRACT_READY) return deliveryContractUnavailable();
      if (!pepper || pepper.length < 32 || !delivery) return requestAcknowledged();

      const ip = requestIp();
      if (!ip) return requestAcknowledged();
      const db = requireDb();
      const ipKey = await hmacHex(pepper, `guest-claim-rate:v1:ip:${ip}`);
      const accountKey = await hmacHex(pepper, `guest-claim-rate:v1:account:${user.id}`);
      const [ipCount, accountCount] = await Promise.all([
        incrementRateLimit(db, ipKey), incrementRateLimit(db, accountKey),
      ]);
      if (ipCount > 20 || accountCount > 5) return requestAcknowledged();

      const order = await db.prepare(
        "SELECT id,merchant_id,customer_user_id,customer_email,customer_phone FROM orders WHERE id=?",
      ).bind(data.orderId).first<{
        id: string; merchant_id: string | null; customer_user_id: string | null;
        customer_email: string | null; customer_phone: string;
      }>();
      if (!order || order.customer_user_id !== null || order.merchant_id === user.id) return requestAcknowledged();

      const rawDestination = data.contactType === "email" ? order.customer_email : order.customer_phone;
      const destination = rawDestination ? normalizeContact(data.contactType, rawDestination) : null;
      if (!destination) return requestAcknowledged();

      const destinationDigest = await hmacHex(pepper, `guest-order-contact:v1:${data.contactType}:${destination}`);
      const orderKey = await hmacHex(pepper, `guest-claim-rate:v1:order:${order.id}`);
      const destinationKey = await hmacHex(pepper, `guest-claim-rate:v1:destination:${destinationDigest}`);
      const [orderCount, destinationCount] = await Promise.all([
        incrementRateLimit(db, orderKey), incrementRateLimit(db, destinationKey),
      ]);
      if (orderCount > 5 || destinationCount > 5) return requestAcknowledged();

      const cooldown = await db.prepare(
        "SELECT id,requested_by_user_id,contact_type,delivery_confirmed_at FROM guest_order_claim_challenges WHERE order_id=? AND consumed_at IS NULL AND superseded_at IS NULL AND delivery_failed_at IS NULL AND resend_after>datetime('now') ORDER BY created_at DESC LIMIT 1",
      ).bind(order.id).first<{ id: string; requested_by_user_id: string; contact_type: ContactType; delivery_confirmed_at: string | null }>();
      if (cooldown) {
        const sameActiveFlow = cooldown.requested_by_user_id === user.id && cooldown.contact_type === data.contactType;
        if (!sameActiveFlow || !cooldown.delivery_confirmed_at) return requestAcknowledged();
        const requestToken = crypto.randomUUID();
        const requestTokenDigest = await hmacHex(pepper, `guest-order-claim-token:v1:${order.id}:${requestToken}`);
        try {
          const tokenInsert = await db.prepare(
            "INSERT INTO guest_order_claim_challenge_tokens (token_digest,order_id,challenge_id,requested_by_user_id) VALUES (?,?,?,?)",
          ).bind(requestTokenDigest, order.id, cooldown.id, user.id).run();
          if (tokenInsert.success !== true || (tokenInsert.meta?.changes ?? 0) !== 1) {
            return requestAcknowledged();
          }
          return requestAcknowledged(requestToken);
        } catch {
          return requestAcknowledged();
        }
      }

      const challengeId = crypto.randomUUID();
      const requestToken = crypto.randomUUID();
      const requestTokenDigest = await hmacHex(pepper, `guest-order-claim-token:v1:${order.id}:${requestToken}`);
      const code = randomClaimCode();
      const challengeDigest = await hmacHex(pepper, `guest-order-claim:v1:${order.id}:${challengeId}:${code}`);
      try {
        const creationResults = await db.batch([
          // Supersede only after cooldown. Concurrent issuers that both passed lookup
          // leave the winner active and let the partial unique index reject the losing insert.
          // This batch creates the challenge; its opaque request token is minted only
          // after the delivery provider acknowledges and D1 persists confirmation.
          db.prepare("UPDATE guest_order_claim_challenges SET superseded_at=datetime('now') WHERE order_id=? AND consumed_at IS NULL AND superseded_at IS NULL AND delivery_failed_at IS NULL AND resend_after<=datetime('now')")
            .bind(order.id),
          db.prepare(
            "INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,expires_at,resend_after) VALUES (?,?,?,?,?,?,datetime('now','+10 minutes'),datetime('now','+60 seconds'))",
          ).bind(challengeId, order.id, user.id, data.contactType, destinationDigest, challengeDigest),
        ]);
        if (!Array.isArray(creationResults) || creationResults.length !== 2 ||
            creationResults.some(result => result.success !== true) ||
            (creationResults[1]?.meta?.changes ?? 0) !== 1) {
          return requestAcknowledged();
        }
      } catch {
        return requestAcknowledged();
      }

      let delivered = false;
      try {
        const response = await delivery.fetch(new Request("https://guest-order-claim-delivery.internal/send", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ purpose: "guest-order-claim", destinationType: data.contactType, destination, code, expiresInSeconds: 600 }),
        }));
        delivered = response.ok;
      } catch {
        delivered = false;
      }
      if (!delivered) {
        const failureRecord = await db.prepare("UPDATE guest_order_claim_challenges SET delivery_failed_at=datetime('now') WHERE id=? AND consumed_at IS NULL AND superseded_at IS NULL AND delivery_failed_at IS NULL AND delivery_confirmed_at IS NULL")
          .bind(challengeId).run();
        if (failureRecord.success !== true || (failureRecord.meta?.changes ?? 0) !== 1) {
          return requestAcknowledged();
        }
        return requestAcknowledged();
      }
      // Persist provider confirmation and mint the opaque handle in one D1
      // transaction. A failed provider call or failed confirmation write can
      // never leave a usable request token for an undelivered challenge.
      try {
        const results = await db.batch([
          db.prepare("UPDATE guest_order_claim_challenges SET delivery_confirmed_at=datetime('now') WHERE id=? AND consumed_at IS NULL AND superseded_at IS NULL AND delivery_failed_at IS NULL AND delivery_confirmed_at IS NULL AND expires_at>datetime('now') AND attempts<5")
            .bind(challengeId),
          db.prepare("INSERT INTO guest_order_claim_challenge_tokens (token_digest,order_id,challenge_id,requested_by_user_id) SELECT ?,?,?,? WHERE changes()=1 AND EXISTS (SELECT 1 FROM guest_order_claim_challenges WHERE id=? AND delivery_confirmed_at IS NOT NULL AND consumed_at IS NULL AND superseded_at IS NULL AND delivery_failed_at IS NULL)")
            .bind(requestTokenDigest, order.id, challengeId, user.id, challengeId),
        ]);
        if (!Array.isArray(results) || results.length !== 2 ||
            results.some(result => result.success !== true) ||
            Number(results[0]?.meta?.changes ?? 0) !== 1 ||
            Number(results[1]?.meta?.changes ?? 0) !== 1) {
          return requestAcknowledged();
        }
      } catch {
        return requestAcknowledged();
      }
      // The OTP and destination are never returned to the caller or written to logs.
      return requestAcknowledged(requestToken);

    } catch {
      return requestAcknowledged();
    }
  });

export const verifyGuestOrderClaim = createServerFn({ method: "POST" })
  .validator(z.object({
    orderId: z.string().trim().min(1).max(120),
    requestToken: z.string().uuid(),
    code: z.string().regex(/^[0-9]{8}$/),
  }))
  .handler(async ({ data }) => {
    requireSameOriginRequest();
    setPrivateNoStore();
    try {
      const user = await currentUser();
      if (!user || user.role !== "customer") return unavailable();

      const env = bindings();
      const pepper = env.SWENETR_GUEST_ORDER_CLAIM_PEPPER;
      if (!pepper || pepper.length < 32) return unavailable();
      const ip = requestIp();
      if (!ip) return unavailable();

      const db = requireDb();
      const ipKey = await hmacHex(pepper, `guest-claim-rate:v1:verify-ip:${ip}`);
      const accountKey = await hmacHex(pepper, `guest-claim-rate:v1:verify-account:${user.id}`);
      const orderKey = await hmacHex(pepper, `guest-claim-rate:v1:verify-order:${data.orderId}`);
      const [ipCount, accountCount, orderCount] = await Promise.all([
        incrementRateLimit(db, ipKey), incrementRateLimit(db, accountKey), incrementRateLimit(db, orderKey),
      ]);
      if (ipCount > 30 || accountCount > 10 || orderCount > 10) return unavailable();

      const requestTokenDigest = await hmacHex(pepper, `guest-order-claim-token:v1:${data.orderId}:${data.requestToken}`);
      const challenge = await db.prepare(
        "SELECT c.id,c.order_id,c.requested_by_user_id,c.contact_type,c.contact_digest,c.challenge_digest,c.expires_at,c.attempts,c.consumed_at,c.superseded_at,c.delivery_failed_at,o.customer_email,o.customer_phone,o.customer_user_id,o.merchant_id FROM guest_order_claim_challenges c JOIN orders o ON o.id=c.order_id JOIN guest_order_claim_challenge_tokens t ON t.challenge_id=c.id AND t.order_id=c.order_id WHERE t.token_digest=? AND t.order_id=? AND t.requested_by_user_id=?",
      ).bind(requestTokenDigest, data.orderId, user.id).first<{
        id: string; order_id: string; requested_by_user_id: string; contact_type: ContactType;
        contact_digest: string; challenge_digest: string; expires_at: string; attempts: number;
        consumed_at: string | null; superseded_at: string | null; delivery_failed_at: string | null; customer_email: string | null; customer_phone: string;
        customer_user_id: string | null; merchant_id: string | null;
      }>();
      if (!challenge || challenge.requested_by_user_id !== user.id || challenge.customer_user_id !== null
        || challenge.merchant_id === user.id || challenge.consumed_at !== null || challenge.superseded_at !== null || challenge.delivery_failed_at !== null || challenge.attempts >= 5
        || challenge.expires_at <= new Date().toISOString().replace("T", " ").slice(0, 19)) return unavailable();

      const destinationKey = await hmacHex(pepper, `guest-claim-rate:v1:verify-destination:${challenge.contact_digest}`);
      if (await incrementRateLimit(db, destinationKey) > 10) return unavailable();

      const rawDestination = challenge.contact_type === "email" ? challenge.customer_email : challenge.customer_phone;
      const destination = rawDestination ? normalizeContact(challenge.contact_type, rawDestination) : null;
      if (!destination) return unavailable();
      const currentContactDigest = await hmacHex(pepper, `guest-order-contact:v1:${challenge.contact_type}:${destination}`);
      if (!constantTimeEqual(currentContactDigest, challenge.contact_digest)) return unavailable();

      const candidateDigest = await hmacHex(pepper, `guest-order-claim:v1:${challenge.order_id}:${challenge.id}:${data.code}`);
      if (!constantTimeEqual(candidateDigest, challenge.challenge_digest)) {
        const attemptUpdate = await db.prepare(
          "UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id=? AND consumed_at IS NULL AND superseded_at IS NULL AND delivery_failed_at IS NULL AND expires_at>datetime('now') AND attempts<5",
        ).bind(challenge.id).run();
        if (attemptUpdate.success !== true || (attemptUpdate.meta?.changes ?? 0) !== 1) {
          return unavailable();
        }
        return unavailable();
      }

      try {
        let claimEvidenceId:string;
        let claimGuardEventId:string;
        try {
          claimEvidenceId=crypto.randomUUID();
          claimGuardEventId=crypto.randomUUID();
        } catch {
          return unavailable();
        }
        // D1 batch is sequential and transactional: changes()=1 in statement two
        // binds evidence insertion to this exact successful one-time consume.
        // Statement four is a rollback sentinel: if the exact evidence-backed
        // identity link did not persist, its NULL order_id violates order_events
        // constraints and rolls back consumption and evidence as one unit.
        const results = await db.batch([
          db.prepare(
            "UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id=? AND order_id=? AND requested_by_user_id=? AND consumed_at IS NULL AND superseded_at IS NULL AND delivery_failed_at IS NULL AND expires_at>datetime('now') AND attempts<5",
          ).bind(challenge.id, challenge.order_id, user.id),
          db.prepare(
            "INSERT INTO guest_order_claim_evidence (id,order_id,challenge_id,customer_user_id,contact_type,contact_digest,verified_at) SELECT ?,c.order_id,c.id,?,c.contact_type,c.contact_digest,datetime('now') FROM guest_order_claim_challenges c JOIN orders o ON o.id=c.order_id WHERE c.id=? AND c.order_id=? AND c.requested_by_user_id=? AND c.consumed_at IS NOT NULL AND c.superseded_at IS NULL AND c.delivery_failed_at IS NULL AND c.expires_at>=datetime('now') AND o.customer_user_id IS NULL AND changes()=1",
          ).bind(claimEvidenceId, user.id, challenge.id, challenge.order_id, user.id),
          db.prepare(
            "UPDATE orders SET customer_user_id=? WHERE id=? AND customer_user_id IS NULL AND EXISTS (SELECT 1 FROM guest_order_claim_evidence e WHERE e.order_id=orders.id AND e.challenge_id=?)",
          ).bind(user.id, challenge.order_id, challenge.id),
          db.prepare(
            "INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT ?,NULL,'guest_claim_guard','',? WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN guest_order_claim_evidence e ON e.order_id=o.id AND e.challenge_id=? AND e.customer_user_id=? WHERE o.id=? AND o.customer_user_id=?)",
          ).bind(claimGuardEventId, user.id, challenge.id, user.id, challenge.order_id, user.id),
        ]);
        const batchConfirmed = Array.isArray(results) && results.length === 4 &&
          results.every(result => result.success === true) &&
          Number(results[0]?.meta?.changes ?? 0) === 1 &&
          Number(results[1]?.meta?.changes ?? 0) === 1 &&
          Number(results[2]?.meta?.changes ?? 0) === 1 &&
          Number(results[3]?.meta?.changes ?? 0) === 0;
        const linked = batchConfirmed;
        return linked
          ? {
              ok: true as const,
              messageAr: "تم إثبات ملكية وسيلة الاتصال وربط الطلب بحسابك.",
              messageEn: "Contact ownership was verified and the order was linked to your account.",
            }
          : unavailable();
      } catch {
        return unavailable();
      }

    } catch {
      return unavailable();
    }
  });
