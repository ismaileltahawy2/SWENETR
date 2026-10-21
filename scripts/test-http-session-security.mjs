import { execFileSync, spawn } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { toJSONAsync } from "seroval";

const root = process.cwd();
const config = resolve(root, "wrangler.http-test.jsonc");
const testDatabaseId = "00000000-0000-0000-0000-000000000001";
const dbName = "swenetr-http-entry-test";
const persistDir = mkdtempSync(join(tmpdir(), "swenetr-http-auth-"));
const sqlFile = join(persistDir, "seed.sql");
const workerLog = join(persistDir, "worker.log");
let worker;
let workerLogFd;

function run(args) {
  return execFileSync("bunx", ["wrangler", ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  });
}
function findRpcId(functionName) {
  const files = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) files.push(full);
    }
  }
  walk(join(root, "dist/server"));
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const marker = 'name: "' + functionName + '"';
    let cursor = 0;
    while ((cursor = source.indexOf(marker, cursor)) !== -1) {
      const registrationStart = source.lastIndexOf("createServerRpc(", cursor);
      const nextRegistrationStart = source.indexOf("createServerRpc(", cursor + marker.length);
      const registration = registrationStart >= 0
        ? source.slice(registrationStart, nextRegistrationStart >= 0 ? nextRegistrationStart : cursor + marker.length + 1200)
        : "";
      if (registration.includes(marker)) {
        const id = registration.match(/id: "([a-f0-9]{64})"/)?.[1];
        if (id) return id;
      }
      cursor += marker.length;
    }
  }
  throw new Error("Could not derive the built server-function ID for " + functionName);
}
function querySessionCount(sessionId) {
  if (!/^http-session-[a-z0-9-]+$/.test(sessionId)) throw new Error("Refusing unexpected session fixture identifier.");
  return run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--command", "SELECT COUNT(*) AS sessions FROM sessions WHERE id='" + sessionId + "'"]);
}
function queryState(orderId = "http-order-1", productId = "http-product-1") {
  if (!/^http-[a-z0-9-]+$/.test(orderId) || !/^http-[a-z0-9-]+$/.test(productId)) {
    throw new Error("Refusing unexpected test fixture identifiers.");
  }
  return run([
    "d1", "execute", dbName, "--local", "--persist-to", persistDir,
    "--config", config, "--command",
    "SELECT COALESCE((SELECT stock FROM products WHERE id='" + productId + "'),-999) || '|' || COALESCE((SELECT status FROM orders WHERE id='" + orderId + "'),'missing-order') || '|' || (SELECT COUNT(*) FROM order_events WHERE order_id='" + orderId + "') || '|' || (SELECT COUNT(*) FROM commission_allocations WHERE order_id='" + orderId + "') AS state",
  ]);
}

