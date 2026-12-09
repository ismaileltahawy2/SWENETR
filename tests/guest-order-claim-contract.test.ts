import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const claimSource = readFileSync("src/lib/api/guest-order-claim.functions.ts", "utf8");
const bindingSource = readFileSync("src/lib/bindings.server.ts", "utf8");
const exportSource = readFileSync("src/lib/api/commerce.functions.ts", "utf8");
const migrationSource = readFileSync("migrations/0347_guest_order_claim_evidence.sql", "utf8");
const fulfillmentSource = readFileSync("src/lib/api/order-fulfillment.functions.ts", "utf8");

describe("guest order claim security contract", () => {
  test("delivery and HMAC pepper are server-only optional bindings and fail closed", () => {
    expect(bindingSource).toContain("SWENETR_GUEST_ORDER_CLAIM_PEPPER?: string");
    expect(bindingSource).toContain("GUEST_ORDER_CLAIM_DELIVERY?: { fetch(request: Request): Promise<Response> }");
    expect(claimSource).toContain("if (!pepper || pepper.length < 32 || !delivery) return requestAcknowledged()");
    expect(claimSource).toContain("if (!pepper || pepper.length < 32) return unavailable()");
    expect(exportSource).toContain("requestGuestOrderClaim, verifyGuestOrderClaim");
  });

  test("codes are generated securely, keyed with HMAC, and never returned or logged", () => {
    expect(claimSource).toContain("crypto.getRandomValues(buffer)");
    expect(claimSource).toContain('name: "HMAC"');
    expect(claimSource).toContain("guest-order-claim:v1:");
    expect(claimSource).toContain("constantTimeEqual");
    expect(claimSource).not.toContain("console.log");
    expect(claimSource).not.toContain("return { ok: true as const, code");
    expect(claimSource).not.toContain("otp:");
  });

  test("issuance throttles before lookup, limits destination/order, and supersedes old challenges", () => {
    expect(claimSource).toContain("guest-claim-ip:");
    expect(claimSource).toContain("guest-claim-account:");
    expect(claimSource).toContain("guest-claim-order:");
    expect(claimSource).toContain("guest-claim-destination:");
    expect(claimSource).toContain("guest-claim-verify-destination:");
    expect(claimSource).toContain("resend_after>datetime('now')");
    expect(claimSource).toContain("SET consumed_at=datetime('now') WHERE order_id=? AND consumed_at IS NULL");
    expect(claimSource).toContain("expiresInSeconds: 600");
  });

  test("verification binds authenticated customer, immutable order contact and bounded one-time state", () => {
    expect(claimSource).toContain('user.role !== "customer"');
    expect(claimSource).toContain("requested_by_user_id");
    expect(claimSource).toContain("challenge.attempts >= 5");
    expect(claimSource).toContain("challenge.expires_at <= new Date().toISOString()");
    expect(claimSource).toContain("SET attempts=attempts+1");
    expect(claimSource).toContain("SET consumed_at=datetime('now')");
    expect(claimSource).toContain("changes()=1");
    expect(claimSource).toContain("UPDATE orders SET customer_user_id=?");
  });

  test("migration retains append-only claim evidence and permits only NULL-to-customer identity transition", () => {
    expect(migrationSource).toContain("CREATE TABLE guest_order_claim_challenges");
    expect(migrationSource).toContain("CREATE TABLE guest_order_claim_evidence");
    expect(migrationSource).toContain("idx_guest_order_claim_one_active_per_order");
    expect(migrationSource).toContain("trg_guest_order_claim_challenge_no_delete");
    expect(migrationSource).toContain("trg_guest_order_claim_evidence_no_update");
    expect(migrationSource).toContain("trg_guest_order_claim_evidence_no_delete");
    expect(migrationSource).toContain("OLD.customer_user_id IS NULL");
    expect(migrationSource).toContain("u.role='customer'");
    expect(migrationSource).toContain("DROP TRIGGER IF EXISTS trg_order_customer_identity_immutable");
  });

  test("guest fulfillment remains blocked until the customer identity has been claimed", () => {
    expect(fulfillmentSource).toContain("if (!order.customer_user_id)");
  });
});
