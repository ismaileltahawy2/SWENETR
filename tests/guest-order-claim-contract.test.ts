import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const claimSource = readFileSync("src/lib/api/guest-order-claim.functions.ts", "utf8");
const bindingSource = readFileSync("src/lib/bindings.server.ts", "utf8");
const commerceFacadePath = ["commerce", "functions.ts"].join(".");
const exportSource = readFileSync("src/lib/api/" + commerceFacadePath, "utf8");
const migrationSource = readFileSync("migrations/0347_guest_order_claim_evidence.sql", "utf8");
const exhaustionGuardSource = readFileSync("migrations/0348_guest_order_claim_attempt_exhaustion_guard.sql", "utf8");
const expiryGuardSource = readFileSync("migrations/0350_guest_order_claim_expiry_state_guard.sql", "utf8");
const supersessionGuardSource = readFileSync("migrations/0354_guest_order_claim_supersession_state.sql", "utf8");
const deliveryFailureGuardSource = readFileSync("migrations/0355_guest_order_claim_delivery_failure_state.sql", "utf8");
const requestTokenGuardSource = readFileSync("migrations/0356_guest_order_claim_opaque_request_tokens.sql", "utf8");
const deliveryConfirmationGuardSource = readFileSync("migrations/0357_guest_order_claim_delivery_confirmation.sql", "utf8");
const legacyTokenCompatibilityGuardSource = readFileSync("migrations/0358_preserve_legacy_guest_claim_tokens.sql", "utf8");
const d1SmokeSource = readFileSync("scripts/test-d1-local.sh", "utf8");
const httpRpcHarnessSource = readFileSync("scripts/test-http-rpc-security.mjs", "utf8");
const fulfillmentSource = readFileSync("src/lib/api/order-fulfillment.functions.ts", "utf8");
const orderPlacementSource = readFileSync("src/lib/api/order.functions.ts", "utf8");
const accountUiSource = readFileSync("src/routes/account.tsx", "utf8");
const requestHandlerSource = claimSource.slice(claimSource.indexOf("export const requestGuestOrderClaim"), claimSource.indexOf("export const verifyGuestOrderClaim"));
const verificationHandlerSource = claimSource.slice(claimSource.indexOf("export const verifyGuestOrderClaim"));