try {
  const configText = readFileSync(config, "utf8");
  if (!configText.includes('"database_id": "' + testDatabaseId + '"')) {
    throw new Error("Refusing to run: Wrangler HTTP test config does not contain the dummy D1 database ID.");
  }
  if (!readFileSync(join(root, "dist/server/index.js"), "utf8")) {
    throw new Error("Missing built Worker entry. Run build:cloudflare first.");
  }

  for (const name of readdirSync(join(root, "migrations")).filter((name) => /^\d{4}_.*\.sql$/.test(name)).sort()) {
    const migrationPath = join(root, "migrations", name);
    const migrationSql = readFileSync(migrationPath, "utf8");
    // Strip SQL line/block comments before checking; a commented example must not count as a migration statement.
    const executableSql = migrationSql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "").trim();
    if (!/\b(?:CREATE|ALTER|INSERT|UPDATE|DELETE|DROP|PRAGMA|WITH|REPLACE)\b/i.test(executableSql)) continue;
    run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--file", migrationPath]);
  }

  writeFileSync(sqlFile, `
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('http-merchant-a','HTTP Test Merchant A','http-merchant-a@example.invalid','not-used','not-used','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('http-merchant-b','HTTP Test Merchant B','http-merchant-b@example.invalid','not-used','not-used','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('http-customer-a','HTTP Test Customer','http-customer-a@example.invalid','not-used','not-used','customer');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('http-referrer-merchant','HTTP Referrer Merchant','http-referrer-merchant@example.invalid','not-used','not-used','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('http-referrer-supplier','HTTP Referrer Supplier','http-referrer-supplier@example.invalid','not-used','not-used','supplier');
UPDATE users SET referral_code='SWN-HTTP-REFERRER' WHERE id='http-customer-a';
UPDATE users SET referral_code='SWN-HTTP-MERCHANT-REFERRER' WHERE id='http-referrer-merchant';
UPDATE users SET referral_code='SWN-HTTP-SUPPLIER-REFERRER' WHERE id='http-referrer-supplier';
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-referral-valid','http-merchant-a','Referral valid fixture','','Test',1250,'EGP',6,'active');
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-referral-invalid','http-merchant-a','Referral invalid fixture','','Test',1250,'EGP',6,'active');
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-referral-none','http-merchant-a','Referral absent fixture','','Test',1250,'EGP',6,'active');
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-referral-merchant-owner','http-merchant-a','Merchant referrer fixture','','Test',1250,'EGP',6,'active');
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-referral-supplier-owner','http-merchant-a','Supplier referrer fixture','','Test',1250,'EGP',6,'active');
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-insert-failure','http-merchant-a','Forced insert failure fixture','','Test',1250,'EGP',6,'active');
CREATE TRIGGER http_force_order_insert_failure
BEFORE INSERT ON orders
WHEN NEW.product_id = 'http-product-insert-failure'
BEGIN
  SELECT RAISE(ABORT, 'forced checkout insert failure');
END;
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('http-session-merchant-a','http-merchant-a',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('http-session-merchant-b','http-merchant-b',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('http-session-customer-a','http-customer-a',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('http-session-expired','http-merchant-a',datetime('now','-1 minute'));
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-1','http-merchant-a','HTTP Auth Test Product A','','Test',1000,'EGP',5,'active');
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-2','http-merchant-b','HTTP Auth Test Product B','','Test',1000,'EGP',7,'active');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,commission_status)
VALUES ('http-order-1','http-product-1','http-merchant-a','Test Customer','01000000000','Test address',1,1000,1000,'EGP','pending','not_applicable');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,commission_status)
VALUES ('http-order-2','http-product-2','http-merchant-b','Test Customer','01000000000','Test address',1,1000,1000,'EGP','pending','not_applicable');
-- Ledger-trigger fixtures use separate accepted orders so they cannot mutate the HTTP authorization fixtures.
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,commission_status)
VALUES ('ledger-test-order-a','http-product-1','http-merchant-a','Ledger Test','01000000000','Ledger test address',1,1000,1000,'EGP','accepted','not_applicable');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,commission_status)
VALUES ('ledger-test-order-b','http-product-2','http-merchant-b','Ledger Test','01000000000','Ledger test address',1,1000,1000,'EGP','accepted','not_applicable');
-- Seed terminal-transition fixtures before starting Wrangler; avoid D1 CLI writes while the Worker is serving requests.
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('http-session-race-merchant-a','http-merchant-a',datetime('now','+1 day'));
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-fulfill-alone','http-merchant-a','Isolated fulfillment fixture','','Test',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-cancel-alone','http-merchant-a','Isolated cancellation fixture','','Test',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-terminal-race','http-merchant-a','Terminal race fixture','','Test',1000,'EGP',4,'active');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,commission_status)
VALUES ('http-order-fulfill-alone','http-product-fulfill-alone','http-merchant-a','Control Buyer','01000000000','Isolated control address',1,1000,1000,'EGP','accepted','not_applicable');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,commission_status)
VALUES ('http-order-cancel-alone','http-product-cancel-alone','http-merchant-a','Control Buyer','01000000000','Isolated control address',1,1000,1000,'EGP','accepted','not_applicable');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,commission_status)
VALUES ('http-order-terminal-race','http-product-terminal-race','http-merchant-a','Race Buyer','01000000000','Isolated race test address',1,1000,1000,'EGP','accepted','not_applicable');
`);

  run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--file", sqlFile]);

  // Database-level regression tests for reversal allocation/mechanism binding.
  // These run after every migration has been applied to disposable local D1 and before the Worker starts.
  run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--command", `
    -- Commission allocations are guarded by a database trigger requiring accepted orders.
    INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status)
    VALUES ('ledger-test-allocation-a','ledger-test-order-a','ledger-test-commission-a','EGP',1000,10,5,4,1,NULL,'pending');
    INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status)
    VALUES ('ledger-test-allocation-b','ledger-test-order-b','ledger-test-commission-b','EGP',1000,10,5,4,1,NULL,'pending');
    INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key)
    VALUES ('ledger-test-earning-a','ledger-test-allocation-a','http-customer-a','generation_tree','earning','100000000','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','ledger-test-earning-key-a');
    INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key)
    VALUES ('ledger-test-earning-b','ledger-test-allocation-b','http-customer-a','generation_tree','earning','100000000','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','ledger-test-earning-key-b');
    INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key)
    VALUES ('ledger-test-earning-c','ledger-test-allocation-a','http-customer-a','merchant_reroute','earning','100000000','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','ledger-test-earning-key-c');
    INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id)
    VALUES ('ledger-test-valid-reversal','ledger-test-allocation-a','http-customer-a','generation_tree','reversal','100000000','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','ledger-test-valid-reversal-key','ledger-test-earning-a');
  `]);
  const expectedLedgerRejections = [
    {
      label: "LEDGER-REVERSAL-ALLOCATION-MISMATCH",
      sql: "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES ('ledger-test-bad-allocation','ledger-test-allocation-b','http-customer-a','generation_tree','reversal','100000000','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','ledger-test-bad-allocation-key','ledger-test-earning-a')",
    },
    {
      label: "LEDGER-REVERSAL-MECHANISM-MISMATCH",
      sql: "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES ('ledger-test-bad-mechanism','ledger-test-allocation-b','http-customer-a','merchant_reroute','reversal','100000000','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','ledger-test-bad-mechanism-key','ledger-test-earning-b')",
    },
    {
      label: "LEDGER-REVERSAL-OVER-ORIGINAL-AMOUNT",
      sql: "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES ('ledger-test-over-original-reversal','ledger-test-allocation-a','http-customer-a','merchant_reroute','reversal','100000001','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','ledger-test-over-original-reversal-key','ledger-test-earning-c')",
    },
    {
      label: "LEDGER-REVERSAL-DUPLICATE-IDEMPOTENCY-KEY",
      sql: "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES ('ledger-test-duplicate-reversal','ledger-test-allocation-a','http-customer-a','generation_tree','reversal','100000000','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','ledger-test-valid-reversal-key','ledger-test-earning-a')",
    },
  ];
  for (const testCase of expectedLedgerRejections) {
    let rejected = false;
    try {
      run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--command", testCase.sql]);
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error(testCase.label + " unexpectedly succeeded against migrated local D1.");
    console.log(testCase.label + " passed: database trigger rejected the invalid reversal.");
  }
  // Partial reversal is intentionally valid when it does not exceed the original earning.
  run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--command",
    "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES ('ledger-test-valid-partial-reversal','ledger-test-allocation-a','http-customer-a','merchant_reroute','reversal','50000000','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','ledger-test-valid-partial-reversal-key','ledger-test-earning-c')"]);
  console.log("LEDGER-REVERSAL-PARTIAL-VALID passed: a partial reversal not exceeding its earning was accepted.");

  const ledgerRows = run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--command",
    "SELECT COUNT(*) AS entries FROM beneficiary_ledger_entries WHERE id LIKE 'ledger-test-%'"]);
  if (!ledgerRows.includes("5")) throw new Error("Ledger reversal regression fixture changed after rejected inserts and valid partial reversal; expected 5 valid entries. D1: " + ledgerRows);
  console.log("LEDGER-REVERSAL-VALID passed: full and partial matching reversals were accepted; invalid attempts left the ledger unchanged.");

  const id = findRpcId("updateOrderStatus");
  workerLogFd = openSync(workerLog, "a");
  worker = spawn("bunx", [
    "wrangler", "dev", "--local", "--persist-to", persistDir, "--config", config,
    "--ip", "127.0.0.1", "--port", "8802", "--log-level", "info",
  ], { cwd: root, env: { ...process.env, WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", workerLogFd, workerLogFd] });

  let ready = false;
  for (let attempt = 0; attempt < 45; attempt++) {
    if (worker.exitCode !== null) break;
    try {
      const response = await fetch("http://127.0.0.1:8802/");
      if (response.status === 200) { ready = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (!ready) throw new Error("Local Worker did not become ready. Logs: " + readFileSync(workerLog, "utf8"));

  const attempts = [
    { label: "HTTP-AUTH-01 no session cookie", cookie: undefined, expectedMessage: "سجّل الدخول بحساب تاجر أولًا." },
    { label: "HTTP-AUTH-02 unknown session cookie", cookie: "swenetr_session=invalid-session-token", expectedMessage: "سجّل الدخول بحساب تاجر أولًا." },
    { label: "HTTP-AUTH-02b expired session cookie", cookie: "swenetr_session=http-session-expired", expectedMessage: "سجّل الدخول بحساب تاجر أولًا." },
    { label: "HTTP-AUTH-03 authenticated customer attempts merchant mutation", cookie: "swenetr_session=http-session-customer-a", orderId: "http-order-1", productId: "http-product-1" },
    { label: "HTTP-AUTH-04 Merchant B attempts to update Merchant A order", cookie: "swenetr_session=http-session-merchant-b", orderId: "http-order-1", productId: "http-product-1" },
    { label: "HTTP-AUTH-05 Merchant A updates own pending order", cookie: "swenetr_session=http-session-merchant-a", orderId: "http-order-1", productId: "http-product-1", expectedSuccess: true },
    { label: "HTTP-AUTH-06 replay owner acceptance", cookie: "swenetr_session=http-session-merchant-a", orderId: "http-order-1", productId: "http-product-1", expectedState: "5|accepted|1|0" },
  ];
  for (const attempt of attempts) {
    const orderId = attempt.orderId ?? "http-order-1";
    const productId = attempt.productId ?? "http-product-1";
    const payload = await toJSONAsync({ data: { orderId, status: "accepted" } });
    const headers = { "content-type": "application/json", "x-tsr-serverFn": "true", "accept": "application/json", "origin": "http://127.0.0.1:8802", "referer": "http://127.0.0.1:8802/" };
    if (attempt.cookie) headers.cookie = attempt.cookie;
    const response = await fetch("http://127.0.0.1:8802/_serverFn/" + id, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const responseText = await response.text();
    if (response.status >= 500) throw new Error(attempt.label + " returned HTTP " + response.status + ": " + responseText);
    let wire;
    try { wire = JSON.parse(responseText); }
    catch (error) { throw new Error("Could not parse actual server-function response for " + attempt.label + " (HTTP " + response.status + "): " + responseText.slice(0, 500)); }
    // TanStack's HTTP transport returns a Seroval wire graph, not a plain JSON result.
    // Verify the serialized result shape and the explicit server-side denial message.
    const resultKeys = wire?.p?.v?.[0]?.p?.k;
    const resultValues = wire?.p?.v?.[0]?.p?.v;
    const okIndex = Array.isArray(resultKeys) ? resultKeys.indexOf("ok") : -1;
    const okValue = okIndex >= 0 && Array.isArray(resultValues) ? resultValues[okIndex] : undefined;
    const acceptedResult = attempt.expectedSuccess === true && okValue?.t === 2 && okValue?.s === 2;
    const deniedResult = attempt.expectedSuccess !== true && okValue?.t === 2 && okValue?.s === 3
      && (!attempt.expectedMessage || responseText.includes(attempt.expectedMessage));
    if (!acceptedResult && !deniedResult) {
      throw new Error("Unexpected server-function result for " + attempt.label + "; response was: " + responseText.slice(0, 500));
    }

    const stateOutput = queryState(orderId, productId);
    const expectedState = attempt.expectedState ?? (attempt.expectedSuccess
      ? "5|accepted|1|0"
      : productId === "http-product-2" ? "7|pending|0|0" : "5|pending|0|0");
    if (!stateOutput.includes(expectedState)) {
      throw new Error(attempt.label + " produced unexpected persisted state. Expected " + expectedState + "; D1 output: " + stateOutput);
    }
    console.log(attempt.label + " passed: " + (attempt.expectedSuccess ? "owner mutation accepted exactly once." : "mutation denied and persisted state unchanged."));
  }
  console.log("HTTP-AUTH-01 through HTTP-AUTH-06 passed: unauthorized/expired/replayed attempts preserved state; owner acceptance created exactly one event without changing stock or creating commission allocations.");

  // Exercise logout through the actual HTTP server-function transport, then prove the same cookie is unusable.
  const logoutId = findRpcId("logoutAccount");
  const logoutPayload = await toJSONAsync({ data: {} });
  const logoutResponse = await fetch("http://127.0.0.1:8802/_serverFn/" + logoutId, {
    method: "POST",
    headers: { "content-type": "application/json", "x-tsr-serverFn": "true", "accept": "application/json", "origin": "http://127.0.0.1:8802", "referer": "http://127.0.0.1:8802/", "cookie": "swenetr_session=http-session-merchant-a" },
    body: JSON.stringify(logoutPayload),
  });
  const logoutText = await logoutResponse.text();
  if (logoutResponse.status >= 500) throw new Error("HTTP-SESSION-07 logout failed with HTTP " + logoutResponse.status + ": " + logoutText.slice(0, 500));
  if (!querySessionCount("http-session-merchant-a").includes("0")) throw new Error("HTTP-SESSION-07 logout did not remove the persisted session.");
  const replayPayload = await toJSONAsync({ data: { orderId: "http-order-1", status: "fulfilled" } });
  const replayResponse = await fetch("http://127.0.0.1:8802/_serverFn/" + id, {
    method: "POST",
    headers: { "content-type": "application/json", "x-tsr-serverFn": "true", "accept": "application/json", "origin": "http://127.0.0.1:8802", "referer": "http://127.0.0.1:8802/", "cookie": "swenetr_session=http-session-merchant-a" },
    body: JSON.stringify(replayPayload),
  });
  const replayText = await replayResponse.text();
  let replayWire;
  try { replayWire = JSON.parse(replayText); } catch { throw new Error("HTTP-SESSION-07 could not parse post-logout replay response: " + replayText.slice(0, 500)); }
  const replayKeys = replayWire?.p?.v?.[0]?.p?.k;
  const replayValues = replayWire?.p?.v?.[0]?.p?.v;
  const replayOkIndex = Array.isArray(replayKeys) ? replayKeys.indexOf("ok") : -1;
  const replayOk = replayOkIndex >= 0 && Array.isArray(replayValues) ? replayValues[replayOkIndex] : undefined;
  if (replayResponse.status >= 500 || replayOk?.t !== 2 || replayOk?.s !== 3) throw new Error("HTTP-SESSION-07 stale cookie was not rejected after logout: " + replayText.slice(0, 500));
  if (!queryState("http-order-1", "http-product-1").includes("5|accepted|1|0")) throw new Error("HTTP-SESSION-07 stale cookie changed order/stock/event/allocation state.");
  console.log("HTTP-SESSION-07 passed: logout removed the session and replaying the old cookie was denied without changing commerce state.");

  // Exercise two simultaneous real HTTP checkout requests against only disposable local D1.
  const checkoutProductId = "http-product-checkout-race";
  run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--command",
    "INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status) VALUES ('" + checkoutProductId + "','http-merchant-a','Checkout race fixture','','Test',1000,'EGP',5,'active')"]);
  const placeOrderId = findRpcId("placeOrder");
  const checkoutPayload = await toJSONAsync({ data: {
    productId: checkoutProductId, customerName: "Race Test Buyer", phone: "01000000000",
    address: "Isolated concurrency test address", quantity: 4, referralCode: ""
  }});
  const checkoutHeaders = {
    "content-type": "application/json", "x-tsr-serverFn": "true", "accept": "application/json",
    "origin": "http://127.0.0.1:8802", "referer": "http://127.0.0.1:8802/",
    "cf-connecting-ip": "198.51.100.77"
  };
  const checkoutResponses = await Promise.all([1, 2].map(() => fetch("http://127.0.0.1:8802/_serverFn/" + placeOrderId, {
    method: "POST", headers: checkoutHeaders, body: JSON.stringify(checkoutPayload)
  })));
  const checkoutBodies = await Promise.all(checkoutResponses.map((response) => response.text()));
  const checkoutOutcomes = checkoutBodies.map((body, index) => {
    if (checkoutResponses[index].status >= 500) throw new Error("HTTP-CHECKOUT-08 request " + index + " returned HTTP " + checkoutResponses[index].status + ": " + body.slice(0, 500));
    let graph;
    try { graph = JSON.parse(body); } catch { throw new Error("HTTP-CHECKOUT-08 invalid wire response: " + body.slice(0, 500)); }
    const keys = graph?.p?.v?.[0]?.p?.k;
    const values = graph?.p?.v?.[0]?.p?.v;
    const okIndex = Array.isArray(keys) ? keys.indexOf("ok") : -1;
    const value = okIndex >= 0 && Array.isArray(values) ? values[okIndex] : undefined;
    if (value?.t !== 2 || ![2, 3].includes(value?.s)) throw new Error("HTTP-CHECKOUT-08 unexpected result graph: " + body.slice(0, 500));
    return value.s === 2;
  });
  const checkoutState = run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--command",
    "SELECT (SELECT stock FROM products WHERE id='" + checkoutProductId + "') || '|' || (SELECT COUNT(*) FROM orders WHERE product_id='" + checkoutProductId + "') || '|' || (SELECT COALESCE(SUM(quantity),0) FROM orders WHERE product_id='" + checkoutProductId + "') || '|' || (SELECT COUNT(*) FROM order_events WHERE order_id IN (SELECT id FROM orders WHERE product_id='" + checkoutProductId + "')) AS state"]);
  const successCount = checkoutOutcomes.filter(Boolean).length;
  if (successCount !== 1 || !checkoutState.includes("1|1|4|1")) {
    throw new Error("HTTP-CHECKOUT-08 concurrency invariant failed: expected one successful order, stock 1, total reserved quantity 4, and one event. Results=" + JSON.stringify(checkoutOutcomes) + "; D1=" + checkoutState);
  }
  console.log("HTTP-CHECKOUT-08 passed: concurrent checkout reserved only available stock and created exactly one order/event.");



  // Exercise order-level referral attribution through the actual built HTTP server-function and disposable D1.
  // Fixtures are pre-seeded above so no D1 CLI writes occur while the Worker is serving requests.
  const referralCases = [
    { label: "HTTP-REFERRAL-VALID", productId: "http-product-referral-valid", code: "  swn-http-referrer  ", expectedSuccess: true, expectedStock: 5, expectedOrders: 1, expectedEvents: 1, expectedOwner: "http-customer-a", expectedCode: "SWN-HTTP-REFERRER" },
    { label: "HTTP-REFERRAL-INVALID", productId: "http-product-referral-invalid", code: "SWN-DOES-NOT-EXIST", expectedSuccess: false, expectedStock: 6, expectedOrders: 0, expectedEvents: 0, expectedOwner: "", expectedCode: "" },
    { label: "HTTP-REFERRAL-ABSENT", productId: "http-product-referral-none", code: "", expectedSuccess: true, expectedStock: 5, expectedOrders: 1, expectedEvents: 1, expectedOwner: "", expectedCode: "" },
    { label: "HTTP-REFERRAL-MERCHANT-OWNER", productId: "http-product-referral-merchant-owner", code: "swn-http-merchant-referrer", expectedSuccess: true, expectedStock: 5, expectedOrders: 1, expectedEvents: 1, expectedOwner: "http-referrer-merchant", expectedCode: "SWN-HTTP-MERCHANT-REFERRER" },
    { label: "HTTP-REFERRAL-SUPPLIER-OWNER", productId: "http-product-referral-supplier-owner", code: "swn-http-supplier-referrer", expectedSuccess: true, expectedStock: 5, expectedOrders: 1, expectedEvents: 1, expectedOwner: "http-referrer-supplier", expectedCode: "SWN-HTTP-SUPPLIER-REFERRER" },
  ];
  for (const testCase of referralCases) {
    const payload = await toJSONAsync({ data: {
      productId: testCase.productId, customerName: "Referral Test Buyer", phone: "01000000000",
      address: "Isolated referral integration test address", quantity: 1, referralCode: testCase.code
    }});
    const response = await fetch("http://127.0.0.1:8802/_serverFn/" + placeOrderId, {
      method: "POST", headers: checkoutHeaders, body: JSON.stringify(payload)
    });
    const body = await response.text();
    if (response.status >= 500) throw new Error(testCase.label + " returned HTTP " + response.status + ": " + body.slice(0, 500));
    let graph;
    try { graph = JSON.parse(body); } catch { throw new Error(testCase.label + " invalid response: " + body.slice(0, 500)); }
    const keys = graph?.p?.v?.[0]?.p?.k;
    const values = graph?.p?.v?.[0]?.p?.v;
    const okIndex = Array.isArray(keys) ? keys.indexOf("ok") : -1;
    const okValue = okIndex >= 0 && Array.isArray(values) ? values[okIndex] : undefined;
    const succeeded = okValue?.t === 2 && okValue?.s === 2;
    const denied = okValue?.t === 2 && okValue?.s === 3;
    if ((testCase.expectedSuccess && !succeeded) || (!testCase.expectedSuccess && !denied)) {
      throw new Error(testCase.label + " unexpected result: " + body.slice(0, 700));
    }
    const state = run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--command",
      "SELECT (SELECT stock FROM products WHERE id='" + testCase.productId + "') || '|' || (SELECT COUNT(*) FROM orders WHERE product_id='" + testCase.productId + "') || '|' || (SELECT COUNT(*) FROM order_events WHERE order_id IN (SELECT id FROM orders WHERE product_id='" + testCase.productId + "')) || '|' || COALESCE((SELECT referral_user_id FROM orders WHERE product_id='" + testCase.productId + "' LIMIT 1),'') || '|' || COALESCE((SELECT referral_code FROM orders WHERE product_id='" + testCase.productId + "' LIMIT 1),'') AS state"]);
    const expected = testCase.expectedStock + "|" + testCase.expectedOrders + "|" + testCase.expectedEvents + "|" + testCase.expectedOwner + "|" + testCase.expectedCode;
    if (!state.includes(expected)) throw new Error(testCase.label + " persisted state mismatch. Expected " + expected + "; D1=" + state);
    console.log(testCase.label + " passed: " + (testCase.expectedSuccess ? "checkout persisted expected attribution/state." : "invalid code was rejected without order, event, or stock reservation."));
  }
  console.log("HTTP-REFERRAL-VALID/INVALID/ABSENT and CUSTOMER/MERCHANT/SUPPLIER owner-role cases passed against actual built placeOrder transport and disposable local D1.");

  // Force the order INSERT to fail after the checkout's stock-decrement statement.
  // The trigger and product fixture were installed before Wrangler started, so this remains an
  // isolated real-HTTP test without concurrent D1 CLI writes against the running Worker.
  const forcedInsertPayload = await toJSONAsync({ data: {
    productId: "http-product-insert-failure", customerName: "Rollback Test Buyer", phone: "01000000000",
    address: "Isolated forced-insert-failure address", quantity: 2, referralCode: ""
  }});
  const forcedInsertResponse = await fetch("http://127.0.0.1:8802/_serverFn/" + placeOrderId, {
    method: "POST", headers: checkoutHeaders, body: JSON.stringify(forcedInsertPayload)
  });
  const forcedInsertBody = await forcedInsertResponse.text();
  let forcedInsertAccepted = false;
  if (forcedInsertResponse.status < 500) {
    try {
      const forcedGraph = JSON.parse(forcedInsertBody);
      const forcedKeys = forcedGraph?.p?.v?.[0]?.p?.k;
      const forcedValues = forcedGraph?.p?.v?.[0]?.p?.v;
      const forcedOkIndex = Array.isArray(forcedKeys) ? forcedKeys.indexOf("ok") : -1;
      const forcedOkValue = forcedOkIndex >= 0 && Array.isArray(forcedValues) ? forcedValues[forcedOkIndex] : undefined;
      forcedInsertAccepted = forcedOkValue?.t === 2 && forcedOkValue?.s === 2;
    } catch {
      throw new Error("HTTP-CHECKOUT-INSERT-FAILURE returned an unreadable response: " + forcedInsertBody.slice(0, 500));
    }
  }
  const forcedInsertState = run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--command",
    "SELECT (SELECT stock FROM products WHERE id='http-product-insert-failure') || '|' || (SELECT COUNT(*) FROM orders WHERE product_id='http-product-insert-failure') || '|' || (SELECT COUNT(*) FROM order_events WHERE order_id IN (SELECT id FROM orders WHERE product_id='http-product-insert-failure')) AS state"]);
  if (forcedInsertAccepted || !forcedInsertState.includes("6|0|0")) {
    throw new Error("HTTP-CHECKOUT-INSERT-FAILURE violated rollback invariant; expected stock 6, zero orders, zero events. Response=" + forcedInsertResponse.status + " " + forcedInsertBody.slice(0, 500) + "; D1=" + forcedInsertState);
  }
  console.log("HTTP-CHECKOUT-INSERT-FAILURE passed: forced order INSERT failure left stock unchanged and created no order/event.");

  // Dedicated terminal-transition session was seeded before Wrangler started, avoiding live D1 CLI writes.

  // First isolate each terminal transition over HTTP on independent accepted orders.
  // These controls distinguish a handler/fixture failure from a failure that only appears under concurrency.
  // Fixtures are pre-seeded before Wrangler starts; no D1 CLI writes occur while it serves HTTP requests.
  async function postTerminalStatus(orderId, status) {
    // Probe the same listener immediately before each terminal mutation. This separates
    // a dead/unreachable local HTTP listener from a POST-specific transport failure.
    let probe;
    try { probe = await fetch("http://127.0.0.1:8802/"); }
    catch (error) {
      throw new Error("HTTP-TERMINAL-CONTROL preflight GET failed before " + status + ": " + String(error) + "; worker exitCode=" + worker?.exitCode + "; worker signalCode=" + worker?.signalCode + "; worker log tail=" + readFileSync(workerLog, "utf8").slice(-5000));
    }
    if (probe.status !== 200) throw new Error("HTTP-TERMINAL-CONTROL preflight GET returned " + probe.status + " before " + status + "; worker log tail=" + readFileSync(workerLog, "utf8").slice(-5000));
    console.log("HTTP-TERMINAL-CONTROL preflight GET passed before " + status + ".");
    const payload = await toJSONAsync({ data: { orderId, status } });
    let response;
    let body;
    try {
      response = await fetch("http://127.0.0.1:8802/_serverFn/" + id, {
        method: "POST",
        headers: {
          "content-type": "application/json", "x-tsr-serverFn": "true", "accept": "application/json",
          "origin": "http://127.0.0.1:8802", "referer": "http://127.0.0.1:8802/",
          "cookie": "swenetr_session=http-session-race-merchant-a"
        },
        body: JSON.stringify(payload)
      });
      body = await response.text();
    } catch (error) {
      let diagnostics = "";
      try { diagnostics = readFileSync(workerLog, "utf8").slice(-16000); } catch {}
      const cause = error?.cause;
      const causeDetails = cause ? JSON.stringify({ name: cause.name, message: cause.message, code: cause.code, errno: cause.errno, syscall: cause.syscall, address: cause.address, port: cause.port }) : "none";
      let databaseState = "";
      try { databaseState = queryState(orderId, status === "fulfilled" ? "http-product-fulfill-alone" : status === "cancelled" ? "http-product-cancel-alone" : "http-product-terminal-race"); } catch (stateError) { databaseState = "state query failed: " + String(stateError); }
      throw new Error("HTTP-TERMINAL-CONTROL transport failure for " + status + ": " + String(error) +
        "; cause=" + causeDetails + "; worker exitCode=" + worker?.exitCode + "; worker signalCode=" + worker?.signalCode + "; worker pid=" + worker?.pid +
        "; post-failure D1 state=" + databaseState +
        (diagnostics ? "\\n--- local Worker log tail ---\\n" + diagnostics : "\\nLocal Worker log was empty or unavailable."));
    }
    if (response.status >= 500) throw new Error("HTTP-TERMINAL-CONTROL " + status + " returned HTTP " + response.status + ": " + body.slice(0, 700));
    let graph;
    try { graph = JSON.parse(body); } catch { throw new Error("HTTP-TERMINAL-CONTROL invalid " + status + " response: " + body.slice(0, 700)); }
    const keys = graph?.p?.v?.[0]?.p?.k;
    const values = graph?.p?.v?.[0]?.p?.v;
    const okIndex = Array.isArray(keys) ? keys.indexOf("ok") : -1;
    const value = okIndex >= 0 && Array.isArray(values) ? values[okIndex] : undefined;
    if (value?.t !== 2 || ![2, 3].includes(value?.s)) throw new Error("HTTP-TERMINAL-CONTROL unexpected " + status + " response: " + body.slice(0, 700));
    return { status: response.status, ok: value.s === 2, body: body.slice(0, 300) };
  }
  // Run cancellation first so the fulfillment transport failure cannot prevent its independent control from being exercised.
  const isolatedCancel = await postTerminalStatus("http-order-cancel-alone", "cancelled");
  const isolatedCancelState = queryState("http-order-cancel-alone", "http-product-cancel-alone");
  if (!isolatedCancel.ok || !isolatedCancelState.includes("5|cancelled|1|0")) {
    throw new Error("HTTP-TERMINAL-CONTROL isolated cancellation invariant failed: result=" + JSON.stringify(isolatedCancel) + "; D1=" + isolatedCancelState);
  }
  console.log("HTTP-TERMINAL-CONTROL isolated cancellation passed: " + isolatedCancelState.trim());
  const isolatedFulfill = await postTerminalStatus("http-order-fulfill-alone", "fulfilled");
  const isolatedFulfillState = queryState("http-order-fulfill-alone", "http-product-fulfill-alone");
  if (!isolatedFulfill.ok || !isolatedFulfillState.includes("4|fulfilled|1|1")) {
    throw new Error("HTTP-TERMINAL-CONTROL isolated fulfillment invariant failed: result=" + JSON.stringify(isolatedFulfill) + "; D1=" + isolatedFulfillState);
  }
  console.log("HTTP-TERMINAL-CONTROL isolated fulfillment passed: " + isolatedFulfillState.trim());

  // Retrying fulfillment after the order is already fulfilled must not create another allocation or event.
  const duplicateFulfill = await postTerminalStatus("http-order-fulfill-alone", "fulfilled");
  const duplicateFulfillState = queryState("http-order-fulfill-alone", "http-product-fulfill-alone");
  if (duplicateFulfill.ok || !duplicateFulfillState.includes("4|fulfilled|1|1")) {
    throw new Error("HTTP-TERMINAL-CONTROL duplicate fulfillment retry invariant failed: result=" + JSON.stringify(duplicateFulfill) + "; D1=" + duplicateFulfillState);
  }
  console.log("HTTP-TERMINAL-CONTROL duplicate fulfillment retry passed: second request rejected; order event and commission allocation counts remain unchanged: " + duplicateFulfillState.trim());

  // Race merchant cancellation against fulfillment on a separate accepted order, over the real HTTP boundary.
  const raceProductId = "http-product-terminal-race";
  const raceOrderId = "http-order-terminal-race";
  const terminalSettled = await Promise.allSettled(["fulfilled", "cancelled"].map(async (status) => {
    const payload = await toJSONAsync({ data: { orderId: raceOrderId, status } });
    let response;
    let body;
    try {
      response = await fetch("http://127.0.0.1:8802/_serverFn/" + id, {
        method: "POST",
        headers: {
          "content-type": "application/json", "x-tsr-serverFn": "true", "accept": "application/json",
          "origin": "http://127.0.0.1:8802", "referer": "http://127.0.0.1:8802/",
          "cookie": "swenetr_session=http-session-race-merchant-a"
        },
        body: JSON.stringify(payload)
      });
      body = await response.text();
    } catch (error) {
      let diagnostics = "";
      try { diagnostics = readFileSync(workerLog, "utf8").slice(-12000); } catch {}
      const cause = error?.cause;
      const causeDetails = cause ? JSON.stringify({ name: cause.name, message: cause.message, code: cause.code, errno: cause.errno, syscall: cause.syscall, address: cause.address, port: cause.port }) : "none";
      throw new Error("HTTP-RACE-09 transport failure for " + status + ": " + String(error) +
        "; cause=" + causeDetails + "; worker exitCode=" + worker?.exitCode + "; worker signalCode=" + worker?.signalCode + "; worker pid=" + worker?.pid +
        (diagnostics ? "\\n--- local Worker log tail ---\\n" + diagnostics : "\\nLocal Worker log was empty or unavailable."));
    }
    if (response.status >= 500) throw new Error("HTTP-RACE-09 " + status + " returned HTTP " + response.status + ": " + body.slice(0, 500));
    let graph;
    try { graph = JSON.parse(body); } catch { throw new Error("HTTP-RACE-09 invalid response for " + status + ": " + body.slice(0, 500)); }
    const keys = graph?.p?.v?.[0]?.p?.k;
    const values = graph?.p?.v?.[0]?.p?.v;
    const okIndex = Array.isArray(keys) ? keys.indexOf("ok") : -1;
    const value = okIndex >= 0 && Array.isArray(values) ? values[okIndex] : undefined;
    if (value?.t !== 2 || ![2, 3].includes(value?.s)) throw new Error("HTTP-RACE-09 unexpected " + status + " response: " + body.slice(0, 500));
    return { status, ok: value.s === 2, body: body.slice(0, 500) };
  }));
  const transportFailures = terminalSettled.filter((item) => item.status === "rejected").map((item) => String(item.reason?.message ?? item.reason));
  if (transportFailures.length) {
    throw new Error("HTTP-RACE-09 one or more terminal HTTP requests failed after both settled: " + JSON.stringify(transportFailures));
  }
  const terminalRequests = terminalSettled.map((item) => item.value);
  const raceWinners = terminalRequests.filter((item) => item.ok).length;
  const raceState = queryState(raceOrderId, raceProductId);
  const cancelWon = raceState.includes("5|cancelled|1|0");
  const fulfillWon = raceState.includes("4|fulfilled|1|1");
  if (raceWinners !== 1 || (!cancelWon && !fulfillWon)) {
    throw new Error("HTTP-RACE-09 invariant failed: exactly one terminal transition must win; cancellation restores stock once without allocation, fulfillment keeps reserved stock with one allocation. Results=" + JSON.stringify(terminalRequests) + "; D1=" + raceState + "; responses=" + JSON.stringify(terminalRequests.map((item) => ({status:item.status,ok:item.ok,body:item.body}))));
  }
  console.log("HTTP-RACE-09 passed: cancellation/fulfillment race produced one consistent terminal outcome: " + (cancelWon ? "cancelled with one stock restoration and no allocation." : "fulfilled with reserved stock and one commission allocation."));

  console.log("HTTP-RACE-09 tested; CI must pass before closing the release gate.");
} finally {
  if (worker && worker.exitCode === null) worker.kill("SIGTERM");
  if (workerLogFd !== undefined) closeSync(workerLogFd);
  await new Promise((resolve) => setTimeout(resolve, 300));
  rmSync(persistDir, { recursive: true, force: true });
}