describe("guest order claim security contract", () => {
  test("HTTP/RPC Seroval decoding preserves null separately from false", () => {
    expect(httpRpcHarnessSource).toContain("switch (value.s)");
    expect(httpRpcHarnessSource).toContain("case 0: return null;");
    expect(httpRpcHarnessSource).toContain("case 1: return undefined;");
    expect(httpRpcHarnessSource).toContain("case 2: return true;");
    expect(httpRpcHarnessSource).toContain("case 3: return false;");
    expect(httpRpcHarnessSource).toContain("case 4: return -0;");
    expect(httpRpcHarnessSource).toContain("case 5: return Infinity;");
    expect(httpRpcHarnessSource).toContain("case 6: return -Infinity;");
    expect(httpRpcHarnessSource).toContain("case 7: return NaN;");
  });

  test("HTTP/RPC verification fixture passes the request-token UUID validator", () => {
    expect(httpRpcHarnessSource).toContain('requestToken: "00000000-0000-4000-8000-000000000002"');
    expect(httpRpcHarnessSource).not.toContain("rpc-guest-claim-invalid-request-token");
  });

  test("delivery and HMAC pepper are server-only optional bindings and fail closed", () => {
    expect(bindingSource).toContain("SWENETR_GUEST_ORDER_CLAIM_PEPPER?: string");
    expect(bindingSource).toContain("GUEST_ORDER_CLAIM_DELIVERY?: { fetch(request: Request): Promise<Response> }");
    expect(claimSource).toContain("const GUEST_ORDER_CLAIM_DELIVERY_CONTRACT_READY = false");
    expect(claimSource).toContain("if (!GUEST_ORDER_CLAIM_DELIVERY_CONTRACT_READY) return deliveryContractUnavailable()");
    expect(claimSource).toContain("function deliveryContractUnavailable()");
    expect(claimSource).toContain("Do not expose a fake request token or invite OTP entry while dispatch is disabled");
    expect(claimSource).toContain("if (!pepper || pepper.length < 32 || !delivery) return requestAcknowledged()");
    expect(claimSource).toContain("HTTP 2xx alone is not proof");
    expect(claimSource).toContain("if (!pepper || pepper.length < 32) return unavailable()");
    expect(exportSource).toContain("requestGuestOrderClaim, verifyGuestOrderClaim");
  });

  test("unexpected request and database failures are normalized by both RPC handlers", () => {
    expect(requestHandlerSource.trimEnd()).toContain("} catch {\n      return requestAcknowledged();\n    }\n  });");
    expect(verificationHandlerSource.trimEnd()).toContain("} catch {\n      return unavailable();\n    }\n  });");
  });

  test("codes are generated securely, keyed with HMAC, and never returned or logged", () => {
    expect(claimSource).toContain("crypto.getRandomValues(buffer)");
    expect(claimSource).toContain('name: "HMAC"');
    expect(claimSource).toContain("guest-order-claim:v1:");
    expect(claimSource).toContain("constantTimeEqual");
    expect(claimSource).toContain("requestAcknowledged(requestToken)");
    expect(claimSource).not.toContain("requestToken: string = crypto.randomUUID()");
    expect(claimSource).toContain("requestToken: z.string().uuid()");
    expect(claimSource).toContain("function requestAcknowledged(requestToken?: string)");
    expect(claimSource).toContain("...(requestToken ? { requestToken } : {})");
    expect(claimSource).toContain("guest-order-claim-token:v1:");
    expect(claimSource).not.toContain("console.log");
    expect(claimSource).not.toContain("return { ok: true as const, code");
    expect(claimSource).not.toContain("otp:");
  });

  test("issuance throttles before lookup, limits destination/order, and supersedes old challenges", () => {
    expect(claimSource).toContain("guest-claim-rate:v1:ip:");
    expect(claimSource).toContain("guest-claim-rate:v1:account:");
    expect(claimSource).toContain("guest-claim-rate:v1:order:");
    expect(claimSource).toContain("guest-claim-rate:v1:destination:");
    expect(claimSource).toContain("guest-claim-rate:v1:verify-destination:");
    expect(claimSource).not.toContain("digestKey(");
    expect(claimSource.indexOf("const pepper = env.SWENETR_GUEST_ORDER_CLAIM_PEPPER") < claimSource.indexOf("const ipKey = await hmacHex(pepper")).toBe(true);
    expect(claimSource).toContain("resend_after>datetime('now')");
    expect(claimSource).toContain("INSERT INTO guest_order_claim_challenge_tokens");
    expect(claimSource).toContain("JOIN guest_order_claim_challenge_tokens t");
    expect(claimSource).toContain("SET superseded_at=datetime('now') WHERE order_id=? AND consumed_at IS NULL AND superseded_at IS NULL AND delivery_failed_at IS NULL AND resend_after<=datetime('now')");
    expect(claimSource).toContain("Concurrent issuers that both passed lookup");
    expect(claimSource).toContain("leave the winner active and let the partial unique index reject the losing insert");
    expect(claimSource).toContain("return requestAcknowledged();");
    expect(claimSource).toContain("expiresInSeconds: 600");
    expect(requestHandlerSource).toContain("SET delivery_failed_at=datetime('now')");
    expect(requestHandlerSource).toContain("SET delivery_confirmed_at=datetime('now')");
    expect(requestHandlerSource).toContain("WHERE changes()=1 AND EXISTS");
    expect(requestHandlerSource).toContain("!cooldown.delivery_confirmed_at");
    expect(requestHandlerSource.indexOf("const response = await delivery.fetch") < requestHandlerSource.indexOf("SET delivery_confirmed_at=datetime('now')")).toBe(true);
    expect(requestHandlerSource).not.toContain("SET consumed_at=datetime('now')");
    expect(requestHandlerSource).toContain("delivery_failed_at IS NULL");
  });

  test("every OTP issuance and verification transition requires a complete confirmed D1 result", () => {
    expect(requestHandlerSource).toContain("const tokenInsert = await db.prepare(");
    expect(requestHandlerSource).toContain("tokenInsert.success !== true || (tokenInsert.meta?.changes ?? 0) !== 1");
    expect(requestHandlerSource).toContain("const creationResults = await db.batch([");
    expect(requestHandlerSource).toContain("!Array.isArray(creationResults) || creationResults.length !== 2");
    expect(requestHandlerSource).toContain("creationResults.some(result => result.success !== true)");
    expect(requestHandlerSource).toContain("(creationResults[1]?.meta?.changes ?? 0) !== 1");
    expect(requestHandlerSource).toContain("results.length !== 2");
    expect(requestHandlerSource).toContain("results.some(result => result.success !== true)");
    expect(verificationHandlerSource).toContain("const attemptUpdate = await db.prepare(");
    expect(verificationHandlerSource).toContain("attemptUpdate.success !== true || (attemptUpdate.meta?.changes ?? 0) !== 1");
    expect(verificationHandlerSource).toContain("const batchConfirmed = Array.isArray(results) && results.length === 4");
    expect(verificationHandlerSource).toContain("results.every(result => result.success === true)");
    expect(verificationHandlerSource).toContain("Number(results[3]?.meta?.changes ?? 0) === 0");
  });

  test("verification binds authenticated customer, immutable order contact and bounded one-time state", () => {
    expect(claimSource).toContain('user.role !== "customer"');
    expect(claimSource).toContain("requested_by_user_id");
    expect(claimSource).toContain("challenge.attempts >= 5");
    expect(claimSource).toContain("challenge.superseded_at !== null");
    expect(claimSource).toContain('challenge.expires_at <= new Date().toISOString().replace("T", " ").slice(0, 19)');
    expect(claimSource).toContain("c.superseded_at IS NULL");
    expect(claimSource).toContain("SET attempts=attempts+1");
    expect(claimSource).toContain("SET consumed_at=datetime('now')");
    expect(claimSource).toContain("changes()=1");
    expect(claimSource).toContain("UPDATE orders SET customer_user_id=?");
    expect(verificationHandlerSource).toContain("'guest_claim_guard'");
    expect(verificationHandlerSource).toContain("WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN guest_order_claim_evidence e");
  });

  test("guest checkout remains available on stockout routes but verified claim gates fulfillment", () => {
    expect(orderPlacementSource).toContain("const customerUserId = actor?.role === \"customer\" ? actor.id : null;");
    expect(orderPlacementSource).toContain("if (data.stockoutRouteId && actor && actor.role !== \"customer\")");
    expect(orderPlacementSource).not.toContain("if (data.stockoutRouteId && !customerUserId)");
    expect(orderPlacementSource).toContain("customerUserId,");
    expect(fulfillmentSource).toContain("if (!order.customer_user_id)");
    expect(fulfillmentSource).toContain("بعد التحقق من ملكية الهاتف أو البريد");
  });

  test("migration retains append-only evidence and restricts identity to a verified one-way claim", () => {
    expect(migrationSource).toContain("CREATE TABLE guest_order_claim_challenges");
    expect(migrationSource).toContain("CREATE TABLE guest_order_claim_evidence");
    expect(migrationSource).toContain("idx_guest_order_claim_one_active_per_order");
    expect(migrationSource).toContain("OLD.consumed_at IS NULL AND NEW.attempts=OLD.attempts+1");
    expect(migrationSource).toContain("CHECK (expires_at > created_at)");
    expect(migrationSource).toContain("CHECK (resend_after > created_at AND resend_after <= expires_at)");
    expect(migrationSource).toContain("trg_guest_order_claim_challenge_no_delete");
    expect(migrationSource).toContain("trg_guest_order_claim_evidence_no_update");
    expect(migrationSource).toContain("c.consumed_at <= NEW.verified_at");
    expect(migrationSource).toContain("NEW.verified_at <= datetime('now')");
    expect(migrationSource).toContain("trg_guest_order_claim_evidence_no_delete");
    expect(migrationSource).toContain("OLD.customer_user_id IS NULL");
    expect(migrationSource).toContain("u.role='customer'");
    expect(migrationSource).toContain("DROP TRIGGER IF EXISTS trg_order_customer_identity_immutable");
    expect(exhaustionGuardSource).toContain("OLD.attempts<5");
    expect(exhaustionGuardSource).toContain("AND c.attempts < 5");
    expect(expiryGuardSource).toContain("OLD.expires_at>datetime('now')");
    expect(expiryGuardSource).toContain("NEW.consumed_at<OLD.expires_at");
    expect(expiryGuardSource).toContain("NEW.consumed_at<=datetime('now')");
    expect(supersessionGuardSource).toContain("ADD COLUMN superseded_at TEXT");
    expect(supersessionGuardSource).toContain("WHERE consumed_at IS NULL AND superseded_at IS NULL");
    expect(supersessionGuardSource).toContain("NEW.superseded_at>=OLD.resend_after");
    expect(supersessionGuardSource).toContain("NEW.superseded_at<=datetime('now')");
    expect(supersessionGuardSource).toContain("c.superseded_at IS NULL");
    expect(deliveryFailureGuardSource).toContain("ADD COLUMN delivery_failed_at TEXT");
    expect(deliveryFailureGuardSource).toContain("AND delivery_failed_at IS NULL");
    expect(deliveryFailureGuardSource).toContain("NEW.delivery_failed_at<=datetime('now')");
    expect(deliveryFailureGuardSource).toContain("c.delivery_failed_at IS NULL");
    expect(claimSource).toContain("challenge.delivery_failed_at !== null");
    expect(claimSource).toContain("SET delivery_failed_at=datetime('now')");
    expect(d1SmokeSource).toContain("delivery_failed_at");
    expect(d1SmokeSource).toContain("OLD.expires_at>datetime('now')");
    expect(d1SmokeSource).toContain("superseded_at");
    expect(d1SmokeSource).toContain("NEW.consumed_at<OLD.expires_at");
    expect(d1SmokeSource).toContain("NEW.consumed_at<=datetime('now')");
    expect(requestTokenGuardSource).toContain("CREATE TABLE guest_order_claim_challenge_tokens");
    expect(requestTokenGuardSource).toContain("token_digest NOT GLOB '*[^0-9a-f]*'");
    expect(requestTokenGuardSource).toContain("trg_guest_order_claim_challenge_token_insert_guard");
    expect(requestTokenGuardSource).toContain("trg_guest_order_claim_challenge_token_no_update");
    expect(requestTokenGuardSource).toContain("trg_guest_order_claim_challenge_token_no_delete");
    expect(requestTokenGuardSource).toContain("c.delivery_failed_at IS NULL");
    expect(deliveryConfirmationGuardSource).toContain("ADD COLUMN delivery_confirmed_at TEXT");
    expect(legacyTokenCompatibilityGuardSource).toContain("DROP TRIGGER IF EXISTS trg_guest_order_claim_challenge_state");
    expect(legacyTokenCompatibilityGuardSource).toContain("guest_order_claim_challenge_tokens t");
    expect(legacyTokenCompatibilityGuardSource).toContain("OLD.delivery_confirmed_at IS NOT NULL OR EXISTS");
    const deliveryConfirmationColumnCheck = deliveryConfirmationGuardSource.slice(
      deliveryConfirmationGuardSource.indexOf("CHECK ("),
      deliveryConfirmationGuardSource.indexOf(");"),
    );
    expect(deliveryConfirmationColumnCheck).toContain("delivery_confirmed_at IS NULL");
    expect(deliveryConfirmationColumnCheck).toContain("OR delivery_confirmed_at >= created_at");
    expect(deliveryConfirmationColumnCheck).not.toContain("consumed_at");
    expect(deliveryConfirmationColumnCheck).not.toContain("superseded_at");
    expect(deliveryConfirmationGuardSource).toContain("c.delivery_confirmed_at IS NOT NULL");
    expect(deliveryConfirmationGuardSource).toContain("NEW.delivery_confirmed_at>=OLD.created_at");
    expect(deliveryConfirmationGuardSource).toContain("NEW.delivery_confirmed_at<=datetime('now')");
    expect(claimSource).toContain("messageAr:");
    expect(claimSource).toContain("messageEn:");
    expect(claimSource).toContain("Contact ownership was verified and the order was linked to your account.");
    expect(accountUiSource).toContain("t(result.messageAr, result.messageEn)");
    expect(d1SmokeSource).toContain("guest_order_claim_challenge_tokens");
  });

  test("SQLite guards prevent exhausted challenges from being consumed or claimed", () => {
    const db = new Database(":memory:");
    db.exec("PRAGMA foreign_keys = ON");
    db.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL);
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        merchant_id TEXT,
        customer_user_id TEXT REFERENCES users(id),
        customer_email TEXT,
        customer_phone TEXT NOT NULL
      );
      CREATE TABLE order_events (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        note TEXT NOT NULL,
        actor_user_id TEXT NOT NULL
      );
      CREATE TRIGGER trg_order_customer_identity_immutable
      BEFORE UPDATE OF customer_user_id ON orders
      WHEN NEW.customer_user_id IS NOT OLD.customer_user_id
      BEGIN SELECT RAISE(ABORT,'order customer identity is immutable'); END;
    `);
    db.exec(migrationSource);
    db.query("INSERT INTO users (id,role) VALUES ('merchant-1','merchant'),('customer-1','customer'),('customer-2','customer')").run();
    db.query("INSERT INTO orders (id,merchant_id,customer_user_id,customer_email,customer_phone) VALUES ('guest-order-1','merchant-1',NULL,'guest@example.invalid','+201000000000'),('guest-order-2','merchant-1',NULL,'other@example.invalid','+201000000001'),('guest-order-3','merchant-1',NULL,'expired@example.invalid','+201000000002'),('guest-order-4','merchant-1',NULL,'legacy@example.invalid','+201000000003'),('guest-order-5','merchant-1',NULL,'race@example.invalid','+201000000004')").run();

    const insertChallenge = db.query(`
      INSERT INTO guest_order_claim_challenges
        (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,expires_at,resend_after)
      VALUES (?,'guest-order-1','customer-1','email',?, ?,datetime('now','+10 minutes'),datetime('now','+60 seconds'))
    `);
    insertChallenge.run("challenge-1","a".repeat(64),"b".repeat(64));
    // A concurrent issuer must not consume the just-created winner before its
    // resend cooldown expires; the unique active-challenge index rejects the loser.
    db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE order_id='guest-order-1' AND consumed_at IS NULL AND resend_after<=datetime('now')").run();
    expect(db.query("SELECT consumed_at FROM guest_order_claim_challenges WHERE id='challenge-1'").get()).toEqual({ consumed_at: null });
    expect(() => insertChallenge.run("challenge-2","a".repeat(64),"c".repeat(64))).toThrow();
    expect(db.query("SELECT id,consumed_at FROM guest_order_claim_challenges WHERE order_id='guest-order-1'").get()).toEqual({ id: "challenge-1", consumed_at: null });
    expect(() => db.query(`
      INSERT INTO guest_order_claim_evidence
        (id,order_id,challenge_id,customer_user_id,contact_type,contact_digest)
      VALUES ('evidence-premature','guest-order-1','challenge-1','customer-1','email',?)
    `).run("a".repeat(64))).toThrow();

    db.query("UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id='challenge-1'").run();
    expect(() => db.query("UPDATE guest_order_claim_challenges SET attempts=0 WHERE id='challenge-1'").run()).toThrow();
    db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id='challenge-1'").run();
    db.query(`
      INSERT INTO guest_order_claim_evidence
        (id,order_id,challenge_id,customer_user_id,contact_type,contact_digest,verified_at)
      SELECT ?,c.order_id,c.id,?,c.contact_type,c.contact_digest,datetime('now')
      FROM guest_order_claim_challenges c
      JOIN orders o ON o.id=c.order_id
      WHERE c.id=? AND c.order_id=? AND c.requested_by_user_id=?
        AND c.consumed_at IS NOT NULL
        AND c.expires_at>=datetime('now')
        AND o.customer_user_id IS NULL
        AND changes()=1
    `).run("evidence-1","customer-1","challenge-1","guest-order-1","customer-1");
    expect(db.query("SELECT COUNT(*) AS count FROM guest_order_claim_evidence WHERE id='evidence-1'").get()).toEqual({ count: 1 });
    expect(() => db.query("UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id='challenge-1'").run()).toThrow();

    db.query("UPDATE orders SET customer_user_id='customer-1' WHERE id='guest-order-1'").run();
    expect(() => db.query("UPDATE orders SET customer_user_id='customer-2' WHERE id='guest-order-1'").run()).toThrow();
    expect(() => db.query("UPDATE guest_order_claim_evidence SET contact_digest=? WHERE id='evidence-1'").run("c".repeat(64))).toThrow();
    expect(() => db.query("DELETE FROM guest_order_claim_evidence WHERE id='evidence-1'").run()).toThrow();
    expect(() => db.query("DELETE FROM guest_order_claim_challenges WHERE id='challenge-1'").run()).toThrow();

    // Reproduce the 0347 defect before applying the forward 0348 repair:
    // a five-attempt challenge can be consumed, but the new evidence guard
    // must independently reject it after 0348 is installed.
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,expires_at,resend_after) VALUES ('challenge-exhausted-pre-guard','guest-order-2','customer-1','email',?, ?,datetime('now','+10 minutes'),datetime('now','+60 seconds'))")
      .run("d".repeat(64),"e".repeat(64));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      db.query("UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id='challenge-exhausted-pre-guard'").run();
    }
    db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id='challenge-exhausted-pre-guard'").run();
    db.exec(exhaustionGuardSource);
    expect(() => db.query(`
      INSERT INTO guest_order_claim_evidence
        (id,order_id,challenge_id,customer_user_id,contact_type,contact_digest)
      VALUES ('evidence-exhausted','guest-order-2','challenge-exhausted-pre-guard','customer-1','email',?)
    `).run("d".repeat(64))).toThrow();

    // After 0348, an exhausted challenge cannot be consumed either.
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,created_at,expires_at,resend_after) VALUES ('challenge-exhausted-post-guard','guest-order-2','customer-1','email',?, ?,datetime('now','-2 minutes'),datetime('now','+10 minutes'),datetime('now','-1 minute'))")
      .run("f".repeat(64),"a".repeat(64));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      db.query("UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id='challenge-exhausted-post-guard'").run();
    }
    expect(() => db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id='challenge-exhausted-post-guard'").run()).toThrow();
    expect(() => db.query(`
      INSERT INTO guest_order_claim_evidence
        (id,order_id,challenge_id,customer_user_id,contact_type,contact_digest)
      VALUES ('evidence-unconsumed-exhausted','guest-order-2','challenge-exhausted-post-guard','customer-1','email',?)
    `).run("f".repeat(64))).toThrow();

    // Migration 0350 also prevents direct database writes from consuming or
    // incrementing attempts on a challenge after its immutable expiry.
    db.exec(expiryGuardSource);
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,created_at,expires_at,resend_after) VALUES ('challenge-expired','guest-order-3','customer-1','email',?,?,datetime('now','-20 minutes'),datetime('now','-10 minutes'),datetime('now','-15 minutes'))")
      .run("9".repeat(64),"8".repeat(64));
    expect(() => db.query("UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id='challenge-expired'").run()).toThrow();
    expect(() => db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id='challenge-expired'").run()).toThrow();
    expect(db.query("SELECT attempts,consumed_at FROM guest_order_claim_challenges WHERE id='challenge-expired'").get())
      .toEqual({attempts:0,consumed_at:null});

    // 0354 gives terminal supersession its own append-only state, so expired
    // and exhausted challenges can release the unique active slot without
    // falsely becoming consumed or becoming eligible for evidence.
    db.exec(supersessionGuardSource);
    db.query("UPDATE guest_order_claim_challenges SET superseded_at=datetime('now') WHERE id='challenge-exhausted-post-guard'").run();
    db.query("UPDATE guest_order_claim_challenges SET superseded_at=datetime('now') WHERE id='challenge-expired'").run();
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,created_at,expires_at,resend_after) VALUES ('challenge-superseded-active','guest-order-3','customer-1','email',?, ?,datetime('now','-2 minutes'),datetime('now','+10 minutes'),datetime('now','-1 minute'))")
      .run("5".repeat(64),"6".repeat(64));
    db.query("UPDATE guest_order_claim_challenges SET superseded_at=datetime('now') WHERE id='challenge-superseded-active'").run();
    expect(db.query("SELECT consumed_at,superseded_at FROM guest_order_claim_challenges WHERE id='challenge-superseded-active'").get())
      .toMatchObject({ consumed_at: null, superseded_at: expect.any(String) });
    expect(() => db.query("UPDATE guest_order_claim_challenges SET superseded_at=NULL WHERE id='challenge-superseded-active'").run()).toThrow();
    expect(() => db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id='challenge-superseded-active'").run()).toThrow();
    expect(() => db.query("UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id='challenge-superseded-active'").run()).toThrow();
    expect(db.query("SELECT consumed_at,superseded_at FROM guest_order_claim_challenges WHERE id='challenge-exhausted-post-guard'").get())
      .toMatchObject({ consumed_at: null, superseded_at: expect.any(String) });
    expect(db.query("SELECT consumed_at,superseded_at FROM guest_order_claim_challenges WHERE id='challenge-expired'").get())
      .toMatchObject({ consumed_at: null, superseded_at: expect.any(String) });
    expect(() => db.query("UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id='challenge-exhausted-post-guard'").run()).toThrow();
    expect(() => db.query(`
      INSERT INTO guest_order_claim_evidence
        (id,order_id,challenge_id,customer_user_id,contact_type,contact_digest)
      VALUES ('evidence-superseded','guest-order-2','challenge-exhausted-post-guard','customer-1','email',?)
    `).run("f".repeat(64))).toThrow();
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,expires_at,resend_after) VALUES ('challenge-after-exhaustion','guest-order-2','customer-1','email',?, ?,datetime('now','+10 minutes'),datetime('now','+60 seconds'))")
      .run("1".repeat(64),"2".repeat(64));
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,expires_at,resend_after) VALUES ('challenge-after-expiry','guest-order-3','customer-1','email',?, ?,datetime('now','+10 minutes'),datetime('now','+60 seconds'))")
      .run("3".repeat(64),"4".repeat(64));
    expect(db.query("SELECT COUNT(*) AS count FROM guest_order_claim_challenges WHERE order_id='guest-order-2' AND consumed_at IS NULL AND superseded_at IS NULL").get())
      .toEqual({ count: 1 });
    expect(db.query("SELECT COUNT(*) AS count FROM guest_order_claim_challenges WHERE order_id='guest-order-3' AND consumed_at IS NULL AND superseded_at IS NULL").get())
      .toEqual({ count: 1 });

    // A provider failure terminates the challenge without falsely recording a
    // successful OTP consume, and immediately releases the active-order slot.
    db.exec(deliveryFailureGuardSource);
    db.query("UPDATE guest_order_claim_challenges SET delivery_failed_at=datetime('now') WHERE id='challenge-after-expiry'").run();
    expect(db.query("SELECT consumed_at,superseded_at,delivery_failed_at FROM guest_order_claim_challenges WHERE id='challenge-after-expiry'").get())
      .toMatchObject({ consumed_at: null, superseded_at: null, delivery_failed_at: expect.any(String) });
    expect(() => db.query("UPDATE guest_order_claim_challenges SET delivery_failed_at=NULL WHERE id='challenge-after-expiry'").run()).toThrow();
    expect(() => db.query("UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id='challenge-after-expiry'").run()).toThrow();
    expect(() => db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id='challenge-after-expiry'").run()).toThrow();
    expect(() => db.query(`
      INSERT INTO guest_order_claim_evidence
        (id,order_id,challenge_id,customer_user_id,contact_type,contact_digest)
      VALUES ('evidence-delivery-failed','guest-order-3','challenge-after-expiry','customer-1','email',?)
    `).run("3".repeat(64))).toThrow();
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,expires_at,resend_after) VALUES ('challenge-after-delivery-failure','guest-order-3','customer-1','email',?, ?,datetime('now','+10 minutes'),datetime('now','+60 seconds'))")
      .run("7".repeat(64),"8".repeat(64));
    expect(db.query("SELECT COUNT(*) AS count FROM guest_order_claim_challenges WHERE order_id='guest-order-3' AND consumed_at IS NULL AND superseded_at IS NULL AND delivery_failed_at IS NULL").get())
      .toEqual({ count: 1 });

    // 0356 replaces the externally visible primary-key handle with fresh,
    // append-only per-request tokens that never reveal stable challenge IDs.
    db.exec(requestTokenGuardSource);
    // This challenge and opaque token predate 0357's delivery-confirmation marker.
    // The forward compatibility guard must preserve this already-issued token.
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,expires_at,resend_after) VALUES ('challenge-legacy-token','guest-order-4','customer-1','email',?, ?,datetime('now','+10 minutes'),datetime('now','+60 seconds'))")
      .run("9".repeat(64),"8".repeat(64));
    db.query("INSERT INTO guest_order_claim_challenge_tokens (token_digest,order_id,challenge_id,requested_by_user_id) VALUES (?,?,?,?)")
      .run("7".repeat(64),"guest-order-4","challenge-legacy-token","customer-1");
    db.exec(deliveryConfirmationGuardSource);
    db.exec(legacyTokenCompatibilityGuardSource);
    db.query("UPDATE guest_order_claim_challenges SET delivery_confirmed_at=datetime('now') WHERE id='challenge-after-delivery-failure'").run();
    // Release the existing active slot before constructing the undelivered challenge.
    db.query("UPDATE guest_order_claim_challenges SET delivery_failed_at=datetime('now') WHERE id='challenge-after-exhaustion'").run();
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,created_at,expires_at,resend_after) VALUES ('challenge-undelivered','guest-order-2','customer-1','email',?, ?,datetime('now','-2 minutes'),datetime('now','+10 minutes'),datetime('now','-1 minute'))")
      .run("c".repeat(64),"d".repeat(64));
    const insertToken = db.query("INSERT INTO guest_order_claim_challenge_tokens (token_digest,order_id,challenge_id,requested_by_user_id) VALUES (?,?,?,?)");
    insertToken.run("a".repeat(64), "guest-order-3", "challenge-after-delivery-failure", "customer-1");
    insertToken.run("b".repeat(64), "guest-order-3", "challenge-after-delivery-failure", "customer-1");
    expect(db.query("SELECT COUNT(*) AS count FROM guest_order_claim_challenge_tokens WHERE challenge_id='challenge-after-delivery-failure'").get())
      .toEqual({ count: 2 });
    expect(db.query("SELECT c.id FROM guest_order_claim_challenges c JOIN guest_order_claim_challenge_tokens t ON t.challenge_id=c.id AND t.order_id=c.order_id WHERE t.token_digest=? AND t.order_id=? AND t.requested_by_user_id=?").get("a".repeat(64), "guest-order-3", "customer-1"))
      .toEqual({ id: "challenge-after-delivery-failure" });
    expect(db.query("SELECT c.id FROM guest_order_claim_challenges c JOIN guest_order_claim_challenge_tokens t ON t.challenge_id=c.id AND t.order_id=c.order_id WHERE t.token_digest=? AND t.order_id=? AND t.requested_by_user_id=?").get("f".repeat(64), "guest-order-3", "customer-1"))
      .toBeNull();
    expect(db.query("SELECT c.id FROM guest_order_claim_challenges c JOIN guest_order_claim_challenge_tokens t ON t.challenge_id=c.id AND t.order_id=c.order_id WHERE t.token_digest=? AND t.order_id=? AND t.requested_by_user_id=?").get("a".repeat(64), "guest-order-2", "customer-1"))
      .toBeNull();
    expect(db.query("SELECT c.id FROM guest_order_claim_challenges c JOIN guest_order_claim_challenge_tokens t ON t.challenge_id=c.id AND t.order_id=c.order_id WHERE t.token_digest=? AND t.order_id=? AND t.requested_by_user_id=?").get("a".repeat(64), "guest-order-3", "customer-2"))
      .toBeNull();
    expect(() => insertToken.run("c".repeat(64), "guest-order-3", "challenge-after-expiry", "customer-1")).toThrow();
    expect(() => insertToken.run("d".repeat(64), "guest-order-3", "challenge-superseded-active", "customer-1")).toThrow();
    expect(() => insertToken.run("e".repeat(64), "guest-order-3", "challenge-after-delivery-failure", "customer-2")).toThrow();
    expect(() => insertToken.run("f".repeat(64), "guest-order-2", "challenge-undelivered", "customer-1")).toThrow();
    expect(() => insertToken.run("G".repeat(64), "guest-order-3", "challenge-after-delivery-failure", "customer-1")).toThrow();
    expect(() => db.query("UPDATE guest_order_claim_challenge_tokens SET token_digest=? WHERE token_digest=?").run("e".repeat(64), "a".repeat(64))).toThrow();
    expect(() => db.query("DELETE FROM guest_order_claim_challenge_tokens WHERE token_digest=?").run("a".repeat(64))).toThrow();

    // A token issued before 0357 must still be able to complete verification.
    db.query("UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id='challenge-legacy-token'").run();
    db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id='challenge-legacy-token'").run();
    db.query("INSERT INTO guest_order_claim_evidence (id,order_id,challenge_id,customer_user_id,contact_type,contact_digest,verified_at) VALUES ('evidence-legacy-token','guest-order-4','challenge-legacy-token','customer-1','email',?,datetime('now'))")
      .run("9".repeat(64));
    db.query("UPDATE orders SET customer_user_id='customer-1' WHERE id='guest-order-4'").run();
    expect(db.query("SELECT customer_user_id FROM orders WHERE id='guest-order-4'").get()).toEqual({ customer_user_id: "customer-1" });

    // A confirmed challenge must remain consumable and supersedable. The table CHECK
    // must not contradict the state trigger's permitted terminal transitions.
    db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id='challenge-after-delivery-failure'").run();
    expect(db.query("SELECT consumed_at,delivery_confirmed_at FROM guest_order_claim_challenges WHERE id='challenge-after-delivery-failure'").get())
      .toMatchObject({ consumed_at: expect.any(String), delivery_confirmed_at: expect.any(String) });
    db.query("UPDATE guest_order_claim_challenges SET delivery_confirmed_at=datetime('now') WHERE id='challenge-undelivered'").run();
    db.query("UPDATE guest_order_claim_challenges SET superseded_at=datetime('now') WHERE id='challenge-undelivered'").run();
    expect(db.query("SELECT superseded_at,delivery_confirmed_at FROM guest_order_claim_challenges WHERE id='challenge-undelivered'").get())
      .toMatchObject({ superseded_at: expect.any(String), delivery_confirmed_at: expect.any(String) });

    // A post-0357 challenge without a provider confirmation or legacy token
    // must not gain verification rights through the compatibility exception.
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,expires_at,resend_after) VALUES ('challenge-unconfirmed-no-token','guest-order-2','customer-1','email',?, ?,datetime('now','+10 minutes'),datetime('now','+60 seconds'))")
      .run("4".repeat(64),"5".repeat(64));
    expect(() => db.query("UPDATE guest_order_claim_challenges SET attempts=attempts+1 WHERE id='challenge-unconfirmed-no-token'").run()).toThrow();
    expect(() => db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id='challenge-unconfirmed-no-token'").run()).toThrow();

    // Simulate a competing claim winning after this request's pre-read. The
    // final rollback sentinel must undo challenge consumption if the order
    // identity is no longer available for this exact evidence-backed link.
    db.query("INSERT INTO guest_order_claim_challenges (id,order_id,requested_by_user_id,contact_type,contact_digest,challenge_digest,expires_at,resend_after) VALUES ('challenge-race-loser','guest-order-5','customer-1','email',?, ?,datetime('now','+10 minutes'),datetime('now','+60 seconds'))")
      .run("6".repeat(64),"7".repeat(64));
    db.query("UPDATE guest_order_claim_challenges SET delivery_confirmed_at=datetime('now') WHERE id='challenge-race-loser'").run();
    db.query("INSERT INTO guest_order_claim_challenge_tokens (token_digest,order_id,challenge_id,requested_by_user_id) VALUES (?,?,?,?)")
      .run("6".repeat(64),"guest-order-5","challenge-race-loser","customer-1");
    db.exec("DROP TRIGGER trg_order_customer_identity_immutable");
    db.query("UPDATE orders SET customer_user_id='customer-2' WHERE id='guest-order-5'").run();
    const failedClaimBatch = db.transaction(() => {
      db.query("UPDATE guest_order_claim_challenges SET consumed_at=datetime('now') WHERE id='challenge-race-loser' AND consumed_at IS NULL").run();
      db.query("INSERT INTO guest_order_claim_evidence (id,order_id,challenge_id,customer_user_id,contact_type,contact_digest,verified_at) SELECT ?,c.order_id,c.id,?,c.contact_type,c.contact_digest,datetime('now') FROM guest_order_claim_challenges c JOIN orders o ON o.id=c.order_id WHERE c.id='challenge-race-loser' AND c.consumed_at IS NOT NULL AND o.customer_user_id IS NULL AND changes()=1")
        .run("evidence-race-loser","customer-1");
      db.query("UPDATE orders SET customer_user_id='customer-1' WHERE id='guest-order-5' AND customer_user_id IS NULL AND EXISTS (SELECT 1 FROM guest_order_claim_evidence e WHERE e.order_id=orders.id AND e.challenge_id='challenge-race-loser')").run();
      db.query("INSERT INTO order_events (id,order_id,event_type,note,actor_user_id) SELECT 'guest-claim-guard-race',NULL,'guest_claim_guard','', 'customer-1' WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN guest_order_claim_evidence e ON e.order_id=o.id AND e.challenge_id='challenge-race-loser' AND e.customer_user_id='customer-1' WHERE o.id='guest-order-5' AND o.customer_user_id='customer-1')").run();
    });
    expect(() => failedClaimBatch()).toThrow();
    expect(db.query("SELECT consumed_at FROM guest_order_claim_challenges WHERE id='challenge-race-loser'").get()).toEqual({ consumed_at: null });
    expect(db.query("SELECT COUNT(*) AS count FROM guest_order_claim_evidence WHERE challenge_id='challenge-race-loser'").get()).toEqual({ count: 0 });
    expect(db.query("SELECT customer_user_id FROM orders WHERE id='guest-order-5'").get()).toEqual({ customer_user_id: "customer-2" });

    expect(db.query("SELECT customer_user_id FROM orders WHERE id='guest-order-1'").get()).toEqual({ customer_user_id: "customer-1" });
    expect(db.query("SELECT customer_user_id FROM orders WHERE id='guest-order-2'").get()).toEqual({ customer_user_id: null });
    db.close();
  });

  test("customer account exposes the guest claim request and verification flow without contact-value input", () => {
    expect(accountUiSource).toContain("requestGuestOrderClaim");
    expect(accountUiSource).toContain("verifyGuestOrderClaim");
    expect(accountUiSource).toContain("The order was linked, but order history could not be refreshed.");
    expect(accountUiSource).toContain("guestClaimOrderId");
    expect(accountUiSource).toContain("guestClaimContactType");
    expect(accountUiSource).toContain("guestClaimRequestToken");
    expect(accountUiSource).toContain("setGuestClaimRequestToken(result.requestToken ?? \"\")");
    expect(accountUiSource).toContain("guestClaimCode");
    expect(accountUiSource).not.toContain("setGuestClaimEmail");
    expect(accountUiSource).toContain("Boolean(guestClaimRequestToken)");
  });

  test("guest fulfillment remains blocked until the customer identity has been claimed", () => {
    expect(fulfillmentSource).toContain("if (!order.customer_user_id)");
  });
});
