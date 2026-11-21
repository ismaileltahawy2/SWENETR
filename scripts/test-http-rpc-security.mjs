import { execFileSync, spawn } from "node:child_process";
import { createServer, request as httpRequest } from "node:http";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { toJSONAsync } from "seroval";

const root = process.cwd();
const configPath = resolve(root, "wrangler.http-rpc-test.jsonc");
const expectedConfigName = "swenetr-http-rpc-test";
const expectedDatabaseId = "00000000-0000-0000-0000-000000000001";
const databaseName = expectedConfigName;
const baseUrl = "http://127.0.0.1:8803";
const persistDir = mkdtempSync(join(tmpdir(), "swenetr-rpc-security-"));
const seedSqlPath = join(persistDir, "seed.sql");
let worker;
let responseDropProxy;
const d1BatchFaultTestEnabled = process.env.SWENETR_TEST_D1_BATCH_FAULT === "1";

function runWrangler(args) {
  return execFileSync("bunx", ["wrangler", ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function runWranglerAsync(args) {
  return new Promise((resolve) => {
    const child = spawn("bunx", ["wrangler", ...args], {
      cwd: root,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => resolve({ code: -1, stdout, stderr: stderr + error.message }));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

function findRpcId(functionName) {
  const files = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) files.push(path);
    }
  }
  walk(join(root, "dist/server"));
  for (const path of files) {
    const source = readFileSync(path, "utf8");
    const marker = 'name: "' + functionName + '"';
    let cursor = 0;
    while ((cursor = source.indexOf(marker, cursor)) !== -1) {
      const registrationStart = source.lastIndexOf("createServerRpc(", cursor);
      const nextRegistrationStart = source.indexOf("createServerRpc(", cursor + marker.length);
      const registration = registrationStart >= 0
        ? source.slice(registrationStart, nextRegistrationStart >= 0 ? nextRegistrationStart : cursor + marker.length + 1800)
        : "";
      if (registration.includes(marker)) {
        const id = registration.match(/id: "([a-f0-9]{64})"/)?.[1];
        if (id) return id;
      }
      cursor += marker.length;
    }
  }
  throw new Error("Could not derive server-function ID from this build: " + functionName);
}

function decodeOkValue(wire) {
  const keys = wire?.p?.v?.[0]?.p?.k;
  const values = wire?.p?.v?.[0]?.p?.v;
  const okIndex = Array.isArray(keys) ? keys.indexOf("ok") : -1;
  return okIndex >= 0 && Array.isArray(values) ? values[okIndex] : undefined;
}

async function postServerFunction(id, data, { endpoint = baseUrl, origin = baseUrl, includeOrigin = true, includeReferer = true, cookie, clientIp = "198.51.100.42", d1BatchFault = false, d1BatchFaultRequestId, d1StatementFault = false } = {}) {
  const headers = {
    "content-type": "application/json",
    "x-tsr-serverFn": "true",
    accept: "application/json",
  };
  if (clientIp !== null) headers["cf-connecting-ip"] = clientIp;
  if (d1BatchFault) headers["x-swenetr-test-d1-batch-fault"] = typeof d1BatchFault === "string" ? d1BatchFault : "commit-then-throw";
  if (d1BatchFaultRequestId) headers["x-swenetr-test-request-id"] = d1BatchFaultRequestId;
  if (d1StatementFault) headers["x-swenetr-test-d1-statement-fault"] =
    typeof d1StatementFault === "string" ? d1StatementFault : "commit-then-throw-tahawy-claim";
  if (includeOrigin && origin) headers.origin = origin;
  if (includeReferer) headers.referer = baseUrl + "/";
  if (cookie) headers.cookie = cookie;
  const response = await fetch(endpoint + "/_serverFn/" + id, {
    method: "POST",
    headers,
    body: JSON.stringify(await toJSONAsync({ data })),
  });
  const body = await response.text();
  let wire;
  try { wire = JSON.parse(body); } catch { wire = null; }
  return { response, body, wire, okValue: decodeOkValue(wire) };
}

async function getServerFunction(id, { origin = baseUrl, includeOrigin = true, includeReferer = true, cookie, data } = {}) {
  const headers = {
    "x-tsr-serverFn": "true",
    accept: "application/json",
  };
  if (includeOrigin && origin) headers.origin = origin;
  if (includeReferer) headers.referer = baseUrl + "/";
  if (cookie) headers.cookie = cookie;
  const query = data === undefined ? "" : "?payload=" + encodeURIComponent(JSON.stringify(await toJSONAsync({ data })));
  const response = await fetch(baseUrl + "/_serverFn/" + id + query, { method: "GET", headers });
  const body = await response.text();
  let wire;
  try { wire = JSON.parse(body); } catch { wire = null; }
  return { response, body, wire, okValue: decodeOkValue(wire) };
}

try {
  const config = readFileSync(configPath, "utf8");
  if (d1BatchFaultTestEnabled &&
      !config.includes('"SWENETR_TEST_FAULT_INJECTION": "commit-then-throw-local-only"')) {
    throw new Error("Refusing D1 fault injection: the dedicated local-only test variable is missing.");
  }
  if (!config.includes('"name": "' + expectedConfigName + '"') ||
      !config.includes('"database_name": "' + expectedConfigName + '"') ||
      !config.includes('"database_id": "' + expectedDatabaseId + '"') ||
      !config.includes('"main": "dist/server/index.js"') ||
      !config.includes('"binding": "DB"') ||
      !config.includes('"directory": "./dist/client"')) {
    throw new Error("Refusing HTTP RPC test: D1 config is not the expected local-only test configuration.");
  }
  if (!readFileSync(join(root, "dist/server/index.js"), "utf8")) {
    throw new Error("Missing built Worker bundle. Run bun run build:cloudflare first.");
  }

  // Seed a fresh disposable local D1 store. No remote/preview flags are accepted.
  for (const name of readdirSync(join(root, "migrations")).filter((entry) => /^\d{4}_.*\.sql$/.test(entry)).sort()) {
    const migrationPath = join(root, "migrations", name);
    const sql = readFileSync(migrationPath, "utf8")
      .replace(/--[^\n]*/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .trim();
    if (!/\b(?:CREATE|ALTER|INSERT|UPDATE|DELETE|DROP|PRAGMA|WITH|REPLACE)\b/i.test(sql)) continue;
    runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--file", migrationPath]);
  }

  writeFileSync(seedSqlPath, `
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-a','RPC Test Merchant A','rpc-merchant-a@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-b','RPC Test Merchant B','rpc-merchant-b@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-c','RPC Test Merchant C','rpc-merchant-c@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-merchant-d','RPC Test Merchant D','rpc-merchant-d@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-customer-a','RPC Test Customer','rpc-customer-a@example.invalid','unused','unused','customer');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-customer-b','RPC Test Combined Customer','rpc-customer-b@example.invalid','unused','unused','customer');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-owner-policy','RPC Test Configured Owner','rpc-owner-policy@example.invalid','unused','unused','merchant');
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('rpc-admin-ai','RPC Test AI Admin','rpc-admin-ai@example.invalid','unused','unused','merchant');
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-association','SWENETR Test Brand','RPC Model','new','rpc-association-canonical-key','verified',datetime('now'));
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-association-remainder','SWENETR Test Brand','RPC Remainder Model','new','rpc-association-remainder-key','verified',datetime('now'));
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-association-no-eligible','SWENETR Test Brand','RPC No Eligible Model','new','rpc-association-no-eligible-key','verified',datetime('now'));
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-stockout','SWENETR Test Brand','RPC Stockout Model','new','["SWENETR Test Brand","RPC Stockout Model","2020","new"]','verified',datetime('now'));
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-stockout-other','SWENETR Test Brand','RPC Different Model','new','["SWENETR Test Brand","RPC Different Model","2020","new"]','verified',datetime('now'));
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-own','rpc-merchant-a','RPC isolated fixture',1000,'EGP',5,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-cancel','rpc-merchant-a','RPC cancellation fixture',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-fulfill','rpc-merchant-a','RPC fulfillment fixture',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-fulfill-failure','rpc-merchant-a','RPC ledger rollback fixture',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-race','rpc-merchant-a','RPC terminal-race fixture',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-fulfill-concurrent','rpc-merchant-a','RPC concurrent fulfillment fixture',1000,'EGP',4,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-checkout','rpc-merchant-a','RPC final-unit fixture',1000,'EGP',1,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-insert-failure','rpc-merchant-a','RPC rollback fixture',1000,'EGP',1,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-event-failure','rpc-merchant-a','RPC creation-event rollback fixture',1000,'EGP',1,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-paused','rpc-merchant-a','RPC paused fixture',1000,'EGP',2,'paused');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,deleted_at)
VALUES ('rpc-product-deleted','rpc-merchant-a','RPC deleted fixture',1000,'EGP',2,'active',datetime('now'));
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-ownerless',NULL,'RPC ownerless fixture',1000,'EGP',2,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-origin','rpc-merchant-a','RPC stockout origin fixture',1000,'EGP',0,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-receiver','rpc-merchant-b','RPC stockout receiver fixture',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-receiver-c','rpc-merchant-c','RPC stockout receiver C fixture',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-receiver-d','rpc-merchant-d','RPC stockout receiver D fixture',1000,'EGP',5,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-wrong-identity','rpc-merchant-b','RPC wrong canonical stockout receiver',1000,'EGP',5,'active','rpc-canonical-stockout-other');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-unavailable','rpc-merchant-b','RPC unavailable stockout receiver',1000,'EGP',0,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status)
VALUES ('rpc-product-zero-price','rpc-merchant-a','RPC zero-price fixture',0,'EGP',2,'active');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-sale','rpc-merchant-a','RPC Association sale fixture',1000,'EGP',4,'active','rpc-canonical-association');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-match','rpc-merchant-b','RPC Association matching fixture',1000,'EGP',5,'active','rpc-canonical-association');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-match-duplicate','rpc-merchant-b','RPC Association duplicate listing fixture',1000,'EGP',5,'active','rpc-canonical-association');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-valid','rpc-merchant-a','RPC Association valid-sale fixture',1000,'EGP',4,'active','rpc-canonical-association');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-remainder-sale','rpc-merchant-a','RPC Association remainder-sale fixture',1000,'EGP',4,'active','rpc-canonical-association-remainder');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-no-eligible','rpc-merchant-a','RPC Association no-eligible fixture',1000,'EGP',4,'active','rpc-canonical-association-no-eligible');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-remainder-match-b','rpc-merchant-b','RPC Association remainder matching B',1000,'EGP',5,'active','rpc-canonical-association-remainder');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-association-remainder-match-c','rpc-merchant-c','RPC Association remainder matching C',1000,'EGP',5,'active','rpc-canonical-association-remainder');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-own','rpc-product-own','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','pending','pending');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-cancel','rpc-product-cancel','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-fulfill','rpc-product-fulfill','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-ack-loss','rpc-product-fulfill','rpc-merchant-a','RPC Ack Loss Customer','01000000999','Local Worker integration test',1,1000,1000,1000,'EGP','accepted','pending');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-settlement-ack-loss','rpc-product-fulfill','rpc-merchant-a','RPC Settlement Ack Loss Customer','01000000998','Local Worker integration test',1,1000,1000,1000,'EGP','accepted','pending');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-fulfill-failure','rpc-product-fulfill-failure','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-race','rpc-product-race','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status)
VALUES
  ('rpc-order-fulfill-concurrent','rpc-product-fulfill-concurrent','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id)
VALUES
  ('rpc-order-association-race','rpc-product-association-sale','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-association');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id)
VALUES
  ('rpc-order-association-valid','rpc-product-association-valid','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-association');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id)
VALUES
  ('rpc-order-association-remainder','rpc-product-association-remainder-sale','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-association-remainder');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id)
VALUES
  ('rpc-order-association-no-eligible','rpc-product-association-no-eligible','rpc-merchant-a','Disposable Customer','01000000000','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-association-no-eligible');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id,idempotency_key)
VALUES
  ('rpc-history-b-1','rpc-product-stockout-receiver','rpc-merchant-b','Historical B sale 1','01000000000','Local test only',1,1000,1000,1000,'EGP','fulfilled','not_applicable','rpc-canonical-stockout','rpc-history-b-1'),
  ('rpc-history-b-2','rpc-product-stockout-receiver','rpc-merchant-b','Historical B sale 2','01000000000','Local test only',1,1000,1000,1000,'EGP','fulfilled','not_applicable','rpc-canonical-stockout','rpc-history-b-2'),
  ('rpc-history-c-1','rpc-product-stockout-receiver-c','rpc-merchant-c','Historical C sale 1','01000000000','Local test only',1,1000,1000,1000,'EGP','fulfilled','not_applicable','rpc-canonical-stockout','rpc-history-c-1'),
  ('rpc-history-c-2','rpc-product-stockout-receiver-c','rpc-merchant-c','Historical C sale 2','01000000000','Local test only',1,1000,1000,1000,'EGP','fulfilled','not_applicable','rpc-canonical-stockout','rpc-history-c-2');

INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-a','rpc-merchant-a',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-a-logout','rpc-merchant-a',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-merchant-b','rpc-merchant-b',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-customer-a','rpc-customer-a',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-owner-policy','rpc-owner-policy',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-admin-ai','rpc-admin-ai',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-expired','rpc-merchant-a',datetime('now','-1 minute'));
INSERT INTO sessions (id,user_id,expires_at)
VALUES ('rpc-session-admin-ai-expired','rpc-admin-ai',datetime('now','-1 minute'));
CREATE TRIGGER rpc_force_order_insert_failure
BEFORE INSERT ON orders
WHEN NEW.product_id='rpc-product-insert-failure'
BEGIN
  SELECT RAISE(ABORT, 'forced checkout insert failure');
END;
CREATE TRIGGER rpc_suppress_creation_event_failure
BEFORE INSERT ON order_events
WHEN NEW.event_type='created' AND NEW.order_id IN (SELECT id FROM orders WHERE product_id='rpc-product-event-failure')
BEGIN
  SELECT RAISE(IGNORE);
END;
CREATE TRIGGER rpc_force_component_accrual_failure
BEFORE INSERT ON commission_component_accruals
WHEN NEW.order_id='rpc-order-fulfill-failure'
BEGIN
  SELECT RAISE(ABORT, 'forced component accrual failure');
END;
CREATE TRIGGER rpc_suspend_association_during_fulfillment
AFTER INSERT ON commission_allocations
WHEN NEW.order_id='rpc-order-association-race'
BEGIN
  UPDATE merchant_association_memberships SET status='suspended' WHERE merchant_id='rpc-merchant-b';
END;
CREATE TRIGGER rpc_force_registration_session_failure
BEFORE INSERT ON sessions
WHEN NEW.user_id IN (SELECT id FROM users WHERE email='rpc-register-failure@example.invalid')
BEGIN
  SELECT RAISE(ABORT, 'forced registration session failure');
END;
`);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--file", seedSqlPath]);

  const status = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN COUNT(*)=8 THEN 'expected-order-fixtures' ELSE 'wrong-count' END AS state FROM orders;"]);
  if (!status.includes("expected-order-fixtures")) {
    throw new Error("Local Worker fixtures did not seed the expected eight orders: " + status);
  }

  const stockoutSalesSeedPath = join(tempDir, "stockout-sales-seed.sql");
  writeFileSync(stockoutSalesSeedPath, `
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-history','rpc-merchant-a','RPC stockout completed-sale history fixture',1000,'EGP',3,'active','rpc-canonical-stockout');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id)
VALUES
  ('rpc-stockout-sale-1','rpc-product-stockout-history','rpc-merchant-a','Stockout fixture customer 1','01000000001','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout'),
  ('rpc-stockout-sale-2','rpc-product-stockout-history','rpc-merchant-a','Stockout fixture customer 2','01000000002','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout'),
  ('rpc-stockout-sale-3','rpc-product-stockout-history','rpc-merchant-a','Stockout fixture customer 3','01000000003','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout');
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-stockout-key-race','SWENETR Test Brand','RPC Stockout Key Race','new','["SWENETR Test Brand","RPC Stockout Key Race","2021","new"]','verified',datetime('now'));
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-key-race-origin','rpc-merchant-a','RPC stockout key-race origin',1000,'EGP',0,'active','rpc-canonical-stockout-key-race');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-key-race-receiver-c','rpc-merchant-c','RPC stockout key-race receiver C',1000,'EGP',5,'active','rpc-canonical-stockout-key-race');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-key-race-receiver-d','rpc-merchant-d','RPC stockout key-race receiver D',1000,'EGP',5,'active','rpc-canonical-stockout-key-race');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-key-race-history','rpc-merchant-a','RPC stockout key-race sales history',1000,'EGP',3,'active','rpc-canonical-stockout-key-race');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id)
VALUES
  ('rpc-stockout-key-race-sale-1','rpc-product-stockout-key-race-history','rpc-merchant-a','Key race customer 1','01000000051','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout-key-race'),
  ('rpc-stockout-key-race-sale-2','rpc-product-stockout-key-race-history','rpc-merchant-a','Key race customer 2','01000000052','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout-key-race'),
  ('rpc-stockout-key-race-sale-3','rpc-product-stockout-key-race-history','rpc-merchant-a','Key race customer 3','01000000053','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout-key-race');
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-stockout-underqualified','SWENETR Test Brand','RPC Underqualified Model','new','["SWENETR Test Brand","RPC Underqualified Model","2020","new"]','verified',datetime('now'));
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-stockout-unverified','SWENETR Test Brand','RPC Unverified Model','new','["SWENETR Test Brand","RPC Unverified Model","2022","new"]','pending',NULL);
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-unverified-origin','rpc-merchant-a','RPC unverified canonical origin',1000,'EGP',0,'active','rpc-canonical-stockout-unverified');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-response-loss-origin','rpc-merchant-a','RPC response-loss stockout origin',1000,'EGP',0,'active','rpc-canonical-stockout');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-response-loss-history','rpc-merchant-a','RPC response-loss stockout history',1000,'EGP',3,'active','rpc-canonical-stockout');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id)
VALUES
  ('rpc-stockout-response-loss-sale-1','rpc-product-stockout-response-loss-history','rpc-merchant-a','Route response-loss customer 1','01000000071','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout'),
  ('rpc-stockout-response-loss-sale-2','rpc-product-stockout-response-loss-history','rpc-merchant-a','Route response-loss customer 2','01000000072','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout'),
  ('rpc-stockout-response-loss-sale-3','rpc-product-stockout-response-loss-history','rpc-merchant-a','Route response-loss customer 3','01000000073','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id)
VALUES
  ('rpc-stockout-unverified-sale-1','rpc-product-stockout-unverified-origin','rpc-merchant-a','Unverified identity customer 1','01000000061','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout-unverified'),
  ('rpc-stockout-unverified-sale-2','rpc-product-stockout-unverified-origin','rpc-merchant-a','Unverified identity customer 2','01000000062','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout-unverified'),
  ('rpc-stockout-unverified-sale-3','rpc-product-stockout-unverified-origin','rpc-merchant-a','Unverified identity customer 3','01000000063','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-stockout-unverified');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-underqualified','rpc-merchant-a','RPC underqualified stockout origin',1000,'EGP',0,'active','rpc-canonical-stockout-underqualified');
INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id)
VALUES ('rpc-product-stockout-underqualified-receiver','rpc-merchant-b','RPC underqualified stockout receiver',1000,'EGP',5,'active','rpc-canonical-stockout-underqualified');
INSERT INTO orders
  (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id)
VALUES
  ('rpc-stockout-underqualified-sale-1','rpc-product-stockout-underqualified','rpc-merchant-a','Underqualified customer 1','01000000041','Local test only',1,1000,1000,1000,'EGP','fulfilled','pending','rpc-canonical-stockout-underqualified'),
  ('rpc-stockout-underqualified-sale-2','rpc-product-stockout-underqualified','rpc-merchant-a','Underqualified customer 2','01000000042','Local test only',1,1000,1000,1000,'EGP','fulfilled','pending','rpc-canonical-stockout-underqualified');
`);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--file", stockoutSalesSeedPath]);

  // Dedicated immutable-chain fixtures: each source merchant has three completed
  // sales for the exact canonical identity before it can originate a route hop.
  const routeChainSeedPath = join(tempDir, "route-chain-seed.sql");
  writeFileSync(routeChainSeedPath, `
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-route-chain','SWENETR Test Brand','RPC Sequential Route Chain','new','["SWENETR Test Brand","RPC Sequential Route Chain","2024","new"]','verified',datetime('now'));
INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at)
VALUES ('rpc-canonical-route-fork','SWENETR Test Brand','RPC Route Fork Race','new','["SWENETR Test Brand","RPC Route Fork Race","2023","new"]','verified',datetime('now'));
INSERT INTO sessions (id,user_id,expires_at) VALUES ('rpc-session-merchant-c','rpc-merchant-c',datetime('now','+1 day'));
INSERT INTO sessions (id,user_id,expires_at) VALUES ('rpc-session-merchant-d','rpc-merchant-d',datetime('now','+1 day'));

INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status,canonical_product_id) VALUES
 ('rpc-chain-root-a','rpc-merchant-a','Route chain root A',1000,'EGP',0,'active','rpc-canonical-route-chain'),
 ('rpc-chain-receiver-b','rpc-merchant-b','Route chain receiver B',1000,'EGP',1,'active','rpc-canonical-route-chain'),
 ('rpc-chain-receiver-c','rpc-merchant-c','Route chain receiver C',1000,'EGP',1,'active','rpc-canonical-route-chain'),
 ('rpc-chain-receiver-d','rpc-merchant-d','Route chain receiver D',1000,'EGP',1,'active','rpc-canonical-route-chain'),
 ('rpc-chain-history-a','rpc-merchant-a','Route chain A history',1000,'EGP',5,'active','rpc-canonical-route-chain'),
 ('rpc-chain-history-b','rpc-merchant-b','Route chain B history',1000,'EGP',5,'active','rpc-canonical-route-chain'),
 ('rpc-chain-history-c','rpc-merchant-c','Route chain C history',1000,'EGP',5,'active','rpc-canonical-route-chain'),
 ('rpc-chain-history-d','rpc-merchant-d','Route chain D history',1000,'EGP',5,'active','rpc-canonical-route-chain'),
 ('rpc-chain-fork-root','rpc-merchant-a','Route chain concurrent root',1000,'EGP',0,'active','rpc-canonical-route-fork'),
 ('rpc-chain-fork-receiver-c','rpc-merchant-c','Route fork receiver C',1000,'EGP',5,'active','rpc-canonical-route-fork'),
 ('rpc-chain-fork-receiver-d','rpc-merchant-d','Route fork receiver D',1000,'EGP',5,'active','rpc-canonical-route-fork'),
 ('rpc-chain-fork-history-a','rpc-merchant-a','Route fork A history',1000,'EGP',5,'active','rpc-canonical-route-fork');

INSERT INTO orders
 (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,
  unit_price_minor,total_minor,commission_basis_minor,currency,status,commission_status,canonical_product_id)
VALUES
 ('rpc-chain-history-a-1','rpc-chain-history-a','rpc-merchant-a','Chain A customer 1','01000000101','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-a-2','rpc-chain-history-a','rpc-merchant-a','Chain A customer 2','01000000102','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-a-3','rpc-chain-history-a','rpc-merchant-a','Chain A customer 3','01000000103','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-b-1','rpc-chain-history-b','rpc-merchant-b','Chain B customer 1','01000000104','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-b-2','rpc-chain-history-b','rpc-merchant-b','Chain B customer 2','01000000105','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-b-3','rpc-chain-history-b','rpc-merchant-b','Chain B customer 3','01000000106','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-c-1','rpc-chain-history-c','rpc-merchant-c','Chain C customer 1','01000000107','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-c-2','rpc-chain-history-c','rpc-merchant-c','Chain C customer 2','01000000108','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-c-3','rpc-chain-history-c','rpc-merchant-c','Chain C customer 3','01000000109','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-d-1','rpc-chain-history-d','rpc-merchant-d','Chain D customer 1','01000000110','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-d-2','rpc-chain-history-d','rpc-merchant-d','Chain D customer 2','01000000111','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-history-d-3','rpc-chain-history-d','rpc-merchant-d','Chain D customer 3','01000000112','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-chain'),
 ('rpc-chain-fork-history-a-1','rpc-chain-fork-history-a','rpc-merchant-a','Fork A customer 1','01000000113','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-fork'),
 ('rpc-chain-fork-history-a-2','rpc-chain-fork-history-a','rpc-merchant-a','Fork A customer 2','01000000114','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-fork'),
 ('rpc-chain-fork-history-a-3','rpc-chain-fork-history-a','rpc-merchant-a','Fork A customer 3','01000000115','Local test only',1,1000,1000,1000,'EGP','accepted','pending','rpc-canonical-route-fork');
`);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--file", routeChainSeedPath]);

  worker = spawn("bunx", ["wrangler", "dev", "--local", "--persist-to", persistDir, "--config", configPath, "--ip", "127.0.0.1", "--port", "8803", "--log-level", "error"], {
    cwd: root,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const logStream = [];
  worker.stdout.on("data", (chunk) => logStream.push(chunk.toString()));
  worker.stderr.on("data", (chunk) => logStream.push(chunk.toString()));
  const startedAt = Date.now();
  let ready = false;
  while (Date.now() - startedAt < 45000) {
    if (worker.exitCode !== null) break;
    try {
      const response = await fetch(baseUrl + "/");
      if (response.status === 200) { ready = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("Local Worker did not become ready. Logs: " + logStream.join("").slice(-12000));

  const id = findRpcId("updateOrderStatus");
  const placeOrderId = findRpcId("placeOrder");
  const createStockoutReferralId = findRpcId("createStockoutReferral");
  for (const [prefix, cookie] of [
    ["rpc-chain-history-a", "swenetr_session=rpc-session-merchant-a"],
    ["rpc-chain-history-b", "swenetr_session=rpc-session-merchant-b"],
    ["rpc-chain-history-c", "swenetr_session=rpc-session-merchant-c"],
    ["rpc-chain-history-d", "swenetr_session=rpc-session-merchant-d"],
    ["rpc-chain-fork-history-a", "swenetr_session=rpc-session-merchant-a"],
  ]) {
    for (let index = 1; index <= 3; index += 1) {
      const sale = await postServerFunction(id, {
        orderId: prefix + "-" + index,
        status: "fulfilled",
      }, { cookie });
      if (sale.response.status >= 500 || sale.okValue?.s !== 2) {
        throw new Error("Route-chain source eligibility history could not be fulfilled through the Worker: " + prefix + "-" + index + " " + sale.body.slice(0, 800));
      }
    }
  }
  const routeChainHistoryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE merchant_id='rpc-merchant-a' AND canonical_product_id='rpc-canonical-route-chain' AND status='fulfilled')||'|'||(SELECT COUNT(*) FROM orders WHERE merchant_id='rpc-merchant-b' AND canonical_product_id='rpc-canonical-route-chain' AND status='fulfilled')||'|'||(SELECT COUNT(*) FROM orders WHERE merchant_id='rpc-merchant-c' AND canonical_product_id='rpc-canonical-route-chain' AND status='fulfilled')||'|'||(SELECT COUNT(*) FROM orders WHERE merchant_id='rpc-merchant-d' AND canonical_product_id='rpc-canonical-route-chain' AND status='fulfilled')||'|'||(SELECT COUNT(*) FROM orders WHERE merchant_id='rpc-merchant-a' AND canonical_product_id='rpc-canonical-route-fork' AND status='fulfilled') AS state;"]);
  if (!routeChainHistoryState.includes("3|3|3|3|3")) {
    throw new Error("Sequential route-chain eligibility histories were not completed through the Worker: " + routeChainHistoryState);
  }

  for (const stockoutSaleId of ["rpc-stockout-sale-1", "rpc-stockout-sale-2", "rpc-stockout-sale-3", "rpc-stockout-unverified-sale-1", "rpc-stockout-unverified-sale-2", "rpc-stockout-unverified-sale-3", "rpc-stockout-response-loss-sale-1", "rpc-stockout-response-loss-sale-2", "rpc-stockout-response-loss-sale-3"]) {
    const stockoutSale = await postServerFunction(id, { orderId: stockoutSaleId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
    if (stockoutSale.response.status >= 500 || !(stockoutSale.okValue?.t === 2 && stockoutSale.okValue?.s === 2)) {
      throw new Error("Stockout eligibility fixture could not complete a sale through the Worker fulfillment workflow for " + stockoutSaleId + ": HTTP " + stockoutSale.response.status + " " + stockoutSale.body.slice(0, 800));
    }
  }
  const stockoutSaleEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT COUNT(*)||'|'||COALESCE(SUM(CASE WHEN status='fulfilled' THEN 1 ELSE 0 END),0)||'|'||COALESCE(SUM(CASE WHEN status='fulfilled' AND canonical_product_id='rpc-canonical-stockout' AND merchant_id='rpc-merchant-a' THEN 1 ELSE 0 END),0) FROM orders WHERE id IN ('rpc-stockout-sale-1','rpc-stockout-sale-2','rpc-stockout-sale-3');"]);
  if (!stockoutSaleEvidence.includes("3|3|3")) throw new Error("Stockout eligibility fixtures did not produce three Worker-fulfilled sales for the exact canonical identity: " + stockoutSaleEvidence);


  // Competing requests with different idempotency keys may serialize as one or
  // two contiguous attempts. They must never duplicate an attempt or recipient.
  for (const saleId of ["rpc-stockout-key-race-sale-1","rpc-stockout-key-race-sale-2","rpc-stockout-key-race-sale-3"]) {
    const fulfilled = await postServerFunction(id, { orderId: saleId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
    if (fulfilled.response.status >= 500 || !(fulfilled.okValue?.t === 2 && fulfilled.okValue?.s === 2)) {
      throw new Error("Different-key stockout race fixture sale could not be fulfilled: " + saleId + " " + fulfilled.body.slice(0, 800));
    }
  }
  const differentKeyRace = await Promise.allSettled([
    postServerFunction(createStockoutReferralId, {
      originalProductId: "rpc-product-stockout-key-race-origin",
      receivingProductId: "rpc-product-stockout-key-race-receiver-c",
      idempotencyKey: "10000000-0000-4000-8000-000000000033",
    }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(createStockoutReferralId, {
      originalProductId: "rpc-product-stockout-key-race-origin",
      receivingProductId: "rpc-product-stockout-key-race-receiver-d",
      idempotencyKey: "10000000-0000-4000-8000-000000000034",
    }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  const differentKeyTransportErrors = differentKeyRace.filter((x) => x.status === "rejected").map((x) => String(x.reason));
  if (differentKeyTransportErrors.length) {
    throw new Error("Different-key concurrent stockout requests failed at transport: " + JSON.stringify(differentKeyTransportErrors));
  }
  const differentKeyResults = differentKeyRace.map((x) => x.value);
  if (differentKeyResults.some((x) => x.response.status >= 500 ||
      !(x.okValue?.t === 2 && (x.okValue?.s === 2 || x.okValue?.s === 3)))) {
    throw new Error("Different-key concurrent stockout requests returned an unexpected result: " +
      JSON.stringify(differentKeyResults.map((x) => ({ status: x.response.status, body: x.body.slice(0, 800), ok: x.okValue }))));
  }
  const differentKeyRaceState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||COALESCE(MIN(attempt_no),0)||'|'||COALESCE(MAX(attempt_no),0)||'|'||(SELECT COUNT(*) FROM (SELECT attempt_no FROM stockout_referral_routes WHERE original_product_id='rpc-product-stockout-key-race-origin' GROUP BY attempt_no HAVING COUNT(*)>1))||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.original_product_id='rpc-product-stockout-key-race-origin' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL)||'|'||(SELECT COUNT(DISTINCT receiving_merchant_id) FROM stockout_referral_routes WHERE original_product_id='rpc-product-stockout-key-race-origin') FROM stockout_referral_routes WHERE original_product_id='rpc-product-stockout-key-race-origin';"]);
  const raceStateMatch = differentKeyRaceState.match(/(\d+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)/);
  if (!raceStateMatch) throw new Error("Could not parse different-key race ledger: " + differentKeyRaceState);
  const [, routeCountText, minAttemptText, maxAttemptText, duplicateAttemptText, notificationCountText, receiverCountText] = raceStateMatch;
  const routeCount = Number(routeCountText);
  if (routeCount < 1 || routeCount > 2 || Number(minAttemptText) !== 1 ||
      Number(maxAttemptText) !== routeCount || Number(duplicateAttemptText) !== 0 ||
      Number(notificationCountText) !== routeCount * 2 || Number(receiverCountText) !== routeCount) {
    throw new Error("Different-key concurrent requests left non-contiguous attempts, duplicate attempts, missing notifications, or reused receivers: " + differentKeyRaceState);
  }
  console.log("[http-rpc-security] different-key concurrent stockout requests preserved a contiguous attempt sequence, unique receivers, and exactly two notifications per committed route.");

  // Real Worker/D1 chain tests: first-hop race, same-key replay, concurrent
  // competing next hops, order-specific snapshots, fulfillment evidence, and
  // third-hop root listing closure.
  const forkRequests = [
    {
      originalProductId: "rpc-chain-fork-root",
      receivingProductId: "rpc-chain-fork-receiver-c",
      idempotencyKey: "20000000-0000-4000-8000-000000000001",
    },
    {
      originalProductId: "rpc-chain-fork-root",
      receivingProductId: "rpc-chain-fork-receiver-d",
      idempotencyKey: "20000000-0000-4000-8000-000000000002",
    },
  ];
  const forkResults = await Promise.all(forkRequests.map((data) =>
    postServerFunction(createStockoutReferralId, data, { cookie: "swenetr_session=rpc-session-merchant-a" })
  ));
  if (forkResults.some((result) => result.response.status >= 500)) {
    throw new Error("Concurrent first-hop chain creation returned a Worker error: " +
      JSON.stringify(forkResults.map((result) => result.body.slice(0, 800))));
  }
  if (forkResults.filter((result) => result.okValue?.s === 2).length !== 1) {
    throw new Error("Concurrent first-hop requests must commit exactly one chain for the same root product: " +
      JSON.stringify(forkResults.map((result) => ({ status: result.response.status, ok: result.okValue }))));
  }
  const forkState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_chains WHERE root_product_id='rpc-chain-fork-root')||'|'||(SELECT COUNT(*) FROM stockout_route_hops h JOIN stockout_route_chains c ON c.id=h.chain_id WHERE c.root_product_id='rpc-chain-fork-root')||'|'||(SELECT COUNT(*) FROM stockout_referral_routes WHERE original_product_id='rpc-chain-fork-root')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.original_product_id='rpc-chain-fork-root' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL) AS state;"]);
  if (!forkState.includes("1|1|1|2")) {
    throw new Error("First-hop concurrent requests created a fork or incomplete notification set: " + forkState);
  }

  const routeOnePayload = {
    originalProductId: "rpc-chain-root-a",
    receivingProductId: "rpc-chain-receiver-b",
    idempotencyKey: "20000000-0000-4000-8000-000000000003",
  };
  const routeOne = await postServerFunction(createStockoutReferralId, routeOnePayload, {
    cookie: "swenetr_session=rpc-session-merchant-a",
  });
  if (routeOne.response.status >= 500 || routeOne.okValue?.s !== 2) {
    throw new Error("First sequential route hop A→B failed through the Worker: " + routeOne.body.slice(0, 900));
  }
  const routeOneReplay = await postServerFunction(createStockoutReferralId, routeOnePayload, {
    cookie: "swenetr_session=rpc-session-merchant-a",
  });
  if (routeOneReplay.response.status >= 500 || routeOneReplay.okValue?.s !== 2) {
    throw new Error("Same-key first-hop retry did not reconcile the committed route: " + routeOneReplay.body.slice(0, 900));
  }
  const routeOneLookup = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT r.id||'|'||l.chain_id||'|'||l.hop_id AS state FROM stockout_referral_routes r JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id WHERE r.idempotency_key='20000000-0000-4000-8000-000000000003';"]);
  const routeOneMatch = routeOneLookup.match(/([0-9a-f-]{36})\|([0-9a-f-]{36})\|([0-9a-f-]{36})/i);
  if (!routeOneMatch) throw new Error("Could not read the exact A→B route chain identifiers: " + routeOneLookup);
  const [, routeOneId, routeChainId] = routeOneMatch;

  const orderBKey = "20000000-0000-4000-8000-000000000004";
  const orderBPayload = {
    productId: "rpc-chain-receiver-b",
    stockoutRouteId: routeOneId,
    customerName: "Route chain terminal B customer",
    phone: "01000000201",
    address: "Local Worker integration test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: orderBKey,
  };
  const orderBPlaced = await postServerFunction(placeOrderId, orderBPayload);
  if (orderBPlaced.response.status >= 500 || orderBPlaced.okValue?.s !== 2) {
    throw new Error("Order terminating at hop B did not persist its route snapshot: " + orderBPlaced.body.slice(0, 900));
  }
  const orderBPrecisionState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT o.currency_minor_digits||'|'||p.currency_minor_digits FROM orders o JOIN products p ON p.id=o.product_id WHERE o.idempotency_key='20000000-0000-4000-8000-000000000004';"]);
  if (!orderBPrecisionState.includes("2|2")) {
    throw new Error("Order placement did not copy the exact EGP precision snapshot from its product: " + orderBPrecisionState);
  }
  const orderBIdForFulfillment = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT id FROM orders WHERE idempotency_key='20000000-0000-4000-8000-000000000004';"]).match(/[0-9a-f-]{36}/i)?.[0];
  if (!orderBIdForFulfillment) throw new Error("Could not read the order terminating at hop 1 before fulfillment.");
  const orderBAccepted = await postServerFunction(id, {
    orderId: orderBIdForFulfillment,
    status: "accepted",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (orderBAccepted.response.status >= 500 || orderBAccepted.okValue?.s !== 2) {
    throw new Error("Order terminating at hop B could not be accepted: " + orderBAccepted.body.slice(0, 900));
  }

  if (d1BatchFaultTestEnabled) {
    // This independent accepted order exercises the real fulfillment batch
    // through the test-only binding. The route order below still exercises
    // the existing caller-facing response-loss scenario.
    const faultedFulfillment = await postServerFunction(id, {
      orderId: "rpc-order-ack-loss",
      status: "fulfilled",
    }, { cookie: "swenetr_session=rpc-session-merchant-a", d1BatchFault: true });
    if (faultedFulfillment.response.status >= 500 || faultedFulfillment.okValue?.s !== 2) {
      throw new Error("Internal D1 commit-then-throw recovery failed: " + faultedFulfillment.body.slice(0, 1200));
    }
    if (!logStream.join("").includes("SWENETR_TEST_D1_BATCH_COMMIT_THEN_THROW")) {
      throw new Error("The Worker did not confirm the one-shot post-commit D1 acknowledgement fault.");
    }
    const integrityQuery = "SELECT (SELECT status FROM orders WHERE id='rpc-order-ack-loss')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-ack-loss')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-ack-loss' AND event_type='commission_allocated')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id='rpc-order-ack-loss')||'|'||(SELECT COUNT(DISTINCT ca.component_key) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id='rpc-order-ack-loss')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca JOIN commission_allocations a ON a.id=ca.allocation_id WHERE a.order_id='rpc-order-ack-loss' AND ((ca.component_key='project' AND ca.amount_tahawy<>a.project_share_tahawy) OR (ca.component_key='referral_tree' AND ca.amount_tahawy<>a.referral_tree_share_tahawy) OR (ca.component_key='transaction_referral' AND ca.amount_tahawy<>a.transaction_referral_share_tahawy) OR (ca.component_key='association' AND ca.amount_tahawy<>a.association_share_tahawy)))||'|'||(SELECT COUNT(*) FROM commission_referral_settlements WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id='rpc-order-ack-loss'))||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id='rpc-order-ack-loss'))||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id='rpc-order-ack-loss'))||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id='rpc-order-ack-loss'))||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id='rpc-order-ack-loss') AND status<>'held')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id='rpc-order-ack-loss') AND status<>'held') AS state;";
    const readIntegrity = () => runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", integrityQuery]);
    const extractIntegrity = (output) => output.match(/fulfilled\|1\|1\|4\|4\|0\|\d+\|\d+\|\d+\|\d+\|0\|0/)?.[0];
    const beforeReplay = extractIntegrity(readIntegrity());
    if (!beforeReplay) {
      throw new Error("Commit-then-throw readback did not preserve one allocation, four distinct exact TAHAWY components, and held-only rewards.");
    }
    const replay = await postServerFunction(id, {
      orderId: "rpc-order-ack-loss",
      status: "fulfilled",
    }, { cookie: "swenetr_session=rpc-session-merchant-a" });
    if (replay.response.status >= 500 || replay.okValue?.s !== 2) {
      throw new Error("Fulfillment replay after internal D1 acknowledgement loss failed: " + replay.body.slice(0, 1000));
    }
    const afterReplay = extractIntegrity(readIntegrity());
    if (afterReplay !== beforeReplay) {
      throw new Error("Replay changed the recovered allocation, TAHAWY, referral settlement, or held reward evidence: before=" + beforeReplay + " after=" + afterReplay);
    }
    console.log("[http-rpc-security] real D1 fulfillment-batch commit-then-throw recovered and replayed without duplicate allocation or TAHAWY rows; referral rewards remain held.");

    // Target the second D1 batch in one request: fulfillment commits first,
    // then the referral-settlement writer commits and loses its acknowledgement.
    const settlementFault = await postServerFunction(id, {
      orderId: "rpc-order-settlement-ack-loss",
      status: "fulfilled",
    }, {
      cookie: "swenetr_session=rpc-session-merchant-a",
      d1BatchFault: "commit-then-throw-at:2",
      d1BatchFaultRequestId: "rpc-settlement-writer-ack-loss",
    });
    if (settlementFault.response.status >= 500 || settlementFault.okValue?.s !== 2) {
      throw new Error("Referral-settlement writer second-batch commit-then-throw recovery failed: " + settlementFault.body.slice(0, 1200));
    }
    if (!logStream.join("").includes("SWENETR_TEST_D1_BATCH_COMMIT_THEN_THROW_SECOND")) {
      throw new Error("The Worker did not confirm the second-batch post-commit D1 acknowledgement fault.");
    }
    const settlementIntegrityQuery = "SELECT (SELECT status FROM orders WHERE id='rpc-order-settlement-ack-loss')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-settlement-ack-loss')||'|'||(SELECT COUNT(*) FROM commission_referral_settlements s JOIN commission_allocations a ON a.id=s.allocation_id WHERE a.order_id='rpc-order-settlement-ack-loss')||'|'||(SELECT COUNT(*) FROM commission_referral_settlement_audit_events e JOIN commission_allocations a ON a.id=e.allocation_id WHERE a.order_id='rpc-order-settlement-ack-loss')||'|'||(SELECT b.gross_minor||':'||b.consumed_minor||':'||b.pending_minor FROM commission_referral_reserve_balances b JOIN commission_reserves cr ON cr.id=b.reserve_id JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-settlement-ack-loss' AND cr.bucket_key='referral')||'|'||((SELECT COALESCE(SUM(amount_minor),0) FROM referral_tree_rewards r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-settlement-ack-loss')+(SELECT COALESCE(SUM(amount_minor),0) FROM transaction_referral_rewards r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id='rpc-order-settlement-ack-loss')+(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id='rpc-order-settlement-ack-loss' AND b.bucket_key='referral')) AS state;";
    const readSettlementIntegrity = () => runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", settlementIntegrityQuery]);
    const settlementBeforeReplay = readSettlementIntegrity().match(/fulfilled\|1\|1\|1\|(\d+):(\d+):(\d+)\|(\d+)/);
    if (!settlementBeforeReplay) {
      throw new Error("Settlement-writer lost-ack readback did not show one fulfilled allocation, one committed settlement/audit, and complete reserve conservation: " + readSettlementIntegrity());
    }
    const [, grossText, consumedText, pendingText, accountedText] = settlementBeforeReplay;
    if (Number(grossText) !== Number(consumedText) || Number(pendingText) !== 0 || Number(grossText) !== Number(accountedText)) {
      throw new Error("Settlement-writer lost-ack readback violated gross/consumed/pending or destination conservation: " + settlementBeforeReplay[0]);
    }
    const settlementReplay = await postServerFunction(id, {
      orderId: "rpc-order-settlement-ack-loss",
      status: "fulfilled",
    }, { cookie: "swenetr_session=rpc-session-merchant-a" });
    if (settlementReplay.response.status >= 500 || settlementReplay.okValue?.s !== 2) {
      throw new Error("Referral-settlement writer replay after lost acknowledgement failed: " + settlementReplay.body.slice(0, 1000));
    }
    const settlementAfterReplay = readSettlementIntegrity().match(/fulfilled\|1\|1\|1\|(\d+):(\d+):(\d+)\|(\d+)/);
    if (!settlementAfterReplay || settlementAfterReplay[0] !== settlementBeforeReplay[0]) {
      throw new Error("Settlement replay duplicated or changed the committed reserve/destination evidence: before=" + settlementBeforeReplay?.[0] + " after=" + settlementAfterReplay?.[0]);
    }
    console.log("[http-rpc-security] referral-settlement writer's own local D1 batch commit-then-throw recovered by full readback; same-order replay preserved one conserved settlement.");
  }

    // Drop the caller-facing response after the Worker has committed fulfillment.
    // The next request must verify the existing ledger and return idempotent success.
    responseDropProxy = createServer((incoming, outgoing) => {
      const upstream = httpRequest({
        hostname: "127.0.0.1",
        port: 8803,
        path: incoming.url,
        method: incoming.method,
        headers: { ...incoming.headers, host: "127.0.0.1:8803" },
      }, (upstreamResponse) => {
        upstreamResponse.resume();
        upstreamResponse.on("end", () => {
          outgoing.destroy();
          responseDropProxy.close();
        });
      });
      upstream.on("error", () => outgoing.destroy());
      incoming.pipe(upstream);
    });
    const fulfillmentDropProxyClosed = new Promise((resolve) => responseDropProxy.once("close", resolve));
    await new Promise((resolve, reject) => {
      responseDropProxy.once("error", reject);
      responseDropProxy.listen(0, "127.0.0.1", resolve);
    });
    const fulfillmentProxyAddress = responseDropProxy.address();
    if (!fulfillmentProxyAddress || typeof fulfillmentProxyAddress === "string") {
      throw new Error("Fulfillment response-drop proxy did not bind a TCP port.");
    }
    let fulfillmentResponseWasDropped = false;
    try {
      await postServerFunction(id, {
        orderId: orderBIdForFulfillment,
        status: "fulfilled",
      }, {
        endpoint: "http://127.0.0.1:" + fulfillmentProxyAddress.port,
        cookie: "swenetr_session=rpc-session-merchant-b",
      });
    } catch {
      fulfillmentResponseWasDropped = true;
    }
    if (!fulfillmentResponseWasDropped) {
      throw new Error("Fulfillment response-drop proxy unexpectedly delivered the Worker response.");
    }
    await fulfillmentDropProxyClosed;
    responseDropProxy = undefined;
  
  const fulfillmentReplay = await postServerFunction(id, {
    orderId: orderBIdForFulfillment,
    status: "fulfilled",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (fulfillmentReplay.response.status >= 500 || fulfillmentReplay.okValue?.s !== 2) {
    throw new Error("Fulfillment replay after a dropped post-commit response did not verify the existing ledger: " + fulfillmentReplay.body.slice(0, 900));
  }
  const fulfillmentReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT status FROM orders WHERE id='" + orderBIdForFulfillment + "')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='" + orderBIdForFulfillment + "')||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='" + orderBIdForFulfillment + "' AND event_type='commission_allocated')||'|'||(SELECT COUNT(*) FROM stockout_route_order_fulfillment_evidence WHERE order_id='" + orderBIdForFulfillment + "') AS state;"]);
  if (!fulfillmentReplayState.includes("fulfilled|1|1|1")) {
    throw new Error("Fulfillment replay duplicated or failed to preserve the exact commission and route evidence: " + fulfillmentReplayState);
  }

  const competingNextHops = [
    {
      productId: "rpc-chain-receiver-c",
      merchantId: "rpc-merchant-c",
      cookie: "swenetr_session=rpc-session-merchant-c",
      idempotencyKey: "20000000-0000-4000-8000-000000000005",
    },
    {
      productId: "rpc-chain-receiver-d",
      merchantId: "rpc-merchant-d",
      cookie: "swenetr_session=rpc-session-merchant-d",
      idempotencyKey: "20000000-0000-4000-8000-000000000006",
    },
  ];
  const nextHopResults = await Promise.all(competingNextHops.map((candidate) =>
    postServerFunction(createStockoutReferralId, {
      originalProductId: "rpc-chain-receiver-b",
      receivingProductId: candidate.productId,
      routeChainId,
      idempotencyKey: candidate.idempotencyKey,
    }, { cookie: "swenetr_session=rpc-session-merchant-b" })
  ));
  if (nextHopResults.some((result) => result.response.status >= 500) ||
      nextHopResults.filter((result) => result.okValue?.s === 2).length !== 1) {
    throw new Error("Concurrent competing next hops must commit exactly one sequential hop: " +
      JSON.stringify(nextHopResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 500), ok: result.okValue }))));
  }
  const winningIndex = nextHopResults.findIndex((result) => result.okValue?.s === 2);
  const winningHop = competingNextHops[winningIndex];
  const losingHop = competingNextHops[1 - winningIndex];
  const routeTwoLookup = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT r.id||'|'||l.chain_id||'|'||h.sequence_no||'|'||r.receiving_product_id AS state FROM stockout_referral_routes r JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id JOIN stockout_route_hops h ON h.id=l.hop_id WHERE r.idempotency_key='" + winningHop.idempotencyKey + "';"]);
  const routeTwoMatch = routeTwoLookup.match(/([0-9a-f-]{36})\|([0-9a-f-]{36})\|2\|([a-z0-9-]+)/i);
  if (!routeTwoMatch || routeTwoMatch[2] !== routeChainId || routeTwoMatch[3] !== winningHop.productId) {
    throw new Error("Winning next hop was not persisted as sequence 2 on the original chain: " + routeTwoLookup);
  }
  const [, routeTwoId] = routeTwoMatch;

  const orderWinnerKey = "20000000-0000-4000-8000-000000000007";
  const orderWinnerPayload = {
    productId: winningHop.productId,
    stockoutRouteId: routeTwoId,
    customerName: "Route chain terminal hop 2 customer",
    phone: "01000000202",
    address: "Local Worker integration test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: orderWinnerKey,
  };
  const orderWinnerPlaced = await postServerFunction(placeOrderId, orderWinnerPayload);
  if (orderWinnerPlaced.response.status >= 500 || orderWinnerPlaced.okValue?.s !== 2) {
    throw new Error("Order terminating at hop 2 did not persist its exact route snapshot: " + orderWinnerPlaced.body.slice(0, 900));
  }
  const orderWinnerId = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT id FROM orders WHERE idempotency_key='" + orderWinnerKey + "';"]).match(/[0-9a-f-]{36}/i)?.[0];
  if (!orderWinnerId) throw new Error("Could not read the order terminating at hop 2.");
  for (const status of ["accepted", "fulfilled"]) {
    const result = await postServerFunction(id, { orderId: orderWinnerId, status }, {
      cookie: winningHop.cookie,
    });
    if (result.response.status >= 500 || result.okValue?.s !== 2) {
      throw new Error("Order terminating at hop 2 failed " + status + ": " + result.body.slice(0, 900));
    }
  }

  const thirdHop = await postServerFunction(createStockoutReferralId, {
    originalProductId: winningHop.productId,
    receivingProductId: losingHop.productId,
    routeChainId,
    idempotencyKey: "20000000-0000-4000-8000-000000000008",
  }, { cookie: winningHop.cookie });
  if (thirdHop.response.status >= 500 || thirdHop.okValue?.s !== 2) {
    throw new Error("Third sequential route hop did not complete and hide the root listing: " + thirdHop.body.slice(0, 900));
  }

  const orderBId = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT id FROM orders WHERE idempotency_key='" + orderBKey + "';"]).match(/[0-9a-f-]{36}/i)?.[0];
  if (!orderBId) throw new Error("Could not read the order terminating at hop 1.");
  const routeSnapshotState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_hops WHERE chain_id='" + routeChainId + "')||'|'||(SELECT hop_count FROM stockout_route_order_snapshots WHERE order_id='" + orderBId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_order_snapshot_hops WHERE order_id='" + orderBId + "')||'|'||(SELECT hop_count FROM stockout_route_order_snapshots WHERE order_id='" + orderWinnerId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_order_snapshot_hops WHERE order_id='" + orderWinnerId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_order_fulfillment_evidence WHERE order_id IN ('" + orderBId + "','" + orderWinnerId + "'))||'|'||(SELECT status FROM products WHERE id='rpc-chain-root-a')||'|'||(SELECT route_status FROM stockout_referral_routes WHERE idempotency_key='20000000-0000-4000-8000-000000000008') AS state;"]);
  if (!routeSnapshotState.includes("3|1|1|2|2|2|paused|listing_hidden")) {
    throw new Error("Per-order snapshots changed after later hops or fulfillment evidence/root closure is incomplete: " + routeSnapshotState);
  }
  const orderBReplay = await postServerFunction(placeOrderId, orderBPayload);
  if (orderBReplay.response.status >= 500 || orderBReplay.okValue?.s !== 2) {
    throw new Error("Same-key order retry stopped reconciling after the route chain advanced: " + orderBReplay.body.slice(0, 900));
  }

  // Exercise the direct order-intent revalidation over the actual Worker RPC
  // transport. The immutable route row is temporarily altered only inside this
  // disposable D1 test database; the exact original value and trigger are restored.
  const routeImmutableMigration = readFileSync(join(root, "migrations/0222_stockout_route_attempts_scoped_to_restock_epoch.sql"), "utf8");
  const routeImmutableTrigger = routeImmutableMigration.match(/CREATE TRIGGER trg_stockout_route_immutable[\s\S]*?END;/)?.[0];
  if (!routeImmutableTrigger) throw new Error("Could not extract the exact stockout route immutability trigger for the isolated regression.");
  const routeEpochStateBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT r.source_restock_epoch||'|'||r.receiving_restock_epoch||'|'||p.stock FROM stockout_referral_routes r JOIN products p ON p.id=r.receiving_product_id WHERE r.id='" + routeTwoId + "';"]);
  const routeEpochMatch = routeEpochStateBefore.match(/(\d+)\|(\d+)\|(-?\d+)/);
  if (!routeEpochMatch) throw new Error("Could not read the exact route/hop epoch and stock precondition for direct-intent Worker regression: " + routeEpochStateBefore);
  const sourceEpochBefore = Number(routeEpochMatch[1]);
  const receiverEpochBefore = Number(routeEpochMatch[2]);
  const routeProductStockBefore = Number(routeEpochMatch[3]);
  if (routeProductStockBefore < 1) throw new Error("Direct-intent epoch regression requires an active receiver with positive stock; refusing a false-positive route rejection.");
  const routeIntentCountBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE product_id='" + winningHop.productId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents WHERE route_id='" + routeTwoId + "');"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "DROP TRIGGER trg_stockout_route_immutable; UPDATE stockout_referral_routes SET source_restock_epoch=" + (sourceEpochBefore + 1) + " WHERE id='" + routeTwoId + "';"]);
  const staleSourceEpochOrder = await postServerFunction(placeOrderId, {
    productId: winningHop.productId, stockoutRouteId: routeTwoId,
    customerName: "Stale source epoch must be rejected", phone: "01000000211",
    address: "Local Worker integration test", quantity: 1, referralCode: "",
    idempotencyKey: "20000000-0000-4000-8000-000000000009",
  });
  if (staleSourceEpochOrder.response.status >= 500 || staleSourceEpochOrder.okValue?.s !== 3 ||
      !staleSourceEpochOrder.body.includes("مسار الإحالة غير صالح")) {
    throw new Error("Worker order placement accepted a route whose source epoch differs from its linked hop: " + staleSourceEpochOrder.body.slice(0, 1000));
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE stockout_referral_routes SET source_restock_epoch=" + sourceEpochBefore + ",receiving_restock_epoch=" + (receiverEpochBefore + 1) + " WHERE id='" + routeTwoId + "';"]);
  const staleReceiverEpochOrder = await postServerFunction(placeOrderId, {
    productId: winningHop.productId, stockoutRouteId: routeTwoId,
    customerName: "Stale receiver epoch must be rejected", phone: "01000000212",
    address: "Local Worker integration test", quantity: 1, referralCode: "",
    idempotencyKey: "20000000-0000-4000-8000-000000000010",
  });
  if (staleReceiverEpochOrder.response.status >= 500 || staleReceiverEpochOrder.okValue?.s !== 3 ||
      !staleReceiverEpochOrder.body.includes("مسار الإحالة غير صالح")) {
    throw new Error("Worker order placement accepted a route whose receiving epoch differs from its linked hop: " + staleReceiverEpochOrder.body.slice(0, 1000));
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "UPDATE stockout_referral_routes SET receiving_restock_epoch=" + receiverEpochBefore + " WHERE id='" + routeTwoId + "'; " + routeImmutableTrigger]);
  const routeEpochStateAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT r.source_restock_epoch||'|'||r.receiving_restock_epoch||'|'||p.stock FROM stockout_referral_routes r JOIN products p ON p.id=r.receiving_product_id WHERE r.id='" + routeTwoId + "';"]);
  const routeIntentCountAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE product_id='" + winningHop.productId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents WHERE route_id='" + routeTwoId + "');"]);
  if (routeEpochStateAfter !== routeEpochStateBefore || routeIntentCountAfter !== routeIntentCountBefore) {
    throw new Error("Rejected stale route epoch requests changed/restored the wrong durable state: before=" +
      routeEpochStateBefore + " after=" + routeEpochStateAfter + " intentsBefore=" +
      routeIntentCountBefore + " intentsAfter=" + routeIntentCountAfter);
  }
  console.log("[http-rpc-security] actual Worker RPC rejected direct checkout against source-epoch and receiving-epoch mismatched route/hop pairs; original immutable route facts and stock/order/intent state were restored exactly.");

  console.log("[http-rpc-security] Worker/D1 verified first-hop fork prevention, same-key route replay, competing sequential hops, hop-1/hop-2 immutable order snapshots, fulfillment evidence, and third-hop root listing closure.");

  const listStockoutReferralCandidatesId = findRpcId("listStockoutReferralCandidates");
  const settleReferralReserveId = findRpcId("settleMyFulfilledReferralReserve");
  const registerId = findRpcId("registerAccount");
  const loginId = findRpcId("loginAccount");
  const aggregationChoiceId = findRpcId("recordMyTahawyAggregationChoice");
  const associationLedgerEvidenceId = findRpcId("getCanonicalIdentityAssociationLedgerEvidence");
  const tahawyAggregationStatusId = findRpcId("getMyTahawyAggregationLedgerStatus");
  const ownerPolicyId = findRpcId("updateOwnerProjectShareException");
  const ownerLedgerId = findRpcId("getOwnerBudgetSurplusLedger");

  // AI endpoints must preserve the human/session/role boundary over the real
  // Worker RPC transport. These negative-path requests must not create any AI
  // task, state-event, result, approval, manifest or execution-plan records.
  const readAiCommerceResourceId = findRpcId("readAiCommerceResource");
  const prepareAiSupplierWorkspaceId = findRpcId("prepareAiSupplierWorkspace");
  const approveAiTaskId = findRpcId("approveAiTask");
  const listMyAiTaskRunsId = findRpcId("listMyAiTaskRuns");
  const listPendingAiTaskApprovalsId = findRpcId("listPendingAiTaskApprovals");
  const listRecentAiTasksId = findRpcId("listRecentAiTasks");
  const listMyAiTaskStateEventsId = findRpcId("listMyAiTaskStateEvents");
  const getMyAiTaskResultId = findRpcId("getMyAiTaskResult");
  const getAiTaskAuditId = findRpcId("getAiTaskAudit");
  const aiLedgerCountSql = "SELECT (SELECT COUNT(*) FROM ai_task_runs)||'|'||(SELECT COUNT(*) FROM ai_task_state_events)||'|'||(SELECT COUNT(*) FROM ai_task_results)||'|'||(SELECT COUNT(*) FROM ai_human_approval_records)||'|'||(SELECT COUNT(*) FROM ai_human_approval_consumptions)||'|'||(SELECT COUNT(*) FROM ai_action_manifests)||'|'||(SELECT COUNT(*) FROM ai_task_execution_plans) AS state;";
  const aiLedgerCountsBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", aiLedgerCountSql]);

  const unauthenticatedAiHistory = await getServerFunction(listMyAiTaskRunsId);
  if (unauthenticatedAiHistory.response.status >= 500 || !unauthenticatedAiHistory.body.includes("unauthenticated")) {
    throw new Error("Unauthenticated AI task-history RPC did not fail closed: HTTP " + unauthenticatedAiHistory.response.status + " " + unauthenticatedAiHistory.body.slice(0, 800));
  }
  const merchantAiHistory = await getServerFunction(listMyAiTaskRunsId, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (merchantAiHistory.response.status >= 500 || !merchantAiHistory.body.includes("tasks")) {
    throw new Error("Authenticated human task-history RPC did not return its scoped task projection: HTTP " + merchantAiHistory.response.status + " " + merchantAiHistory.body.slice(0, 800));
  }

  const merchantCannotPrepareSupplierWorkspace = await postServerFunction(prepareAiSupplierWorkspaceId, {
    capabilityId: "supplier.workspace.prepare",
    requestId: "30000000-0000-4000-8000-000000000001",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (merchantCannotPrepareSupplierWorkspace.response.status >= 500 ||
      !merchantCannotPrepareSupplierWorkspace.body.includes("supplier_identity_required")) {
    throw new Error("Non-supplier role crossed the supplier AI preparation boundary: HTTP " +
      merchantCannotPrepareSupplierWorkspace.response.status + " " + merchantCannotPrepareSupplierWorkspace.body.slice(0, 800));
  }

  const merchantCannotReadCustomerTimeline = await postServerFunction(readAiCommerceResourceId, {
    capabilityId: "orders.customer.timeline.read-own",
    requestId: "30000000-0000-4000-8000-000000000002",
    orderId: "rpc-order-own",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (merchantCannotReadCustomerTimeline.response.status >= 500 ||
      !merchantCannotReadCustomerTimeline.body.includes("resource_scope_mismatch")) {
    throw new Error("Merchant role crossed the customer-only AI timeline capability boundary: HTTP " +
      merchantCannotReadCustomerTimeline.response.status + " " + merchantCannotReadCustomerTimeline.body.slice(0, 800));
  }

  const nonAdminApprovalQueue = await getServerFunction(listPendingAiTaskApprovalsId, {
    cookie: "swenetr_session=rpc-session-merchant-a",
  });
  if (nonAdminApprovalQueue.response.status >= 500 ||
      !nonAdminApprovalQueue.body.includes("not_authorized")) {
    throw new Error("Non-admin merchant was not denied the AI human-approval queue: HTTP " +
      nonAdminApprovalQueue.response.status + " " + nonAdminApprovalQueue.body.slice(0, 800));
  }
  const financialOwnerIsNotAiAdmin = await getServerFunction(listPendingAiTaskApprovalsId, {
    cookie: "swenetr_session=rpc-session-owner-policy",
  });
  if (financialOwnerIsNotAiAdmin.response.status >= 500 ||
      !financialOwnerIsNotAiAdmin.body.includes("not_authorized")) {
    throw new Error("Financial owner identity was implicitly granted AI admin authority: HTTP " +
      financialOwnerIsNotAiAdmin.response.status + " " + financialOwnerIsNotAiAdmin.body.slice(0, 800));
  }

  const nonAdminRecentAiTasks = await getServerFunction(listRecentAiTaskId, {
    cookie: "swenetr_session=rpc-session-merchant-a",
  });
  if (nonAdminRecentAiTasks.response.status >= 500 ||
      !nonAdminRecentAiTasks.body.includes("not_authorized")) {
    throw new Error("Non-admin merchant was not denied the cross-tenant AI task index: HTTP " +
      nonAdminRecentAiTasks.response.status + " " + nonAdminRecentAiTasks.body.slice(0, 800));
  }
  const configuredAdminRecentAiTasks = await getServerFunction(listRecentAiTasksId, {
    cookie: "swenetr_session=rpc-session-admin-ai",
  });
  if (configuredAdminRecentAiTasks.response.status >= 500 ||
      !configuredAdminRecentAiTasks.body.includes("tasks")) {
    throw new Error("Configured AI admin could not read the task index: HTTP " +
      configuredAdminRecentAiTasks.response.status + " " + configuredAdminRecentAiTasks.body.slice(0, 800));
  }
  const configuredAdminApprovalQueue = await getServerFunction(listPendingAiTaskApprovalsId, {
    cookie: "swenetr_session=rpc-session-admin-ai",
  });
  if (configuredAdminApprovalQueue.response.status >= 500 ||
      configuredAdminApprovalQueue.body.includes("not_authorized")) {
    throw new Error("Configured AI admin could not read the pending approval queue: HTTP " +
      configuredAdminApprovalQueue.response.status + " " + configuredAdminApprovalQueue.body.slice(0, 800));
  }

  const nonAdminApprovalAttempt = await postServerFunction(approveAiTaskId, {
    taskId: "30000000-0000-4000-8000-000000000003",
    approvalId: "rpc-ai-approval-forbidden",
    resourceType: "order",
    resourceId: "rpc-order-own",
    policyVersion: "rpc-test-policy-v1",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (nonAdminApprovalAttempt.response.status >= 500 ||
      !nonAdminApprovalAttempt.body.includes("not_authorized")) {
    throw new Error("Non-admin merchant was not denied AI approval recording: HTTP " +
      nonAdminApprovalAttempt.response.status + " " + nonAdminApprovalAttempt.body.slice(0, 800));
  }
  const expiredAdminApprovalAttempt = await postServerFunction(approveAiTaskId, {
    taskId: "30000000-0000-4000-8000-000000000007",
    approvalId: "rpc-ai-approval-expired-session",
    resourceType: "order",
    resourceId: "rpc-order-own",
    policyVersion: "rpc-test-policy-v1",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  }, { cookie: "swenetr_session=rpc-session-admin-ai-expired" });
  if (expiredAdminApprovalAttempt.response.status >= 500 ||
      !expiredAdminApprovalAttempt.body.includes("not_authorized")) {
    throw new Error("Expired configured AI-admin session was not denied approval recording: HTTP " +
      expiredAdminApprovalAttempt.response.status + " " + expiredAdminApprovalAttempt.body.slice(0, 800));
  }

  const configuredAdminIdentitySpoof = await postServerFunction(approveAiTaskId, {
    taskId: "30000000-0000-4000-8000-000000000006",
    approvalId: "rpc-ai-approval-identity-spoof",
    resourceType: "order",
    resourceId: "rpc-order-own",
    policyVersion: "rpc-test-policy-v1",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    approverId: "rpc-merchant-a",
    requesterId: "rpc-merchant-a",
    approvedAt: new Date().toISOString(),
  }, { cookie: "swenetr_session=rpc-session-admin-ai" });
  if (configuredAdminIdentitySpoof.response.status < 400 ||
      configuredAdminIdentitySpoof.response.status >= 500 ||
      !configuredAdminIdentitySpoof.body.includes("approverId")) {
    throw new Error("AI approval RPC did not reject caller-supplied identity/timestamp fields: HTTP " +
      configuredAdminIdentitySpoof.response.status + " " + configuredAdminIdentitySpoof.body.slice(0, 800));
  }

  const configuredAdminMissingTaskApproval = await postServerFunction(approveAiTaskId, {
    taskId: "30000000-0000-4000-8000-000000000005",
    approvalId: "rpc-ai-approval-missing-task",
    resourceType: "order",
    resourceId: "rpc-order-own",
    policyVersion: "rpc-test-policy-v1",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  }, { cookie: "swenetr_session=rpc-session-admin-ai" });
  if (configuredAdminMissingTaskApproval.response.status >= 500 ||
      !configuredAdminMissingTaskApproval.body.includes("task_not_found")) {
    throw new Error("Configured AI admin did not pass authorization to the missing-task lookup boundary: HTTP " +
      configuredAdminMissingTaskApproval.response.status + " " + configuredAdminMissingTaskApproval.body.slice(0, 800));
  }

  const aiLedgerCountsAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", aiLedgerCountSql]);
  if (!aiLedgerCountsBefore.includes("0|0|0|0|0|0|0") ||
      !aiLedgerCountsAfter.includes("0|0|0|0|0|0|0")) {
    throw new Error("Rejected/prepare-only AI RPC requests changed the initially empty AI ledgers: before=" +
      aiLedgerCountsBefore + " after=" + aiLedgerCountsAfter);
  }
  console.log("[http-rpc-security] real Worker RPC verified unauthenticated AI history denial, authenticated task-history projection, supplier-role isolation, customer-timeline role isolation, admin-only approval queue/recording, and zero AI ledger writes on rejected requests.");

  const readOnlyCommerceStateBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE id='rpc-order-own')||'|'||(SELECT stock FROM products WHERE id='rpc-product-own')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-own') AS state;"]);
  const ownedMerchantRead = await postServerFunction(readAiCommerceResourceId, {
    capabilityId: "orders.merchant.timeline.read-own",
    requestId: "30000000-0000-4000-8000-000000000004",
    orderId: "rpc-order-own",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (ownedMerchantRead.response.status >= 500 ||
      !ownedMerchantRead.body.includes("merchant_order_timeline")) {
    throw new Error("Owner-scoped AI merchant timeline read did not complete over Worker RPC: HTTP " +
      ownedMerchantRead.response.status + " " + ownedMerchantRead.body.slice(0, 1000));
  }
  const createdAiTaskId = ownedMerchantRead.body.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
  if (!createdAiTaskId) {
    throw new Error("Successful AI timeline read did not return a task ID in the Worker RPC response: " +
      ownedMerchantRead.body.slice(0, 1000));
  }
  const ownerAiHistoryAfterRead = await getServerFunction(listMyAiTaskRunsId, {
    cookie: "swenetr_session=rpc-session-merchant-a",
  });
  const otherMerchantAiHistory = await getServerFunction(listMyAiTaskRunsId, {
    cookie: "swenetr_session=rpc-session-merchant-b",
  });
  if (!ownerAiHistoryAfterRead.body.includes(createdAiTaskId) ||
      otherMerchantAiHistory.body.includes(createdAiTaskId)) {
    throw new Error("AI task history did not isolate a populated task to its owning principal: task=" +
      createdAiTaskId + " owner=" + ownerAiHistoryAfterRead.body.slice(0, 900) +
      " other=" + otherMerchantAiHistory.body.slice(0, 900));
  }
  const completedAiLedgerCounts = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", aiLedgerCountSql]);
  if (!completedAiLedgerCounts.includes("1|4|1|0|0|0|0")) {
    throw new Error("Read-only AI task did not produce exactly one task, four immutable lifecycle events and one result: " +
      completedAiLedgerCounts);
  }
  const readOnlyCommerceStateAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE id='rpc-order-own')||'|'||(SELECT stock FROM products WHERE id='rpc-product-own')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-own') AS state;"]);
  if (!readOnlyCommerceStateAfter.includes("1|5|0") ||
      !readOnlyCommerceStateBefore.includes("1|5|0") ||
      readOnlyCommerceStateAfter !== readOnlyCommerceStateBefore) {
    throw new Error("AI read-only timeline adapter altered order, stock or commission state: before=" +
      readOnlyCommerceStateBefore + " after=" + readOnlyCommerceStateAfter);
  }
  console.log("[http-rpc-security] populated AI task history is visible only to its owning merchant; successful timeline read persisted one read task/result and four lifecycle events without commerce writes.");

  const ownerTaskEvents = await getServerFunction(listMyAiTaskStateEventsId, {
    cookie: "swenetr_session=rpc-session-merchant-a",
    data: { taskId: createdAiTaskId },
  });
  const otherMerchantTaskEvents = await getServerFunction(listMyAiTaskStateEventsId, {
    cookie: "swenetr_session=rpc-session-merchant-b",
    data: { taskId: createdAiTaskId },
  });
  if (ownerTaskEvents.response.status >= 500 ||
      !ownerTaskEvents.body.includes("events") ||
      !ownerTaskEvents.body.includes("read_result_persisted") ||
      otherMerchantTaskEvents.response.status >= 500 ||
      !otherMerchantTaskEvents.body.includes("events") ||
      otherMerchantTaskEvents.body.includes("read_result_persisted")) {
    throw new Error("AI task state-event RPC did not isolate populated event history to its owner: owner=" +
      ownerTaskEvents.body.slice(0, 1000) + " other=" + otherMerchantTaskEvents.body.slice(0, 1000));
  }

  const ownerTaskResult = await getServerFunction(getMyAiTaskResultId, {
    cookie: "swenetr_session=rpc-session-merchant-a",
    data: { taskId: createdAiTaskId },
  });
  const otherMerchantTaskResult = await getServerFunction(getMyAiTaskResultId, {
    cookie: "swenetr_session=rpc-session-merchant-b",
    data: { taskId: createdAiTaskId },
  });
  if (ownerTaskResult.response.status >= 500 ||
      !ownerTaskResult.body.includes(createdAiTaskId) ||
      ownerTaskResult.okValue !== true ||
      otherMerchantTaskResult.response.status >= 500 ||
      !otherMerchantTaskResult.body.includes("task_not_found") ||
      otherMerchantTaskResult.okValue === true) {
    throw new Error("AI task result RPC did not enforce owner-only result readback: owner=" +
      ownerTaskResult.body.slice(0, 1200) + " other=" + otherMerchantTaskResult.body.slice(0, 1200));
  }

  const nonAdminTaskAudit = await getServerFunction(getAiTaskAuditId, {
    cookie: "swenetr_session=rpc-session-merchant-a",
    data: { taskId: createdAiTaskId },
  });
  const financialOwnerTaskAudit = await getServerFunction(getAiTaskAuditId, {
    cookie: "swenetr_session=rpc-session-owner-policy",
    data: { taskId: createdAiTaskId },
  });
  const configuredAdminTaskAudit = await getServerFunction(getAiTaskAuditId, {
    cookie: "swenetr_session=rpc-session-admin-ai",
    data: { taskId: createdAiTaskId },
  });
  if (nonAdminTaskAudit.response.status >= 500 ||
      !nonAdminTaskAudit.body.includes("not_authorized") ||
      financialOwnerTaskAudit.response.status >= 500 ||
      !financialOwnerTaskAudit.body.includes("not_authorized") ||
      configuredAdminTaskAudit.response.status >= 500 ||
      configuredAdminTaskAudit.okValue !== true ||
      !configuredAdminTaskAudit.body.includes(createdAiTaskId) ||
      !configuredAdminTaskAudit.body.includes("read_result_persisted")) {
    throw new Error("AI task audit RPC did not enforce admin-only access while preserving configured-admin readback: merchant=" +
      nonAdminTaskAudit.body.slice(0, 800) + " owner=" + financialOwnerTaskAudit.body.slice(0, 800) +
      " admin=" + configuredAdminTaskAudit.body.slice(0, 1200));
  }
  console.log("[http-rpc-security] task event and result RPCs isolate populated read records to the owning merchant; full task audit is restricted to the dedicated AI admin identity.");

  const adminCannotPromoteReadTask = await postServerFunction(approveAiTaskId, {
    taskId: createdAiTaskId,
    approvalId: "rpc-ai-read-task-promotion-attempt",
    resourceType: "merchant_order",
    resourceId: "rpc-order-own",
    policyVersion: "rpc-test-policy-v1",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  }, { cookie: "swenetr_session=rpc-session-admin-ai" });
  if (adminCannotPromoteReadTask.response.status >= 500 ||
      !adminCannotPromoteReadTask.body.includes("approval_scope_mismatch")) {
    throw new Error("Configured AI admin was able to promote a read-mode task into an executable approval: HTTP " +
      adminCannotPromoteReadTask.response.status + " " + adminCannotPromoteReadTask.body.slice(0, 1000));
  }
  const aiLedgersAfterReadPromotionAttempt = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", aiLedgerCountSql]);
  if (!aiLedgersAfterReadPromotionAttempt.includes("1|4|1|0|0|0|0")) {
    throw new Error("Read-task approval promotion attempt changed approval or execution ledgers: " +
      aiLedgersAfterReadPromotionAttempt);
  }
  console.log("[http-rpc-security] even the configured AI admin cannot turn a read-only task into an executable approval; no approval or execution ledger rows were created.");

  const ownerLedgerReadStateBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT (SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;"]);
  const nonOwnerLedgerRead = await getServerFunction(ownerLedgerId, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (nonOwnerLedgerRead.response.status >= 500 || nonOwnerLedgerRead.okValue?.s !== 3) {
    throw new Error("Non-owner was not denied private Budget Surplus/owner-policy audit read: " + nonOwnerLedgerRead.body.slice(0, 900));
  }
  const aiAdminCannotReadOwnerLedger = await getServerFunction(ownerLedgerId, {
    cookie: "swenetr_session=rpc-session-admin-ai",
  });
  if (aiAdminCannotReadOwnerLedger.response.status >= 500 || aiAdminCannotReadOwnerLedger.okValue?.s !== 3) {
    throw new Error("AI admin identity crossed the separate owner financial-ledger boundary: " +
      aiAdminCannotReadOwnerLedger.body.slice(0, 900));
  }
  const unauthenticatedLedgerRead = await getServerFunction(ownerLedgerId);
  if (unauthenticatedLedgerRead.response.status >= 500 || unauthenticatedLedgerRead.okValue?.s !== 3) {
    throw new Error("Unauthenticated caller was not denied private Budget Surplus/owner-policy audit read: " + unauthenticatedLedgerRead.body.slice(0, 900));
  }
  const expiredSessionLedgerRead = await getServerFunction(ownerLedgerId, { cookie: "swenetr_session=rpc-session-expired" });
  if (expiredSessionLedgerRead.response.status >= 500 || expiredSessionLedgerRead.okValue?.s !== 3) {
    throw new Error("Expired session was not denied private Budget Surplus/owner-policy audit read: " + expiredSessionLedgerRead.body.slice(0, 900));
  }
  const configuredOwnerLedgerRead = await getServerFunction(ownerLedgerId, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (configuredOwnerLedgerRead.response.status >= 500 || configuredOwnerLedgerRead.okValue?.s !== 2) {
    throw new Error("Configured owner could not read the private owner policy ledger: " + configuredOwnerLedgerRead.body.slice(0, 900));
  }
  const ownerLedgerReadStateAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT (SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;"]);
  if (ownerLedgerReadStateAfter !== ownerLedgerReadStateBefore) {
    throw new Error("Private Budget Surplus ledger reads changed financial state: before=" + ownerLedgerReadStateBefore + " after=" + ownerLedgerReadStateAfter);
  }
  console.log("[http-rpc-security] private Budget Surplus ledger read denied unauthenticated/non-owner callers, allowed configured owner, and preserved financial row counts and surplus amount.");
  const ownerPolicyEnablePayload = {
    enabled: true,
    idempotencyKey: "10000000-0000-4000-8000-000000000020",
    reason: "Owner approved controlled project share exception test",
    confirmationPhrase: "تأكيد استثناء حصة المشروع",
  };
  const unauthorizedOwnerPolicy = await postServerFunction(ownerPolicyId, ownerPolicyEnablePayload, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (unauthorizedOwnerPolicy.response.status >= 500 || unauthorizedOwnerPolicy.okValue?.s !== 3) {
    throw new Error("Non-owner was not denied project-share policy mutation: " + unauthorizedOwnerPolicy.body.slice(0, 900));
  }

  const unauthenticatedOwnerPolicy = await postServerFunction(ownerPolicyId, ownerPolicyEnablePayload);
  if (unauthenticatedOwnerPolicy.response.status >= 500 || unauthenticatedOwnerPolicy.okValue?.s !== 3) {
    throw new Error("Unauthenticated project-share policy mutation was not denied: " + unauthenticatedOwnerPolicy.body.slice(0, 900));
  }

  const invalidOwnerPolicyConfirmation = await postServerFunction(ownerPolicyId, {
    ...ownerPolicyEnablePayload,
    idempotencyKey: "10000000-0000-4000-8000-000000000022",
    confirmationPhrase: "wrong confirmation",
  }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (
    invalidOwnerPolicyConfirmation.response.status >= 500 ||
    !(invalidOwnerPolicyConfirmation.response.status >= 400 && invalidOwnerPolicyConfirmation.response.status < 500) &&
      invalidOwnerPolicyConfirmation.okValue?.s !== 3
  ) {
    throw new Error("Owner policy mutation accepted a missing/incorrect confirmation phrase: " + invalidOwnerPolicyConfirmation.body.slice(0, 900));
  }
  const initialOwnerPolicyState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT enabled||'|'||version||'|'||(SELECT COUNT(*) FROM owner_policy_audit_events) AS state FROM owner_policy_settings WHERE policy_key='project_share_exception';"]);
  if (!initialOwnerPolicyState.includes("0|0|0")) {
    throw new Error("Denied owner policy mutation changed the setting or audit history: " + initialOwnerPolicyState);
  }

  const ownerPolicyEnabled = await postServerFunction(ownerPolicyId, ownerPolicyEnablePayload, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerPolicyEnabled.response.status >= 500 || ownerPolicyEnabled.okValue?.s !== 2) {
    throw new Error("Configured owner could not enable the explicitly confirmed policy: " + ownerPolicyEnabled.body.slice(0, 1000));
  }
  const enabledOwnerPolicyState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT enabled||'|'||version||'|'||(SELECT COUNT(*) FROM owner_policy_audit_events) AS state FROM owner_policy_settings WHERE policy_key='project_share_exception';"]);
  if (!enabledOwnerPolicyState.includes("1|1|1")) {
    throw new Error("Owner policy enable did not atomically persist state and one audit event: " + enabledOwnerPolicyState);
  }

  const ownerPolicyRetry = await postServerFunction(ownerPolicyId, ownerPolicyEnablePayload, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerPolicyRetry.response.status >= 500 || ownerPolicyRetry.okValue?.s !== 2) {
    throw new Error("Owner policy idempotent retry did not succeed: " + ownerPolicyRetry.body.slice(0, 900));
  }
  const ownerPolicyRetryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT enabled||'|'||version||'|'||(SELECT COUNT(*) FROM owner_policy_audit_events) AS state FROM owner_policy_settings WHERE policy_key='project_share_exception';"]);
  if (!ownerPolicyRetryState.includes("1|1|1")) {
    throw new Error("Idempotent owner policy retry created a duplicate event or changed state: " + ownerPolicyRetryState);
  }

  const ownerPolicyConflict = await postServerFunction(ownerPolicyId, {
    ...ownerPolicyEnablePayload,
    enabled: false,
    reason: "Conflicting reuse of same owner policy key",
  }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerPolicyConflict.response.status >= 500 || ownerPolicyConflict.okValue?.s !== 3) {
    throw new Error("Conflicting owner policy idempotency-key reuse was not rejected: " + ownerPolicyConflict.body.slice(0, 900));
  }

  const ownerPolicyDisable = await postServerFunction(ownerPolicyId, {
    enabled: false,
    idempotencyKey: "10000000-0000-4000-8000-000000000021",
    reason: "Owner explicitly disabled controlled project share exception test",
    confirmationPhrase: "تأكيد استثناء حصة المشروع",
  }, { cookie: "swenetr_session=rpc-session-owner-policy" });
  if (ownerPolicyDisable.response.status >= 500 || ownerPolicyDisable.okValue?.s !== 2) {
    throw new Error("Configured owner could not disable the explicitly confirmed policy: " + ownerPolicyDisable.body.slice(0, 900));
  }
  const disabledOwnerPolicyState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT enabled||'|'||version||'|'||(SELECT COUNT(*) FROM owner_policy_audit_events) AS state FROM owner_policy_settings WHERE policy_key='project_share_exception';"]);
  if (!disabledOwnerPolicyState.includes("0|2|2")) {
    throw new Error("Owner policy disable did not preserve sequential state/audit history: " + disabledOwnerPolicyState);
  }

  const ownerPolicyFinancialStateAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT (SELECT COUNT(*) FROM budget_surplus_entries)||'|'||(SELECT COUNT(*) FROM budget_surplus_tahawy_entries)||'|'||(SELECT COUNT(*) FROM commission_allocations)||'|'||(SELECT COUNT(*) FROM referral_tree_rewards)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards)||'|'||(SELECT COUNT(*) FROM association_pool_rewards) AS state;"]);
  const financialStateBefore = ownerPolicyFinancialStateBefore.match(/0\|0\|0\|0\|0\|0/);
  const financialStateAfter = ownerPolicyFinancialStateAfter.match(/0\|0\|0\|0\|0\|0/);
  if (!financialStateBefore || !financialStateAfter) {
    throw new Error("Owner policy mutation altered or unexpectedly found financial ledger rows: before=" + ownerPolicyFinancialStateBefore + " after=" + ownerPolicyFinancialStateAfter);
  }
  console.log("[http-rpc-security] owner policy mutation verified configured-owner authorization, non-owner denial, audit atomicity, idempotent replay/conflict handling, explicit disable, and financial-ledger isolation.");

  const failedRegistration = await postServerFunction(registerId, {
    fullName: "Rollback Registration",
    email: "rpc-register-failure@example.invalid",
    password: "RPC-Test-Password-123!",
    role: "customer",
    referralCode: "",
  });
  if (failedRegistration.response.status < 400 && failedRegistration.okValue?.s === 2) {
    throw new Error("Registration unexpectedly succeeded despite the forced session INSERT failure.");
  }
  const registrationRollback = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN (SELECT COUNT(*) FROM users WHERE email='rpc-register-failure@example.invalid')=0 AND (SELECT COUNT(*) FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='rpc-register-failure@example.invalid')=0 THEN 'rolled-back' ELSE 'partial' END AS state;"]);
  if (!registrationRollback.includes("rolled-back")) throw new Error("Failed registration left an account/session behind: " + registrationRollback);
  console.log("[http-rpc-security] forced initial-session failure rolled back account creation.");

  const registrationPassword = "RPC-Test-Password-123!";
  const registration = await postServerFunction(registerId, {
    fullName: "RPC Registered Customer",
    email: "rpc-register@example.invalid",
    password: registrationPassword,
    role: "customer",
    referralCode: "",
  });
  if (registration.response.status >= 500 || !(registration.okValue?.t === 2 && registration.okValue?.s === 2)) {
    throw new Error("Registration RPC failed: HTTP " + registration.response.status + " " + registration.body.slice(0, 1000));
  }
  const registrationCookie = registration.response.headers.get("set-cookie") ?? "";
  const registrationToken = registrationCookie.match(/swenetr_session=([^;]+)/)?.[1];
  if (!registrationToken || !registrationCookie.includes("Max-Age=2592000")) {
    throw new Error("Registration did not issue a persistent session cookie: " + registrationCookie);
  }
  if (!/^[a-f0-9-]+$/i.test(decodeURIComponent(registrationToken))) throw new Error("Registration returned a malformed session token.");
  const registrationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN EXISTS (SELECT 1 FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.email='rpc-register@example.invalid' AND s.id='" + decodeURIComponent(registrationToken) + "') THEN 'account-session-ok' ELSE 'account-session-missing' END AS state;"]);
  if (!registrationState.includes("account-session-ok")) throw new Error("Registration cookie does not match the persisted account/session: " + registrationState);
  console.log("[http-rpc-security] registration created account+session atomically and issued the matching cookie.");

  const login = await postServerFunction(loginId, { email: "rpc-register@example.invalid", password: registrationPassword });
  if (login.response.status >= 500 || !(login.okValue?.t === 2 && login.okValue?.s === 2)) {
    throw new Error("Login RPC failed for the freshly registered account: HTTP " + login.response.status + " " + login.body.slice(0, 1000));
  }
  const loginCookie = login.response.headers.get("set-cookie") ?? "";
  const loginToken = loginCookie.match(/swenetr_session=([^;]+)/)?.[1];
  if (!loginToken || !loginCookie.includes("Max-Age=2592000")) throw new Error("Login did not issue a persistent session cookie: " + loginCookie);
  if (!/^[a-f0-9-]+$/i.test(decodeURIComponent(loginToken))) throw new Error("Login returned a malformed session token.");
  const loginState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN EXISTS (SELECT 1 FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.email='rpc-register@example.invalid' AND s.id='" + decodeURIComponent(loginToken) + "') THEN 'login-session-ok' ELSE 'login-session-missing' END AS state;"]);
  if (!loginState.includes("login-session-ok")) throw new Error("Login cookie does not match the persisted account/session: " + loginState);
  console.log("[http-rpc-security] login verified the password and issued a persisted session cookie.");

  const missingIpLogin = await postServerFunction(loginId, { email: "rpc-register@example.invalid", password: registrationPassword }, { clientIp: "" });
  if (missingIpLogin.response.status >= 500 || !(missingIpLogin.okValue?.t === 2 && missingIpLogin.okValue?.s === 3)) {
    throw new Error("Login did not fail closed when cf-connecting-ip was empty: HTTP " + missingIpLogin.response.status + " " + missingIpLogin.body.slice(0, 800));
  }
  const missingIpSessionState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN COUNT(*)=2 THEN 'two-sessions' ELSE 'wrong-session-count' END AS state FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.email='rpc-register@example.invalid';"]);
  if (!missingIpSessionState.includes("two-sessions")) throw new Error("Missing-IP login unexpectedly created a session: " + missingIpSessionState);
  console.log("[http-rpc-security] login failed closed on an empty client-IP header without creating a session.");

  const checkoutPayloads = [
    { productId: "rpc-product-checkout", customerName: "Concurrent Customer", phone: "01000000000", address: "Local integration test", quantity: 1, referralCode: "", idempotencyKey: "10000000-0000-4000-8000-000000000001" },
    { productId: "rpc-product-checkout", customerName: "Concurrent Customer", phone: "01000000000", address: "Local integration test", quantity: 1, referralCode: "", idempotencyKey: "10000000-0000-4000-8000-000000000002" },
  ];
  const checkoutSettled = await Promise.allSettled(checkoutPayloads.map((payload) => postServerFunction(placeOrderId, payload)));
  const checkoutTransportErrors = checkoutSettled.filter((result) => result.status === "rejected").map((result) => String(result.reason));
  if (checkoutTransportErrors.length) throw new Error("Concurrent checkout RPC transport failed: " + JSON.stringify(checkoutTransportErrors) + "; Worker logs: " + logStream.join("").slice(-10000));
  const checkoutResults = checkoutSettled.map((result) => result.value);
  if (checkoutResults.some((result) => result.response.status >= 500 || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s)))) {
    throw new Error("Concurrent checkout returned an unexpected HTTP/RPC result: " + JSON.stringify(checkoutResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 800), ok: result.okValue }))));
  }
  const checkoutWinners = checkoutResults.filter((result) => result.okValue?.s === 2).length;
  const checkoutStateQuery = "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-checkout')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-checkout') AS state FROM products WHERE id='rpc-product-checkout';";
  const checkoutState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", checkoutStateQuery]);
  if (checkoutWinners !== 1 || !checkoutState.includes("0|1|1")) {
    throw new Error("Checkout final-unit race violated stock/order/event conservation: winners=" + checkoutWinners + "; state=" + checkoutState + "; responses=" + JSON.stringify(checkoutResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 500), ok: result.okValue }))));
  }
  const winningIndex = checkoutResults.findIndex((result) => result.okValue?.s === 2);
  const checkoutRetry = await postServerFunction(placeOrderId, checkoutPayloads[winningIndex]);
  if (checkoutRetry.response.status >= 500 || !(checkoutRetry.okValue?.t === 2 && checkoutRetry.okValue?.s === 2)) {
    throw new Error("Idempotent checkout retry was not accepted: HTTP " + checkoutRetry.response.status + " " + checkoutRetry.body.slice(0, 800));
  }
  const checkoutRetryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", checkoutStateQuery]);
  if (!checkoutRetryState.includes("0|1|1")) throw new Error("Idempotent checkout retry changed stock/orders/events: " + checkoutRetryState);
  console.log("[http-rpc-security] concurrent checkout sold the final unit once; idempotent retry did not reserve stock again.");

  // Exercise concurrent requests carrying the exact same idempotency key against
  // the actual Worker/D1 path, using a separate disposable product with stock > 1.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES ('rpc-product-same-key','rpc-merchant-a','RPC same-key fixture',1000,'EGP',3,'active');"]);
  const sameKeyPayload = {
    productId: "rpc-product-same-key",
    customerName: "Same Key Customer",
    phone: "01000000000",
    address: "Local integration test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "10000000-0000-4000-8000-000000000008",
  };
  const sameKeySettled = await Promise.allSettled([
    postServerFunction(placeOrderId, sameKeyPayload),
    postServerFunction(placeOrderId, sameKeyPayload),
  ]);
  const sameKeyTransportErrors = sameKeySettled.filter((result) => result.status === "rejected").map((result) => String(result.reason));
  if (sameKeyTransportErrors.length) {
    throw new Error("Concurrent same-key checkout transport failed: " + JSON.stringify(sameKeyTransportErrors) + "; Worker logs: " + logStream.join("").slice(-10000));
  }
  const sameKeyResults = sameKeySettled.map((result) => result.value);
  if (sameKeyResults.some((result) => result.response.status >= 500 || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s)))) {
    throw new Error("Concurrent same-key checkout returned an unexpected HTTP/RPC result: " + JSON.stringify(sameKeyResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 800), ok: result.okValue }))));
  }
  const sameKeyStateQuery = "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-same-key')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-same-key') AS state FROM products WHERE id='rpc-product-same-key';";
  const sameKeyState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", sameKeyStateQuery]);
  if (!sameKeyState.includes("2|1|1") || sameKeyResults.some((result) => result.okValue?.s !== 2)) {
    throw new Error("Concurrent same-key retry did not converge to one confirmed order/event and one stock decrement: state=" + sameKeyState + "; responses=" + JSON.stringify(sameKeyResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 500), ok: result.okValue }))));
  }
  const mismatchedSameKey = await postServerFunction(placeOrderId, {
    ...sameKeyPayload,
    customerName: "Different Customer",
  });
  if (mismatchedSameKey.response.status >= 500 || !(mismatchedSameKey.okValue?.t === 2 && mismatchedSameKey.okValue?.s === 3)) {
    throw new Error("Reusing an order idempotency key with a mismatched payload was not rejected: HTTP " + mismatchedSameKey.response.status + " " + mismatchedSameKey.body.slice(0, 800));
  }
  const afterMismatchState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", sameKeyStateQuery]);
  if (!afterMismatchState.includes("2|1|1")) {
    throw new Error("Mismatched same-key request mutated inventory/order/event state: " + afterMismatchState);
  }
  console.log("[http-rpc-security] concurrent same-key requests converged to one order; mismatched-payload key reuse was rejected without changing state.");

  // Simulate a transport that drops the response only after the Worker has
  // completed the request and returned its upstream response. Retry must replay
  // the committed order rather than decrement stock or create a second event.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO products (id,owner_id,title,price_minor,currency,stock,status) VALUES ('rpc-product-response-loss','rpc-merchant-a','RPC response-loss fixture',1000,'EGP',1,'active');"]);
  responseDropProxy = createServer((incoming, outgoing) => {
    const upstream = httpRequest({
      hostname: "127.0.0.1",
      port: 8803,
      path: incoming.url,
      method: incoming.method,
      headers: { ...incoming.headers, host: "127.0.0.1:8803" },
    }, (upstreamResponse) => {
      upstreamResponse.resume();
      upstreamResponse.on("end", () => {
        outgoing.destroy();
        responseDropProxy.close();
      });
    });
    upstream.on("error", () => outgoing.destroy());
    incoming.pipe(upstream);
  });
  const responseDropProxyClosed = new Promise((resolve) => responseDropProxy.once("close", resolve));
  await new Promise((resolve, reject) => {
    responseDropProxy.once("error", reject);
    responseDropProxy.listen(0, "127.0.0.1", resolve);
  });
  const proxyAddress = responseDropProxy.address();
  if (!proxyAddress || typeof proxyAddress === "string") throw new Error("Response-drop proxy did not bind a TCP port.");
  const responseLossPayload = { productId: "rpc-product-response-loss", customerName: "Response Loss Customer", phone: "01000000000", address: "Local integration test", quantity: 1, referralCode: "", idempotencyKey: "10000000-0000-4000-8000-000000000010" };
  let responseWasDropped = false;
  try {
    await postServerFunction(placeOrderId, responseLossPayload, { endpoint: "http://127.0.0.1:" + proxyAddress.port });
  } catch {
    responseWasDropped = true;
  }
  if (!responseWasDropped) throw new Error("Response-loss proxy unexpectedly delivered the checkout response.");
  await responseDropProxyClosed;
  responseDropProxy = undefined;
  const responseLossRetry = await postServerFunction(placeOrderId, responseLossPayload);
  if (responseLossRetry.response.status >= 500 || !(responseLossRetry.okValue?.t === 2 && responseLossRetry.okValue?.s === 2)) {
    throw new Error("Retry after a dropped post-commit response did not reconcile the existing order: HTTP " + responseLossRetry.response.status + " " + responseLossRetry.body.slice(0, 800));
  }
  const responseLossState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-response-loss')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-response-loss') AS state FROM products WHERE id='rpc-product-response-loss';"]);
  if (!responseLossState.includes("0|1|1")) throw new Error("Retry after response loss duplicated the order/event or changed stock more than once: " + responseLossState);

  const mismatchedRouteRetry = await postServerFunction(placeOrderId, {
    ...responseLossPayload,
    stockoutRouteId: "rpc-missing-stockout-route",
  });
  if (mismatchedRouteRetry.response.status >= 500 || !(mismatchedRouteRetry.okValue?.t === 2 && mismatchedRouteRetry.okValue?.s === 3)) {
    throw new Error("Same-key retry with a different stockout route was not rejected: HTTP " + mismatchedRouteRetry.response.status + " " + mismatchedRouteRetry.body.slice(0, 800));
  }
  const mismatchedRouteRetryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-response-loss')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-response-loss') AS state FROM products WHERE id='rpc-product-response-loss';"]);
  if (!mismatchedRouteRetryState.includes("0|1|1")) throw new Error("Mismatched stockout-route retry changed the already committed order state: " + mismatchedRouteRetryState);
  console.log("[http-rpc-security] idempotency replay with a changed stockout route was rejected without extra order/event or stock mutation.");

  console.log("[http-rpc-security] dropped post-commit HTTP response; same-key retry reconciled one order/event and one stock decrement.");

  const failedCheckoutPayload = { productId: "rpc-product-insert-failure", customerName: "Rollback Customer", phone: "01000000000", address: "Local integration test", quantity: 1, referralCode: "", idempotencyKey: "10000000-0000-4000-8000-000000000003" };
  const failedCheckout = await postServerFunction(placeOrderId, failedCheckoutPayload);
  if (failedCheckout.response.status >= 500 || !(failedCheckout.okValue?.t === 2 && failedCheckout.okValue?.s === 3)) {
    throw new Error("Injected order INSERT failure did not return a rejected checkout result: HTTP " + failedCheckout.response.status + " " + failedCheckout.body.slice(0, 800));
  }
  const rollbackState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-insert-failure')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-insert-failure') AS state FROM products WHERE id='rpc-product-insert-failure';"]);
  if (!rollbackState.includes("1|0|0")) throw new Error("Injected order INSERT failure left partial stock/order/event writes: " + rollbackState);
  console.log("[http-rpc-security] injected checkout INSERT failure rolled back stock, order, and event atomically.");
  
  const missingCreationEventPayload = { productId: "rpc-product-event-failure", customerName: "Missing Event Customer", phone: "01000000000", address: "Local integration test", quantity: 1, referralCode: "", idempotencyKey: "10000000-0000-4000-8000-000000000009" };
  const missingCreationEvent = await postServerFunction(placeOrderId, missingCreationEventPayload);
  if (missingCreationEvent.response.status >= 500 || !(missingCreationEvent.okValue?.t === 2 && missingCreationEvent.okValue?.s === 3)) {
    throw new Error("Checkout with a suppressed creation event was not rejected safely: HTTP " + missingCreationEvent.response.status + " " + missingCreationEvent.body.slice(0, 800));
  }
  const missingEventState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-event-failure')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-event-failure') AS state FROM products WHERE id='rpc-product-event-failure';"]);
  if (!missingEventState.includes("1|0|0")) throw new Error("Suppressed creation event did not force atomic checkout rollback: " + missingEventState);
  console.log("[http-rpc-security] suppressed creation event forced checkout rollback; no order or stock decrement was committed.");

  const stockoutLedgerBeforeUnauthenticatedAttempt = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral') AS state;"]);
  const unauthenticatedStockoutRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-checkout",
    receivingProductId: "rpc-product-checkout",
    idempotencyKey: "10000000-0000-4000-8000-000000000024",
  });
  if (unauthenticatedStockoutRoute.response.status >= 500 || !(unauthenticatedStockoutRoute.okValue?.t === 2 && unauthenticatedStockoutRoute.okValue?.s === 3)) {
    throw new Error("Unauthenticated caller was not denied stockout route creation: HTTP " + unauthenticatedStockoutRoute.response.status + " " + unauthenticatedStockoutRoute.body.slice(0, 800));
  }
  const unauthenticatedCandidates = await postServerFunction(listStockoutReferralCandidatesId, {
    originalProductId: "rpc-product-checkout",
  });
  if (unauthenticatedCandidates.response.status >= 500 || unauthenticatedCandidates.okValue?.s !== 2) {
    throw new Error("Unauthenticated stockout candidate lookup did not fail closed: HTTP " + unauthenticatedCandidates.response.status + " " + unauthenticatedCandidates.body.slice(0, 800));
  }
  const stockoutLedgerAfterUnauthenticatedAttempt = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral') AS state;"]);
  if (!stockoutLedgerBeforeUnauthenticatedAttempt.includes("0|0") ||
      !stockoutLedgerAfterUnauthenticatedAttempt.includes("0|0")) {
    throw new Error("Unauthenticated stockout RPC changed route or notification ledger state: before=" + stockoutLedgerBeforeUnauthenticatedAttempt + " after=" + stockoutLedgerAfterUnauthenticatedAttempt);
  }
  console.log("[http-rpc-security] unauthenticated stockout route creation was denied; candidate lookup failed closed and both left route/notification ledgers unchanged.");

  const authenticatedStockoutLedgerBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral') AS state;"]);
  const invalidAuthenticatedStockoutRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-checkout",
    receivingProductId: "rpc-product-checkout",
    idempotencyKey: "10000000-0000-4000-8000-000000000025",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (invalidAuthenticatedStockoutRoute.response.status >= 500 ||
      !(invalidAuthenticatedStockoutRoute.okValue?.t === 2 && invalidAuthenticatedStockoutRoute.okValue?.s === 3)) {
    throw new Error("Authenticated merchant was allowed to route a product to itself or received an unsafe failure: HTTP " + invalidAuthenticatedStockoutRoute.response.status + " " + invalidAuthenticatedStockoutRoute.body.slice(0, 800));
  }
  const authenticatedCandidates = await postServerFunction(listStockoutReferralCandidatesId, {
    originalProductId: "rpc-product-checkout",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (authenticatedCandidates.response.status >= 500 || authenticatedCandidates.okValue?.s !== 2) {
    throw new Error("Ineligible origin product did not produce a safe empty stockout-candidate result: HTTP " + authenticatedCandidates.response.status + " " + authenticatedCandidates.body.slice(0, 800));
  }
  const foreignOriginRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-checkout",
    receivingProductId: "rpc-product-checkout",
    idempotencyKey: "10000000-0000-4000-8000-000000000026",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (foreignOriginRoute.response.status >= 500 ||
      !(foreignOriginRoute.okValue?.t === 2 && foreignOriginRoute.okValue?.s === 3)) {
    throw new Error("Authenticated merchant was allowed to create a route for another merchant's origin product: HTTP " + foreignOriginRoute.response.status + " " + foreignOriginRoute.body.slice(0, 800));
  }
  const foreignOriginCandidates = await postServerFunction(listStockoutReferralCandidatesId, {
    originalProductId: "rpc-product-checkout",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (foreignOriginCandidates.response.status >= 500 || foreignOriginCandidates.okValue?.s !== 2) {
    throw new Error("Authenticated merchant could not safely query an origin product owned by another merchant: HTTP " + foreignOriginCandidates.response.status + " " + foreignOriginCandidates.body.slice(0, 800));
  }
  const authenticatedStockoutLedgerAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral') AS state;"]);
  if (!authenticatedStockoutLedgerBefore.includes("0|0") || !authenticatedStockoutLedgerAfter.includes("0|0")) {
    throw new Error("Rejected authenticated stockout route changed route/notification ledgers: before=" + authenticatedStockoutLedgerBefore + " after=" + authenticatedStockoutLedgerAfter);
  }
  console.log("[http-rpc-security] authenticated self-routing/ineligible origin was rejected safely; no route or notification records were created.");

  const underqualifiedStockoutLedgerBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral') AS state;"]);
  const underqualifiedStockoutRoute = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-underqualified",
    receivingProductId: "rpc-product-stockout-underqualified-receiver",
    idempotencyKey: "10000000-0000-4000-8000-000000000032",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (underqualifiedStockoutRoute.response.status >= 500 ||
      !(underqualifiedStockoutRoute.okValue?.t === 2 && underqualifiedStockoutRoute.okValue?.s === 3)) {
    throw new Error("Origin with only two fulfilled sales was not safely rejected: HTTP " +
      underqualifiedStockoutRoute.response.status + " " + underqualifiedStockoutRoute.body.slice(0, 800));
  }
  const underqualifiedStockoutEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE merchant_id='rpc-merchant-a' AND canonical_product_id='rpc-canonical-stockout-underqualified' AND status='fulfilled')||'|'||(SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral');"]);
  const underqualifiedStockoutLedgerAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral') AS state;"]);
  if (!underqualifiedStockoutEvidence.includes("2|0|0") ||
      underqualifiedStockoutLedgerBefore !== underqualifiedStockoutLedgerAfter) {
    throw new Error("Two-sale ineligible origin unexpectedly created route/notification state: evidence=" +
      underqualifiedStockoutEvidence + "; before=" + underqualifiedStockoutLedgerBefore +
      "; after=" + underqualifiedStockoutLedgerAfter);
  }
  console.log("[http-rpc-security] Worker RPC rejected an otherwise verified, matching, zero-stock origin with only two fulfilled sales and preserved both ledgers.");



  const invalidStockoutReceiverBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral');"]);
  for (const invalidReceiver of [
    { productId: "rpc-product-stockout-wrong-identity", label: "different canonical identity" },
    { productId: "rpc-product-stockout-unavailable", label: "unavailable stock" },
  ]) {
    const invalidReceiverResult = await postServerFunction(createStockoutReferralId, {
      originalProductId: "rpc-product-stockout-origin",
      receivingProductId: invalidReceiver.productId,
      idempotencyKey: invalidReceiver.productId === "rpc-product-stockout-wrong-identity"
        ? "10000000-0000-4000-8000-000000000035"
        : "10000000-0000-4000-8000-000000000036",
    }, { cookie: "swenetr_session=rpc-session-merchant-a" });
    if (invalidReceiverResult.response.status >= 500 ||
        !(invalidReceiverResult.okValue?.t === 2 && invalidReceiverResult.okValue?.s === 3)) {
      throw new Error("Stockout route accepted a receiver with " + invalidReceiver.label + ": HTTP " +
        invalidReceiverResult.response.status + " " + invalidReceiverResult.body.slice(0, 800));
    }
  }
  const invalidStockoutReceiverAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral');"]);
  if (invalidStockoutReceiverBefore !== invalidStockoutReceiverAfter) {
    throw new Error("Invalid canonical identity or unavailable receiver changed route/notification ledgers: before=" +
      invalidStockoutReceiverBefore + "; after=" + invalidStockoutReceiverAfter);
  }
  console.log("[http-rpc-security] Worker RPC rejected different-canonical-identity and unavailable stockout receivers without ledger writes.");


  const unverifiedOriginEligibilityEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT verification_status||'|'||(SELECT COUNT(*) FROM orders WHERE merchant_id='rpc-merchant-a' AND canonical_product_id='rpc-canonical-stockout-unverified' AND status='fulfilled') FROM canonical_product_identities WHERE id='rpc-canonical-stockout-unverified';"]);
  if (!unverifiedOriginEligibilityEvidence.includes("pending|3")) {
    throw new Error("Unverified-origin negative fixture is not otherwise eligible by fulfilled-sale count: " + unverifiedOriginEligibilityEvidence);
  }
  const unverifiedOriginLedgerBefore = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral');"]);
  const unverifiedOriginResult = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-unverified-origin",
    receivingProductId: "rpc-product-stockout-receiver",
    idempotencyKey: "10000000-0000-4000-8000-000000000037",
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (unverifiedOriginResult.response.status >= 500 ||
      !(unverifiedOriginResult.okValue?.t === 2 && unverifiedOriginResult.okValue?.s === 3)) {
    throw new Error("Stockout route accepted an origin with an unverified canonical identity: HTTP " +
      unverifiedOriginResult.response.status + " " + unverifiedOriginResult.body.slice(0, 800));
  }
  const unverifiedOriginLedgerAfter = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes)||'|'||(SELECT COUNT(*) FROM user_notifications WHERE kind='stockout_referral');"]);
  if (unverifiedOriginLedgerBefore !== unverifiedOriginLedgerAfter) {
    throw new Error("Unverified canonical origin changed route/notification ledgers: before=" +
      unverifiedOriginLedgerBefore + "; after=" + unverifiedOriginLedgerAfter);
  }
  console.log("[http-rpc-security] Worker RPC rejected an unverified canonical origin without ledger writes.");

  // Drop the real Worker response after its route batch commits, then retry the
  // exact request through the normal endpoint to exercise ambiguous client outcome.
  responseDropProxy = createServer((incoming, outgoing) => {
    const upstream = httpRequest({
      hostname: "127.0.0.1",
      port: 8803,
      path: incoming.url,
      method: incoming.method,
      headers: { ...incoming.headers, host: "127.0.0.1:8803" },
    }, (upstreamResponse) => {
      upstreamResponse.resume();
      upstreamResponse.on("end", () => {
        outgoing.destroy();
        responseDropProxy.close();
      });
    });
    upstream.on("error", () => outgoing.destroy());
    incoming.pipe(upstream);
  });
  const stockoutResponseDropProxyClosed = new Promise((resolve) => responseDropProxy.once("close", resolve));
  await new Promise((resolve, reject) => {
    responseDropProxy.once("error", reject);
    responseDropProxy.listen(0, "127.0.0.1", resolve);
  });
  const stockoutProxyAddress = responseDropProxy.address();
  if (!stockoutProxyAddress || typeof stockoutProxyAddress === "string") {
    throw new Error("Stockout response-drop proxy did not bind a TCP port.");
  }
  const stockoutResponseLossPayload = {
    originalProductId: "rpc-product-stockout-response-loss-origin",
    receivingProductId: "rpc-product-stockout-receiver",
    idempotencyKey: "10000000-0000-4000-8000-000000000038",
  };
  let stockoutResponseWasDropped = false;
  try {
    await postServerFunction(createStockoutReferralId, stockoutResponseLossPayload, {
      endpoint: "http://127.0.0.1:" + stockoutProxyAddress.port,
      cookie: "swenetr_session=rpc-session-merchant-a",
    });
  } catch {
    stockoutResponseWasDropped = true;
  }
  if (!stockoutResponseWasDropped) {
    throw new Error("Stockout response-drop proxy unexpectedly delivered the Worker response.");
  }
  await stockoutResponseDropProxyClosed;
  responseDropProxy = undefined;
  const stockoutResponseLossCommittedState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000038' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL)||'|'||(SELECT attempt_no||'|'||route_status||'|'||receiving_merchant_id FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000038') FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000038';"]);
  if (!stockoutResponseLossCommittedState.includes("1|2|1|restock_notified|rpc-merchant-b")) {
    throw new Error("Dropped Worker response did not leave exactly one committed stockout route and two notifications: " + stockoutResponseLossCommittedState);
  }
  const stockoutResponseLossRetry = await postServerFunction(createStockoutReferralId, stockoutResponseLossPayload, {
    cookie: "swenetr_session=rpc-session-merchant-a",
  });
  if (stockoutResponseLossRetry.response.status >= 500 ||
      !(stockoutResponseLossRetry.okValue?.t === 2 && stockoutResponseLossRetry.okValue?.s === 2)) {
    throw new Error("Retry after true stockout transport response loss did not reconcile: HTTP " +
      stockoutResponseLossRetry.response.status + " " + stockoutResponseLossRetry.body.slice(0, 800));
  }
  const stockoutResponseLossFinalState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000038' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000038';"]);
  if (!stockoutResponseLossFinalState.includes("1|2")) {
    throw new Error("Stockout retry after true response loss duplicated the route or notifications: " + stockoutResponseLossFinalState);
  }
  console.log("[http-rpc-security] dropped the real post-commit stockout Worker response; same-key retry reconciled one route and two notifications.");

  const stockoutSuccessKey = "10000000-0000-4000-8000-000000000027";
  const concurrentStockoutCreates = await Promise.allSettled([
    postServerFunction(createStockoutReferralId, {
      originalProductId: "rpc-product-stockout-origin",
      receivingProductId: "rpc-product-stockout-receiver",
      idempotencyKey: stockoutSuccessKey,
    }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(createStockoutReferralId, {
      originalProductId: "rpc-product-stockout-origin",
      receivingProductId: "rpc-product-stockout-receiver",
      idempotencyKey: stockoutSuccessKey,
    }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  const concurrentStockoutTransportErrors = concurrentStockoutCreates
    .filter((attempt) => attempt.status === "rejected")
    .map((attempt) => String(attempt.reason));
  if (concurrentStockoutTransportErrors.length) {
    throw new Error("Concurrent same-key stockout route requests failed at transport: " + JSON.stringify(concurrentStockoutTransportErrors));
  }
  const concurrentStockoutResults = concurrentStockoutCreates.map((attempt) => attempt.value);
  if (concurrentStockoutResults.some((result) => result.response.status >= 500 ||
      !(result.okValue?.t === 2 && result.okValue?.s === 2))) {
    throw new Error("Concurrent same-key stockout route requests did not both reconcile successfully: " +
      JSON.stringify(concurrentStockoutResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 800), ok: result.okValue }))));
  }
  // The transport wrapper exposes the serialized result envelope, so assert the
  // durable database outcome below rather than inspecting an un-decoded payload field.
  const stockoutSuccessState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT r.route_status||'|'||r.attempt_no||'|'||r.confirmed_fulfilled_sales||'|'||(SELECT COUNT(*) FROM user_notifications n WHERE n.route_id=r.id AND n.kind='stockout_referral' AND n.user_id IN (r.original_merchant_id,r.receiving_merchant_id)) AS state FROM stockout_referral_routes r WHERE r.idempotency_key='10000000-0000-4000-8000-000000000027';"]);
  if (!stockoutSuccessState.includes("restock_notified|1|3|2")) throw new Error("Eligible route did not persist its expected route state and paired notifications: " + stockoutSuccessState);
  const stockoutReplay = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin",
    receivingProductId: "rpc-product-stockout-receiver",
    idempotencyKey: stockoutSuccessKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (stockoutReplay.response.status >= 500 || !(stockoutReplay.okValue?.t === 2 && stockoutReplay.okValue?.s === 2)) {
    throw new Error("Completed stockout route retry did not reconcile idempotently: HTTP " + stockoutReplay.response.status + " " + stockoutReplay.body.slice(0, 800));
  }
  const stockoutReplayCount = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000027')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000027' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL) AS state;"]);
  if (!stockoutReplayCount.includes("1|2")) throw new Error("Stockout route replay duplicated route or recipient notifications: " + stockoutReplayCount);

  // Reusing a completed idempotency key with a different origin must fail closed.
  const mismatchedStockoutReplay = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-checkout",
    receivingProductId: "rpc-product-stockout-receiver",
    idempotencyKey: stockoutSuccessKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (mismatchedStockoutReplay.response.status >= 500 ||
      !(mismatchedStockoutReplay.okValue?.t === 2 && mismatchedStockoutReplay.okValue?.s === 3)) {
    throw new Error("Stockout idempotency key was accepted for a different origin payload: HTTP " +
      mismatchedStockoutReplay.response.status + " " + mismatchedStockoutReplay.body.slice(0, 800));
  }
  const mismatchedStockoutReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000027')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000027' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL) AS state;"]);
  if (!mismatchedStockoutReplayState.includes("1|2")) {
    throw new Error("Mismatched stockout replay changed the durable route or notification ledger: " + mismatchedStockoutReplayState);
  }
  // The receiving product is part of the idempotent request identity too.
  const mismatchedReceiverReplay = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-origin",
    receivingProductId: "rpc-product-checkout",
    idempotencyKey: stockoutSuccessKey,
  }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (mismatchedReceiverReplay.response.status >= 500 ||
      !(mismatchedReceiverReplay.okValue?.t === 2 && mismatchedReceiverReplay.okValue?.s === 3)) {
    throw new Error("Stockout idempotency key was accepted for a different receiving product: HTTP " +
      mismatchedReceiverReplay.response.status + " " + mismatchedReceiverReplay.body.slice(0, 800));
  }
  const mismatchedReceiverReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000027')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000027' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL) AS state;"]);
  if (!mismatchedReceiverReplayState.includes("1|2")) {
    throw new Error("Mismatched receiving-product replay changed the durable route or notification ledger: " + mismatchedReceiverReplayState);
  }
  // Exercise the positive route-to-checkout path through the real Worker RPC.
  const persistedRouteIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ROUTE_ID='||id||'=END' FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000027';"]);
  const persistedRouteId = persistedRouteIdOutput.match(/ROUTE_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!persistedRouteId) throw new Error("Could not recover the persisted route ID for routed checkout: " + persistedRouteIdOutput);
  const routedCheckoutPayload = {
    productId: "rpc-product-stockout-receiver",
    stockoutRouteId: persistedRouteId,
    customerName: "Routed Checkout Customer",
    phone: "01000000027",
    address: "Local routed checkout test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "10000000-0000-4000-8000-000000000028",
  };
  const routedCheckout = await postServerFunction(placeOrderId, routedCheckoutPayload);
  if (routedCheckout.response.status >= 500 || !(routedCheckout.okValue?.t === 2 && routedCheckout.okValue?.s === 2)) {
    throw new Error("Valid stockout route was rejected by checkout: HTTP " + routedCheckout.response.status + " " + routedCheckout.body.slice(0, 800));
  }
  const routedCheckoutEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_route_order_intents i JOIN orders o ON o.id=i.order_id WHERE i.route_id='" + persistedRouteId + "' AND i.idempotency_key='10000000-0000-4000-8000-000000000028' AND i.original_product_id='rpc-product-stockout-origin' AND i.receiving_product_id='rpc-product-stockout-receiver' AND o.product_id='rpc-product-stockout-receiver' AND o.status='pending' AND EXISTS(SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.event_type='created'))||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver');"]);
  if (!routedCheckoutEvidence.includes("1|4")) throw new Error("Routed checkout did not persist one matching route intent, order creation event, and exactly one stock reservation: " + routedCheckoutEvidence);
  const routedCheckoutRetry = await postServerFunction(placeOrderId, routedCheckoutPayload);
  if (routedCheckoutRetry.response.status >= 500 || !(routedCheckoutRetry.okValue?.t === 2 && routedCheckoutRetry.okValue?.s === 2)) {
    throw new Error("Same-payload routed checkout retry did not reconcile idempotently: HTTP " + routedCheckoutRetry.response.status + " " + routedCheckoutRetry.body.slice(0, 800));
  }
  const routedCheckoutRetryEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000028')||'|'||(SELECT COUNT(*) FROM stockout_route_order_intents WHERE idempotency_key='10000000-0000-4000-8000-000000000028')||'|'||(SELECT stock FROM products WHERE id='rpc-product-stockout-receiver');"]);
  if (!routedCheckoutRetryEvidence.includes("1|1|4")) throw new Error("Routed checkout retry duplicated its order/route intent or reserved stock twice: " + routedCheckoutRetryEvidence);
  const routedOrderIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000028';"]);
  const routedOrderId = routedOrderIdOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!routedOrderId) throw new Error("Could not recover the persisted routed order ID: " + routedOrderIdOutput);
  const routedOrderAccepted = await postServerFunction(id, { orderId: routedOrderId, status: "accepted" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (routedOrderAccepted.response.status >= 500 || !(routedOrderAccepted.okValue?.t === 2 && routedOrderAccepted.okValue?.s === 2)) {
    throw new Error("Receiving merchant could not accept the routed order: HTTP " + routedOrderAccepted.response.status + " " + routedOrderAccepted.body.slice(0, 800));
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "CREATE TRIGGER rpc_fail_transaction_reward_insert BEFORE INSERT ON transaction_referral_rewards WHEN NEW.order_id='" + routedOrderId + "' AND NEW.beneficiary_merchant_id='rpc-merchant-b' BEGIN SELECT RAISE(ABORT,'forced second transaction reward destination failure'); END;"]);
  const routedOrderFulfilled = await postServerFunction(id, { orderId: routedOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (routedOrderFulfilled.response.status >= 500 || !(routedOrderFulfilled.okValue?.t === 2 && routedOrderFulfilled.okValue?.s === 2)) {
    throw new Error("Receiving merchant could not fulfill the routed order with its commission allocation: HTTP " + routedOrderFulfilled.response.status + " " + routedOrderFulfilled.body.slice(0, 800));
  }
  const routeRewardFailureState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM commission_referral_settlements WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "'))||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "'))||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='" + routedOrderId + "');"]);
  if (!routeRewardFailureState.includes("0|10|0")) throw new Error("Transaction reward destination failure left partial settlement facts or consumed reserve: " + routeRewardFailureState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "DROP TRIGGER rpc_fail_transaction_reward_insert; CREATE TRIGGER rpc_fail_transaction_route_role_insert BEFORE INSERT ON transaction_referral_reward_route_participants WHEN NEW.order_id='" + routedOrderId + "' AND NEW.beneficiary_merchant_id='rpc-merchant-b' AND NEW.participant_role='receiver' BEGIN SELECT RAISE(ABORT,'forced second route-role destination failure'); END;"]);
  const routeRoleFailureRetry = await postServerFunction(id, { orderId: routedOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (routeRoleFailureRetry.response.status >= 500 || !(routeRoleFailureRetry.okValue?.t === 2 && routeRoleFailureRetry.okValue?.s === 2)) {
    throw new Error("Fulfillment replay after transaction reward rollback failed: " + routeRoleFailureRetry.body.slice(0, 900));
  }
  const routeRoleFailureState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM commission_referral_settlements WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "'))||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "'))||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='" + routedOrderId + "')||'|'||(SELECT COUNT(*) FROM transaction_referral_reward_route_participants WHERE order_id='" + routedOrderId + "');"]);
  if (!routeRoleFailureState.includes("0|10|0|0")) throw new Error("Route-role destination failure left partial settlement facts or consumed reserve: " + routeRoleFailureState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "DROP TRIGGER rpc_fail_transaction_route_role_insert;"]);
  const routedSettlementRetry = await postServerFunction(id, { orderId: routedOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (routedSettlementRetry.response.status >= 500 || !(routedSettlementRetry.okValue?.t === 2 && routedSettlementRetry.okValue?.s === 2)) {
    throw new Error("Fulfillment replay after route-role rollback failed: " + routedSettlementRetry.body.slice(0, 900));
  }
  const routedFulfillmentEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM orders WHERE id='" + routedOrderId + "' AND status='fulfilled')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='" + routedOrderId + "' AND idempotency_key='commission:" + routedOrderId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_fulfilled_evidence e JOIN stockout_route_order_intents i ON i.id=e.route_intent_id WHERE e.order_id='" + routedOrderId + "' AND e.route_id='" + persistedRouteId + "' AND e.receiving_product_id='rpc-product-stockout-receiver' AND e.receiving_merchant_id='rpc-merchant-b' AND e.canonical_product_id='rpc-canonical-stockout' AND i.order_id=e.order_id);"]);
  if (!routedFulfillmentEvidence.includes("1|1|1")) throw new Error("Fulfilled routed order lacks exactly one commission allocation or immutable fulfilled-route evidence: " + routedFulfillmentEvidence);
  const routedSettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT status FROM commission_referral_settlements WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "'))||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "'))||'|'||(SELECT consumed_minor FROM commission_referral_reserve_balances WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "'))||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "'))||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "') AND beneficiary_merchant_id='rpc-merchant-a' AND referred_to_merchant_id='rpc-merchant-b' AND amount_minor=2 AND status='held')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "') AND beneficiary_merchant_id='rpc-merchant-b' AND referred_to_merchant_id IS NULL AND amount_minor=2 AND status='held')||'|'||(SELECT COUNT(*) FROM transaction_referral_reward_route_participants WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "') AND ((beneficiary_merchant_id='rpc-merchant-a' AND participant_role='source') OR (beneficiary_merchant_id='rpc-merchant-b' AND participant_role='receiver')))||'|'||(SELECT COUNT(*) FROM budget_surplus_entries WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + routedOrderId + "') AND bucket_key='referral');"]);
  if (!routedSettlementState.includes("committed|0|10|0|1|1|2|2")) {
    throw new Error("Transaction-route-only Worker/D1 settlement failed immediate-next-hop, terminal-NULL, role-evidence, or conservation checks: " + routedSettlementState);
  }
  const routedCommissionBreakdown = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT commission_basis_minor||'|'||commission_minor||'|'||project_share_minor||'|'||referral_tree_share_minor||'|'||transaction_referral_share_minor||'|'||association_pool_minor FROM commission_allocations WHERE order_id='" + routedOrderId + "' AND currency='EGP';"]);
  if (!routedCommissionBreakdown.includes("1000|25|13|5|5|2")) {
    throw new Error("Routed order commission allocation does not match the 2.5% gross-sale policy and 50/20/20/10 split for a 1000-minor-unit fixture: " + routedCommissionBreakdown);
  }
  const routedFulfillmentReplay = await postServerFunction(id, { orderId: routedOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (routedFulfillmentReplay.response.status >= 500 || !(routedFulfillmentReplay.okValue?.t === 2 && routedFulfillmentReplay.okValue?.s === 2)) {
    throw new Error("Repeated fulfillment was not rejected safely after the terminal state: HTTP " + routedFulfillmentReplay.response.status + " " + routedFulfillmentReplay.body.slice(0, 800));
  }
  const routedFulfillmentReplayEvidence = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM commission_allocations WHERE order_id='" + routedOrderId + "')||'|'||(SELECT COUNT(*) FROM stockout_route_fulfilled_evidence WHERE order_id='" + routedOrderId + "')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='" + routedOrderId + "');"]);
  if (!routedFulfillmentReplayEvidence.includes("1|1|4")) throw new Error("Repeated fulfillment duplicated commission allocations, component accruals, or route evidence: " + routedFulfillmentReplayEvidence);
  console.log("[http-rpc-security] routed stockout checkout, idempotent inventory reservation, merchant fulfillment, commission allocation, and fulfilled-route evidence are covered through Worker RPC.");

  // Complete the origin product's three-attempt lifecycle only after the first
  // routed order has been fulfilled and its immutable evidence has been checked.
  // Simulate a client losing the acknowledgement after the server request returns:
  // intentionally discard the first response, verify the durable commit, then retry
  // with the exact same key and payload as a real client recovery would do.
  const secondRouteChainIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT 'CHAIN_ID='||chain_id||'=END' FROM stockout_route_legacy_hop_links WHERE route_id='" + persistedRouteId + "';"]);
  const secondRouteChainId = secondRouteChainIdOutput.match(/CHAIN_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!secondRouteChainId) throw new Error("Could not recover the original route chain ID: " + secondRouteChainIdOutput);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "UPDATE products SET stock=0 WHERE id='rpc-product-stockout-receiver';"]);
  const intentionallyDiscardedSecondAttemptAck = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-receiver",
    receivingProductId: "rpc-product-stockout-receiver-c",
    routeChainId: secondRouteChainId,
    idempotencyKey: "10000000-0000-4000-8000-000000000029",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  void intentionallyDiscardedSecondAttemptAck;
  const stockoutSecondAttemptCommittedState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT h.sequence_no||'|'||r.route_status||'|'||(SELECT COUNT(*) FROM user_notifications n WHERE n.route_id=r.id AND n.kind='stockout_referral' AND n.user_id IS NOT NULL)||'|'||r.receiving_merchant_id FROM stockout_referral_routes r JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id JOIN stockout_route_hops h ON h.id=l.hop_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000029';"]);
  if (!stockoutSecondAttemptCommittedState.includes("2|restock_notified|2|rpc-merchant-c")) {
    throw new Error("Second reroute did not commit before simulated client acknowledgement loss: " + stockoutSecondAttemptCommittedState);
  }
  const stockoutSecondAttemptRetry = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-receiver",
    receivingProductId: "rpc-product-stockout-receiver-c",
    routeChainId: secondRouteChainId,
    idempotencyKey: "10000000-0000-4000-8000-000000000029",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (stockoutSecondAttemptRetry.response.status >= 500 ||
      !(stockoutSecondAttemptRetry.okValue?.t === 2 && stockoutSecondAttemptRetry.okValue?.s === 2)) {
    throw new Error("Retry after discarded stockout acknowledgement did not reconcile successfully: HTTP " +
      stockoutSecondAttemptRetry.response.status + " " + stockoutSecondAttemptRetry.body.slice(0, 800));
  }
  const stockoutSecondAttemptState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000029')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000029' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL)||'|'||(SELECT h.sequence_no||'|'||r.route_status||'|'||r.receiving_merchant_id FROM stockout_referral_routes r JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id JOIN stockout_route_hops h ON h.id=l.hop_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000029');"]);
  if (!stockoutSecondAttemptState.includes("1|2|2|restock_notified|rpc-merchant-c")) {
    throw new Error("Retry after discarded acknowledgement duplicated or changed the committed second reroute: " + stockoutSecondAttemptState);
  }
  // Use the second hop for a combined registration + transaction-referral D1 case.
  const secondRouteIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT 'ROUTE_ID='||id||'=END' FROM stockout_referral_routes WHERE idempotency_key='10000000-0000-4000-8000-000000000029';"]);
  const secondRouteId = secondRouteIdOutput.match(/ROUTE_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!secondRouteId) throw new Error("Could not recover the persisted second-hop route ID: " + secondRouteIdOutput);
  const combinedCheckout = await postServerFunction(placeOrderId, {
    productId: "rpc-product-stockout-receiver-c",
    stockoutRouteId: secondRouteId,
    customerName: "Combined Referral Customer",
    phone: "01000000032",
    address: "Local combined-attribution test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "10000000-0000-4000-8000-000000000032",
  });
  if (combinedCheckout.response.status >= 500 || !(combinedCheckout.okValue?.t === 2 && combinedCheckout.okValue?.s === 2)) {
    throw new Error("Combined-attribution routed checkout failed: HTTP " + combinedCheckout.response.status + " " + combinedCheckout.body.slice(0, 900));
  }
  const combinedOrderIdOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT 'ORDER_ID='||id||'=END' FROM orders WHERE idempotency_key='10000000-0000-4000-8000-000000000032';"]);
  const combinedOrderId = combinedOrderIdOutput.match(/ORDER_ID=([0-9a-f-]{36})=END/)?.[1];
  if (!combinedOrderId) throw new Error("Could not recover combined-attribution order ID: " + combinedOrderIdOutput);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "UPDATE orders SET customer_user_id='rpc-customer-b' WHERE id='" + combinedOrderId + "'; INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,rule_version,verified_at) SELECT 'rpc-referral-edge-combined','rpc-merchant-d','rpc-customer-b',referral_code,'verified','rpc-test-combined-attribution','referral-tree-v1-parent-half-child',datetime('now') FROM user_referral_codes WHERE user_id='rpc-merchant-d';"]);
  const combinedAccepted = await postServerFunction(id, { orderId: combinedOrderId, status: "accepted" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (combinedAccepted.response.status >= 500 || !(combinedAccepted.okValue?.t === 2 && combinedAccepted.okValue?.s === 2)) {
    throw new Error("Receiving merchant C could not accept combined-attribution order: HTTP " + combinedAccepted.response.status + " " + combinedAccepted.body.slice(0, 900));
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "CREATE TRIGGER rpc_fail_referral_settlement_final_commit BEFORE UPDATE OF status ON commission_referral_settlements WHEN NEW.status='committed' AND NEW.allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "') BEGIN SELECT RAISE(ABORT,'forced referral settlement final commit failure'); END;"]);
  const combinedFulfilled = await postServerFunction(id, { orderId: combinedOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (combinedFulfilled.response.status >= 500 || !(combinedFulfilled.okValue?.t === 2 && combinedFulfilled.okValue?.s === 2)) {
    throw new Error("Receiving merchant C could not fulfill combined-attribution order: HTTP " + combinedFulfilled.response.status + " " + combinedFulfilled.body.slice(0, 900));
  }
  const finalCommitFailureState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM commission_referral_settlements WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "'))||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "'))||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE order_id='" + combinedOrderId + "')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE order_id='" + combinedOrderId + "')||'|'||(SELECT COUNT(*) FROM transaction_referral_reward_route_participants WHERE order_id='" + combinedOrderId + "');"]);
  if (!finalCommitFailureState.includes("0|10|0|0|0")) throw new Error("Final settlement commit failure did not roll back all destination facts and preserve the full reserve: " + finalCommitFailureState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "DROP TRIGGER rpc_fail_referral_settlement_final_commit;"]);
  const combinedSettlementRetry = await postServerFunction(id, { orderId: combinedOrderId, status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (combinedSettlementRetry.response.status >= 500 || !(combinedSettlementRetry.okValue?.t === 2 && combinedSettlementRetry.okValue?.s === 2)) {
    throw new Error("Combined attribution settlement did not retry after final commit rollback: " + combinedSettlementRetry.body.slice(0, 900));
  }
  const combinedSettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT status FROM commission_referral_settlements WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "'))||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "'))||'|'||(SELECT consumed_minor FROM commission_referral_reserve_balances WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "'))||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "') AND beneficiary_user_id='rpc-merchant-d' AND amount_minor=5 AND status='held')||'|'||(SELECT COUNT(*) FROM referral_tree_reward_path_contributions WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "') AND beneficiary_user_id='rpc-merchant-d' AND path_kind='customer' AND amount_minor=5)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "') AND beneficiary_merchant_id='rpc-merchant-a' AND referred_to_merchant_id='rpc-merchant-b' AND amount_minor=1 AND status='held')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "') AND beneficiary_merchant_id='rpc-merchant-b' AND referred_to_merchant_id='rpc-merchant-c' AND amount_minor=1 AND status='held')||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "') AND beneficiary_merchant_id='rpc-merchant-c' AND referred_to_merchant_id IS NULL AND amount_minor=1 AND status='held')||'|'||(SELECT COUNT(*) FROM transaction_referral_reward_route_participants WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "') AND ((beneficiary_merchant_id='rpc-merchant-a' AND participant_role='source') OR (beneficiary_merchant_id='rpc-merchant-b' AND participant_role IN ('source','receiver')) OR (beneficiary_merchant_id='rpc-merchant-c' AND participant_role='receiver')))||'|'||(SELECT COUNT(*) FROM budget_surplus_entries WHERE allocation_id=(SELECT id FROM commission_allocations WHERE order_id='" + combinedOrderId + "') AND bucket_key='referral' AND reason='referral_minor_unit_remainder' AND amount_minor=2);"]);
  if (!combinedSettlementState.includes("committed|0|10|1|1|1|1|1|4|1")) {
    throw new Error("Combined registration + transaction referral Worker/D1 settlement did not conserve both components or preserve route roles/targets: " + combinedSettlementState);
  }
  console.log("[http-rpc-security] combined registration and transaction referral settlement verified through real Worker/D1 checkout, fulfillment, held rewards, route roles, and minor-unit surplus.");


  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "UPDATE products SET stock=0 WHERE id='rpc-product-stockout-receiver-c';"]);
  const stockoutThirdAttempt = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-receiver-c",
    receivingProductId: "rpc-product-stockout-receiver-d",
    routeChainId: secondRouteChainId,
    idempotencyKey: "10000000-0000-4000-8000-000000000030",
  }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (stockoutThirdAttempt.response.status >= 500 ||
      !(stockoutThirdAttempt.okValue?.t === 2 && stockoutThirdAttempt.okValue?.s === 2)) {
    throw new Error("Third stockout reroute was not accepted through Worker RPC: HTTP " +
      stockoutThirdAttempt.response.status + " " + stockoutThirdAttempt.body.slice(0, 800));
  }
  const stockoutThirdAttemptState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT h.sequence_no||'|'||r.route_status||'|'||(SELECT COUNT(*) FROM user_notifications n WHERE n.route_id=r.id AND n.kind='stockout_referral' AND n.user_id IS NOT NULL)||'|'||(SELECT p.status||'|'||CASE WHEN p.deleted_at IS NOT NULL THEN 1 ELSE 0 END||'|'||p.stock FROM products p WHERE p.id=r.original_product_id)||'|'||r.receiving_merchant_id FROM stockout_referral_routes r JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id JOIN stockout_route_hops h ON h.id=l.hop_id WHERE r.idempotency_key='10000000-0000-4000-8000-000000000030';"]);
  if (!stockoutThirdAttemptState.includes("3|listing_hidden|2|paused|1|0|rpc-merchant-d")) {
    throw new Error("Third reroute did not persist its terminal state, paired notifications, and hidden zero-stock origin listing: " + stockoutThirdAttemptState);
  }
  const stockoutOriginAttemptLedger = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes r JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id WHERE l.chain_id='" + secondRouteChainId + "')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id WHERE l.chain_id='" + secondRouteChainId + "' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL)||'|'||(SELECT status||'|'||CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END||'|'||stock FROM products WHERE id='rpc-product-stockout-receiver-c');"]);
  if (!stockoutOriginAttemptLedger.includes("3|6|paused|1|0")) {
    throw new Error("Three-attempt terminal ledger did not reconcile to exactly three routes, six recipient notifications, and one hidden origin listing: " + stockoutOriginAttemptLedger);
  }

  const stockoutFourthAttempt = await postServerFunction(createStockoutReferralId, {
    originalProductId: "rpc-product-stockout-receiver-c",
    receivingProductId: "rpc-product-stockout-receiver-d",
    routeChainId: secondRouteChainId,
    idempotencyKey: "10000000-0000-4000-8000-000000000031",
  }, { cookie: "swenetr_session=rpc-session-merchant-c" });
  if (stockoutFourthAttempt.response.status >= 500 ||
      !(stockoutFourthAttempt.okValue?.t === 2 && stockoutFourthAttempt.okValue?.s === 3)) {
    throw new Error("A fourth reroute was not safely rejected after the terminal third attempt: HTTP " +
      stockoutFourthAttempt.response.status + " " + stockoutFourthAttempt.body.slice(0, 800));
  }
  const stockoutFourthAttemptState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM stockout_referral_routes r JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id WHERE l.chain_id='" + secondRouteChainId + "')||'|'||(SELECT COUNT(*) FROM user_notifications n JOIN stockout_referral_routes r ON r.id=n.route_id JOIN stockout_route_legacy_hop_links l ON l.route_id=r.id WHERE l.chain_id='" + secondRouteChainId + "' AND n.kind='stockout_referral' AND n.user_id IS NOT NULL)||'|'||(SELECT status||'|'||CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END||'|'||stock FROM products WHERE id='rpc-product-stockout-receiver-c');"]);
  if (!stockoutFourthAttemptState.includes("3|6|paused|1|0")) {
    throw new Error("Rejected fourth reroute changed the terminal route, notification, or origin-listing state: " + stockoutFourthAttemptState);
  }
  console.log("[http-rpc-security] stockout lifecycle verified all three reroutes, terminal origin-listing hide, paired notifications, and safe rejection after the terminal attempt.");


  const invalidStockoutRoutePayload = {
    productId: "rpc-product-checkout",
    stockoutRouteId: "rpc-missing-stockout-route",
    customerName: "Invalid Stockout Route Customer",
    phone: "01000000000",
    address: "Local integration test",
    quantity: 1,
    referralCode: "",
    idempotencyKey: "10000000-0000-4000-8000-000000000023",
  };
  const invalidStockoutRoute = await postServerFunction(placeOrderId, invalidStockoutRoutePayload);
  if (invalidStockoutRoute.response.status >= 500 || !(invalidStockoutRoute.okValue?.t === 2 && invalidStockoutRoute.okValue?.s === 3)) {
    throw new Error("Checkout accepted a nonexistent stockout route: HTTP " + invalidStockoutRoute.response.status + " " + invalidStockoutRoute.body.slice(0, 800));
  }
  const invalidStockoutRouteState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='rpc-product-checkout')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='rpc-product-checkout') AS state FROM products WHERE id='rpc-product-checkout';"]);
  if (!invalidStockoutRouteState.includes("0|1|1")) throw new Error("Rejected stockout route changed existing checkout state or inventory unexpectedly: " + invalidStockoutRouteState);
  console.log("[http-rpc-security] nonexistent stockout route was rejected before any additional order or stock mutation.");

  const invalidProductCases = [
    { productId: "rpc-product-paused", key: "10000000-0000-4000-8000-000000000004", label: "paused product" },
    { productId: "rpc-product-deleted", key: "10000000-0000-4000-8000-000000000005", label: "soft-deleted product" },
    { productId: "rpc-product-ownerless", key: "10000000-0000-4000-8000-000000000006", label: "ownerless product" },
    { productId: "rpc-product-zero-price", key: "10000000-0000-4000-8000-000000000007", label: "zero-price product" },
  ];
  for (const item of invalidProductCases) {
    const rejected = await postServerFunction(placeOrderId, {
      productId: item.productId,
      customerName: "Invalid Product Customer",
      phone: "01000000000",
      address: "Local integration test",
      quantity: 1,
      referralCode: "",
      idempotencyKey: item.key,
    });
    if (rejected.response.status >= 500 || !(rejected.okValue?.t === 2 && rejected.okValue?.s === 3)) {
      throw new Error("Checkout accepted " + item.label + ": HTTP " + rejected.response.status + " " + rejected.body.slice(0, 800));
    }
    const state = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT stock||'|'||(SELECT COUNT(*) FROM orders WHERE product_id='" + item.productId + "')||'|'||(SELECT COUNT(*) FROM order_events e JOIN orders o ON o.id=e.order_id WHERE o.product_id='" + item.productId + "') AS state FROM products WHERE id='" + item.productId + "';"]);
    if (!state.includes("2|0|0")) throw new Error("Rejected " + item.label + " changed inventory/order/event state: " + state);
  }
  console.log("[http-rpc-security] paused, soft-deleted, ownerless, and zero-price products were rejected without inventory/order/event changes.");

  const unauthenticated = await postServerFunction(id, { orderId: "rpc-order-own", status: "accepted" });
  if (unauthenticated.response.status >= 500 || !(unauthenticated.okValue?.t === 2 && unauthenticated.okValue?.s === 3)) {
    throw new Error("Same-origin unauthenticated RPC was not denied: " + unauthenticated.response.status + " " + unauthenticated.body.slice(0, 800));
  }
  console.log("[http-rpc-security] unauthenticated request denied through actual RPC.");

  for (const attempt of [
    { label: "cross-merchant", cookie: "swenetr_session=rpc-session-merchant-b" },
    { label: "customer-role", cookie: "swenetr_session=rpc-session-customer-a" },
    { label: "expired-session", cookie: "swenetr_session=rpc-session-expired" },
  ]) {
    const result = await postServerFunction(id, { orderId: "rpc-order-own", status: "accepted" }, { cookie: attempt.cookie });
    if (result.response.status >= 500 || !(result.okValue?.t === 2 && result.okValue?.s === 3)) {
      throw new Error(attempt.label + " request was not denied: HTTP " + result.response.status + " " + result.body.slice(0, 800));
    }
    console.log("[http-rpc-security] " + attempt.label + " denied through actual RPC.");
  }

  const ownMerchant = await postServerFunction(id, { orderId: "rpc-order-own", status: "accepted" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (ownMerchant.response.status >= 500 || !(ownMerchant.okValue?.t === 2 && ownMerchant.okValue?.s === 2)) {
    throw new Error("Owning merchant could not accept its pending order through RPC: HTTP " + ownMerchant.response.status + " " + ownMerchant.body.slice(0, 800));
  }
  console.log("[http-rpc-security] owning merchant accepted the order through actual RPC.");

  const logoutId = findRpcId("logoutAccount");
  const logout = await postServerFunction(logoutId, {}, { cookie: "swenetr_session=rpc-session-merchant-a-logout" });
  if (logout.response.status >= 500 || !(logout.okValue?.t === 2 && logout.okValue?.s === 2)) {
    throw new Error("Logout RPC failed: HTTP " + logout.response.status + " " + logout.body.slice(0, 800));
  }
  if (!(logout.response.headers.get("set-cookie") ?? "").includes("Max-Age=0")) {
    throw new Error("Logout RPC did not expire the session cookie: " + (logout.response.headers.get("set-cookie") ?? "missing Set-Cookie"));
  }
  const sessionState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT CASE WHEN COUNT(*)=0 THEN 'missing' ELSE 'present' END AS state FROM sessions WHERE id='rpc-session-merchant-a-logout';"]);
  if (!sessionState.includes("missing")) throw new Error("Logout did not delete the persisted session: " + sessionState);
  const replayAfterLogout = await postServerFunction(id, { orderId: "rpc-order-cancel", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a-logout" });
  if (replayAfterLogout.response.status >= 500 || !(replayAfterLogout.okValue?.t === 2 && replayAfterLogout.okValue?.s === 3)) {
    throw new Error("A logged-out session cookie was accepted on replay: HTTP " + replayAfterLogout.response.status + " " + replayAfterLogout.body.slice(0, 800));
  }
  const replayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-cancel')||'|'||(SELECT stock FROM products WHERE id='rpc-product-cancel')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-cancel') AS state FROM orders WHERE id='rpc-order-cancel';"]);
  if (!replayState.includes("accepted|0|4|0")) throw new Error("Post-logout replay changed commerce state: " + replayState);
  console.log("[http-rpc-security] logout deleted the server session, expired the cookie, and rejected stale-cookie replay.");

  const cancelled = await postServerFunction(id, { orderId: "rpc-order-cancel", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (cancelled.response.status >= 500 || !(cancelled.okValue?.t === 2 && cancelled.okValue?.s === 2)) {
    throw new Error("Owning merchant could not cancel its accepted order: HTTP " + cancelled.response.status + " " + cancelled.body.slice(0, 800));
  }
  const cancelledState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-cancel')||'|'||(SELECT stock FROM products WHERE id='rpc-product-cancel')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-cancel') AS state FROM orders WHERE id='rpc-order-cancel';"]);
  if (!cancelledState.includes("cancelled|1|5|0")) throw new Error("Cancellation did not restore stock and write one event exactly once: " + cancelledState);
  const cancelledRetry = await postServerFunction(id, { orderId: "rpc-order-cancel", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (cancelledRetry.response.status >= 500 || !(cancelledRetry.okValue?.t === 2 && cancelledRetry.okValue?.s === 3)) {
    throw new Error("Repeated cancellation was not rejected: HTTP " + cancelledRetry.response.status + " " + cancelledRetry.body.slice(0, 800));
  }
  const cancelledRetryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-cancel')||'|'||(SELECT stock FROM products WHERE id='rpc-product-cancel')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-cancel') AS state FROM orders WHERE id='rpc-order-cancel';"]);
  if (!cancelledRetryState.includes("cancelled|1|5|0")) throw new Error("Cancellation retry changed stock/events/allocation: " + cancelledRetryState);
  console.log("[http-rpc-security] cancellation restored stock once; retry was idempotently denied.");

  // Give the standard fulfillment fixture a real, verified customer registration edge.
  // This makes its automatic settlement a registration-only Worker/D1 scenario.
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "UPDATE orders SET customer_user_id='rpc-customer-a' WHERE id='rpc-order-fulfill'; INSERT INTO referral_tree_edges (id,parent_user_id,child_user_id,referral_code_snapshot,status,verification_evidence,rule_version,verified_at) SELECT 'rpc-referral-edge-registration-only','rpc-merchant-c','rpc-customer-a',referral_code,'verified','rpc-test-registration-only','referral-tree-v1-parent-half-child',datetime('now') FROM user_referral_codes WHERE user_id='rpc-merchant-c';"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "CREATE TRIGGER rpc_force_referral_settlement_audit_failure BEFORE INSERT ON commission_referral_settlement_audit_events WHEN NEW.order_id IN ('rpc-order-fulfill','rpc-order-fulfill-concurrent','rpc-order-association-valid') BEGIN SELECT RAISE(ABORT,'forced settlement audit failure'); END;"]);
  const fulfilled = await postServerFunction(id, { orderId: "rpc-order-fulfill", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (fulfilled.response.status >= 500 || !(fulfilled.okValue?.t === 2 && fulfilled.okValue?.s === 2)) {
    throw new Error("Owning merchant could not fulfill its accepted order through RPC: HTTP " + fulfilled.response.status + " " + fulfilled.body.slice(0, 1000));
  }
  const fulfilledState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT o.status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id=o.id)||'|'||(SELECT stock FROM products WHERE id='rpc-product-fulfill')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id=o.id)||'|'||(SELECT gross_minor FROM commission_allocations WHERE order_id=o.id)||'|'||(SELECT commission_minor FROM commission_allocations WHERE order_id=o.id)||'|'||(SELECT project_share_minor FROM commission_allocations WHERE order_id=o.id)||'|'||(SELECT referral_tree_share_minor FROM commission_allocations WHERE order_id=o.id)||'|'||(SELECT transaction_referral_share_minor FROM commission_allocations WHERE order_id=o.id)||'|'||(SELECT association_pool_minor FROM commission_allocations WHERE order_id=o.id)||'|'||(SELECT currency FROM commission_allocations WHERE order_id=o.id)||'|'||(SELECT COALESCE(SUM(r.amount_minor),0) FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id=o.id AND r.bucket_key='referral')||'|'||(SELECT COALESCE(SUM(r.amount_minor),0) FROM commission_reserves r JOIN commission_allocations a ON a.id=r.allocation_id WHERE a.order_id=o.id AND r.bucket_key='association')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-fulfill';"]);
  if (!fulfilledState.includes("fulfilled|1|4|1|1000|25|13|5|5|2|EGP|10|2|0|4")) {
    throw new Error("Fulfillment commission split/reserves/component accruals did not reconcile exactly: " + fulfilledState);
  }
  const fulfilledRetry = await postServerFunction(id, { orderId: "rpc-order-fulfill", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (fulfilledRetry.response.status >= 500 || !(fulfilledRetry.okValue?.t === 2 && fulfilledRetry.okValue?.s === 2)) {
    throw new Error("Repeated fulfillment replay did not return the verified state: HTTP " + fulfilledRetry.response.status + " " + fulfilledRetry.body.slice(0, 800));
  }
  const fulfilledRetryState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-fulfill')||'|'||(SELECT stock FROM products WHERE id='rpc-product-fulfill')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-fulfill') AS state FROM orders WHERE id='rpc-order-fulfill';"]);
  if (!fulfilledRetryState.includes("fulfilled|1|4|1")) throw new Error("Fulfillment retry duplicated allocation/event or changed stock: " + fulfilledRetryState);
  console.log("[http-rpc-security] fulfillment created one commission allocation; retry was idempotently denied.");

  const failedFulfillment = await postServerFunction(id, { orderId: "rpc-order-fulfill-failure", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (failedFulfillment.response.status >= 500 || !(failedFulfillment.okValue?.t === 2 && failedFulfillment.okValue?.s === 3)) {
    throw new Error("Injected commission-component INSERT failure was not rejected: HTTP " + failedFulfillment.response.status + " " + failedFulfillment.body.slice(0, 1000));
  }
  const failedFulfillmentState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_component_accruals ca WHERE ca.order_id=o.id)||'|'||(SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT stock FROM products WHERE id='rpc-product-fulfill-failure')||'|'||(SELECT COUNT(*) FROM association_pool_rewards ar WHERE ar.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy at WHERE at.order_id=o.id)||'|'||(SELECT COUNT(*) FROM stockout_route_fulfilled_evidence se WHERE se.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-fulfill-failure';"]);
  if (!failedFulfillmentState.includes("accepted|0|0|0|0|4|0|0|0")) {
    throw new Error("Injected commission-component failure left partial order, commission, Association, route-evidence, event, reserve, or stock writes: " + failedFulfillmentState);
  }
  console.log("[http-rpc-security] injected component-accrual failure rolled back order state, commission allocation/components, reserves, Association rewards, route evidence, events and stock.");

  const concurrentFulfillmentAttempts = await Promise.allSettled([
    postServerFunction(id, { orderId: "rpc-order-fulfill-concurrent", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(id, { orderId: "rpc-order-fulfill-concurrent", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  const concurrentFulfillmentTransportErrors = concurrentFulfillmentAttempts.filter((attempt) => attempt.status === "rejected").map((attempt) => String(attempt.reason));
  if (concurrentFulfillmentTransportErrors.length) {
    throw new Error("Concurrent fulfillment retries failed at transport: " + JSON.stringify(concurrentFulfillmentTransportErrors));
  }
  const concurrentFulfillmentResults = concurrentFulfillmentAttempts.map((attempt) => attempt.value);
  if (concurrentFulfillmentResults.some((result) => result.response.status >= 500 || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s))) || concurrentFulfillmentResults.every((result) => result.okValue?.s !== 2)) {
    throw new Error("Concurrent duplicate fulfillment did not produce exactly one winner: " + JSON.stringify(concurrentFulfillmentResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 700), ok: result.okValue }))));
  }
  const concurrentFulfillmentState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT stock FROM products WHERE id='rpc-product-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='rpc-order-fulfill-concurrent')||'|'||(SELECT commission_minor||'|'||project_share_minor||'|'||referral_tree_share_minor||'|'||transaction_referral_share_minor||'|'||association_pool_minor FROM commission_allocations WHERE order_id='rpc-order-fulfill-concurrent' LIMIT 1)||'|'||(SELECT COUNT(*) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND cr.bucket_key='referral')||'|'||(SELECT COALESCE(SUM(cr.amount_minor),0) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND cr.bucket_key='referral')||'|'||(SELECT COALESCE(MAX(cr.reason),'missing') FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-fulfill-concurrent' AND cr.bucket_key='referral') AS state FROM orders WHERE id='rpc-order-fulfill-concurrent';"]);
  if (!concurrentFulfillmentState.includes("fulfilled|1|3|1|4|25|13|5|5|2|1|10|held_for_review")) {
    throw new Error("Concurrent duplicate fulfillment duplicated terminal events, stock decrement, allocation/components/reserves, or failed to preserve the exact held-for-review referral amount: " + concurrentFulfillmentState);
  }
  console.log("[http-rpc-security] concurrent duplicate fulfillment preserved one terminal allocation, one inventory decrement, and the exact 2.5% commission split.");

  const terminalAttempts = await Promise.allSettled([
    postServerFunction(id, { orderId: "rpc-order-race", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(id, { orderId: "rpc-order-race", status: "cancelled" }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  const transportErrors = terminalAttempts.filter((attempt) => attempt.status === "rejected").map((attempt) => String(attempt.reason));
  if (transportErrors.length) {
    throw new Error("Concurrent cancellation/fulfillment HTTP requests failed at transport: " + JSON.stringify(transportErrors) + "; Worker logs: " + logStream.join("").slice(-10000));
  }
  const terminalResults = terminalAttempts.map((attempt) => attempt.value);
  if (terminalResults.some((result) => result.response.status >= 500 || !(result.okValue?.t === 2 && [2, 3].includes(result.okValue?.s)))) {
    throw new Error("Concurrent cancellation/fulfillment returned an unexpected HTTP/RPC result: " + JSON.stringify(terminalResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 700), ok: result.okValue }))));
  }
  const winners = terminalResults.filter((result) => result.okValue?.s === 2).length;
  const raceState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-race')||'|'||(SELECT stock FROM products WHERE id='rpc-product-race')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM commission_component_accruals WHERE order_id='rpc-order-race')||'|'||(SELECT COUNT(*) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id='rpc-order-race') AS state FROM orders WHERE id='rpc-order-race';"]);
  const cancelWon = raceState.includes("cancelled|1|5|0|0|0");
  const fulfillWon = raceState.includes("fulfilled|1|4|1|4|");
  if (winners !== 1 || (!cancelWon && !fulfillWon)) {
    throw new Error("Concurrent cancellation/fulfillment violated the one-terminal-winner invariant: winners=" + winners + "; state=" + raceState + "; results=" + JSON.stringify(terminalResults.map((result) => ({ status: result.response.status, body: result.body.slice(0, 500), ok: result.okValue }))));
  }
  console.log("[http-rpc-security] cancellation/fulfillment race passed with one consistent terminal result: " + raceState.trim());

  const associationValid = await postServerFunction(id, { orderId: "rpc-order-association-valid", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (associationValid.response.status >= 500 || !(associationValid.okValue?.t === 2 && associationValid.okValue?.s === 2)) {
    throw new Error("Eligible Association fulfillment failed through Worker RPC: HTTP " + associationValid.response.status + " " + associationValid.body.slice(0, 1000));
  }
  const associationValidState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COALESCE(SUM(r.amount_minor),0) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT merchant_id FROM association_pool_rewards r WHERE r.order_id=o.id LIMIT 1)||'|'||(SELECT matched_product_id FROM association_pool_rewards r WHERE r.order_id=o.id LIMIT 1)||'|'||(SELECT COALESCE(SUM(cr.amount_minor),0) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id=o.id AND cr.bucket_key='association')||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id AND r.merchant_id=o.merchant_id) AS state FROM orders o WHERE o.id='rpc-order-association-valid';"]);
  if (!associationValidState.includes("fulfilled|1|1|2|rpc-merchant-b|rpc-product-association-match|0|0")) {
    throw new Error("Eligible Association reward failed seller exclusion/pool conservation: " + associationValidState);
  }
  console.log("[http-rpc-security] verified Association identity/membership/listing eligibility, seller exclusion, duplicate-listing deduplication, and exact pool conservation.");

  // The fulfillment calls above ran with an injected final-audit failure. The
  // order and commission remain committed, but referral settlement destinations must not.
  const associationAllocationId = allocationIdFor("rpc-order-association-valid");
  const pendingSettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM commission_referral_settlements WHERE allocation_id='" + associationAllocationId + "')||'|'||(SELECT status FROM commission_reserves WHERE allocation_id='" + associationAllocationId + "' AND bucket_key='referral')||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id='" + associationAllocationId + "');"]);
  if (!pendingSettlementState.includes("0|reserved|10")) throw new Error("Failed automatic settlement did not leave the entire referral reserve held: " + pendingSettlementState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "DROP TRIGGER rpc_force_referral_settlement_audit_failure;"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "CREATE TRIGGER rpc_fail_tree_reward_destination BEFORE INSERT ON referral_tree_rewards WHEN NEW.allocation_id='" + allocationIdFor("rpc-order-fulfill") + "' BEGIN SELECT RAISE(ABORT,'forced tree reward destination failure'); END;"]);
  const treeRewardFailure = await postServerFunction(settleReferralReserveId, { allocationId: allocationIdFor("rpc-order-fulfill") }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (treeRewardFailure.response.status >= 500 || treeRewardFailure.okValue?.s !== 3) throw new Error("Injected tree reward destination failure was not safely rejected: " + treeRewardFailure.body.slice(0, 900));
  const treeRewardRollbackState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM commission_referral_settlements WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "');"]);
  if (!treeRewardRollbackState.includes("0|0|0|10")) throw new Error("Tree reward destination failure left partial facts or consumed reserve: " + treeRewardRollbackState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "DROP TRIGGER rpc_fail_tree_reward_destination; CREATE TRIGGER rpc_fail_tree_path_destination BEFORE INSERT ON referral_tree_reward_path_contributions WHEN NEW.allocation_id='" + allocationIdFor("rpc-order-fulfill") + "' BEGIN SELECT RAISE(ABORT,'forced tree path destination failure'); END;"]);
  const treePathFailure = await postServerFunction(settleReferralReserveId, { allocationId: allocationIdFor("rpc-order-fulfill") }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (treePathFailure.response.status >= 500 || treePathFailure.okValue?.s !== 3) throw new Error("Injected tree path destination failure was not safely rejected: " + treePathFailure.body.slice(0, 900));
  const treePathRollbackState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM commission_referral_settlements WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT COUNT(*) FROM referral_tree_reward_path_contributions WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "');"]);
  if (!treePathRollbackState.includes("0|0|0|0|10")) throw new Error("Tree path destination failure left partial facts or consumed reserve: " + treePathRollbackState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "DROP TRIGGER rpc_fail_tree_path_destination;"]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "CREATE TRIGGER rpc_force_referral_reclass_failure BEFORE INSERT ON commission_reserve_reclassifications WHEN NEW.allocation_id='" + associationAllocationId + "' AND NEW.component_key='transaction_referral' BEGIN SELECT RAISE(ABORT,'forced second-component referral reclassification failure'); END;"]);
  const reclassFailure = await postServerFunction(settleReferralReserveId, { allocationId: associationAllocationId }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (reclassFailure.response.status >= 500 || reclassFailure.okValue?.s !== 3) throw new Error("Injected referral reclassification failure was not safely rejected: " + reclassFailure.body.slice(0, 900));
  const reclassRollbackState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM commission_referral_settlements WHERE allocation_id='" + associationAllocationId + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications WHERE allocation_id='" + associationAllocationId + "')||'|'||(SELECT COUNT(*) FROM budget_surplus_entries WHERE allocation_id='" + associationAllocationId + "' AND bucket_key='referral')||'|'||(SELECT status FROM commission_reserves WHERE allocation_id='" + associationAllocationId + "' AND bucket_key='referral')||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id='" + associationAllocationId + "');"]);
  if (!reclassRollbackState.includes("0|0|0|reserved|10")) throw new Error("Reclassification failure left partial settlement facts or changed reserve accounting: " + reclassRollbackState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "DROP TRIGGER rpc_force_referral_reclass_failure; CREATE TRIGGER rpc_force_referral_surplus_failure BEFORE INSERT ON budget_surplus_entries WHEN NEW.allocation_id='" + associationAllocationId + "' AND NEW.bucket_key='referral' BEGIN SELECT RAISE(ABORT,'forced referral surplus destination failure'); END;"]);
  const surplusFailure = await postServerFunction(settleReferralReserveId, { allocationId: associationAllocationId }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (surplusFailure.response.status >= 500 || surplusFailure.okValue?.s !== 3) throw new Error("Injected referral Budget Surplus destination failure was not safely rejected: " + surplusFailure.body.slice(0, 900));
  const surplusRollbackState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM commission_referral_settlements WHERE allocation_id='" + associationAllocationId + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications WHERE allocation_id='" + associationAllocationId + "')||'|'||(SELECT COUNT(*) FROM budget_surplus_entries WHERE allocation_id='" + associationAllocationId + "' AND bucket_key='referral')||'|'||(SELECT status FROM commission_reserves WHERE allocation_id='" + associationAllocationId + "' AND bucket_key='referral')||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id='" + associationAllocationId + "');"]);
  if (!surplusRollbackState.includes("0|0|0|reserved|10")) throw new Error("Surplus destination failure left partial settlement facts or changed reserve accounting: " + surplusRollbackState);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "DROP TRIGGER rpc_force_referral_surplus_failure;"]);
  const automaticSettlementRetry = await postServerFunction(id, { orderId: "rpc-order-fulfill", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (automaticSettlementRetry.response.status >= 500 || !(automaticSettlementRetry.okValue?.t === 2 && automaticSettlementRetry.okValue?.s === 2)) throw new Error("Fulfillment replay did not retry the held referral settlement: " + automaticSettlementRetry.body.slice(0, 900));
  const automaticSettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT status FROM commission_referral_settlements WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT consumed_minor FROM commission_referral_reserve_balances WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "');"]);
  if (!automaticSettlementState.includes("committed|0|10")) throw new Error("Automatic fulfillment replay did not settle held destinations exactly once: " + automaticSettlementState);
  const registrationOnlySettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT status FROM commission_referral_settlements WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT COUNT(*) FROM referral_tree_rewards WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "' AND beneficiary_user_id='rpc-merchant-c' AND amount_minor=5 AND status='held')||'|'||(SELECT COUNT(*) FROM referral_tree_reward_path_contributions WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "' AND beneficiary_user_id='rpc-merchant-c' AND path_kind='customer' AND amount_minor=5)||'|'||(SELECT COUNT(*) FROM transaction_referral_rewards WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT COUNT(*) FROM budget_surplus_entries WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "' AND bucket_key='referral' AND reason='no_referral_attribution' AND amount_minor=5)||'|'||(SELECT pending_minor FROM commission_referral_reserve_balances WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "')||'|'||(SELECT consumed_minor FROM commission_referral_reserve_balances WHERE allocation_id='" + allocationIdFor("rpc-order-fulfill") + "');"]);
  if (!registrationOnlySettlementState.includes("committed|1|1|0|1|0|10")) {
    throw new Error("Registration-only Worker/D1 settlement failed verified ancestry, path evidence, no-route surplus, or reserve conservation checks: " + registrationOnlySettlementState);
  }

  // Commit through a one-shot proxy that discards the Worker response. A direct retry
  // must resolve the already committed state from first-primary D1 readback.
  responseDropProxy = createServer((incoming, outgoing) => {
    const upstream = httpRequest({
      hostname: "127.0.0.1",
      port: 8803,
      path: incoming.url,
      method: incoming.method,
      headers: { ...incoming.headers, host: "127.0.0.1:8803" },
    }, (response) => {
      response.resume();
      response.on("end", () => {
        outgoing.writeHead(502, { "content-type": "text/plain" });
        outgoing.end("simulated lost settlement response");
        responseDropProxy.close();
      });
    });
    upstream.on("error", (error) => {
      outgoing.writeHead(502, { "content-type": "text/plain" });
      outgoing.end(String(error));
      responseDropProxy.close();
    });
    incoming.pipe(upstream);
  });
  const settlementProxyClosed = new Promise((resolve) => responseDropProxy.once("close", resolve));
  await new Promise((resolve, reject) => {
    responseDropProxy.once("error", reject);
    responseDropProxy.listen(0, "127.0.0.1", resolve);
  });
  const settlementProxyAddress = responseDropProxy.address();
  if (!settlementProxyAddress || typeof settlementProxyAddress === "string") {
    throw new Error("Could not bind the one-shot settlement response-loss proxy.");
  }
  const lostSettlementResponse = await postServerFunction(
    settleReferralReserveId,
    { allocationId: associationAllocationId },
    { endpoint: "http://127.0.0.1:" + settlementProxyAddress.port, cookie: "swenetr_session=rpc-session-merchant-a" },
  );
  await settlementProxyClosed;
  responseDropProxy = undefined;
  if (lostSettlementResponse.response.status !== 502) {
    throw new Error("Settlement response-loss proxy did not discard the first Worker response: HTTP " + lostSettlementResponse.response.status);
  }
  const retriedSettlement = await postServerFunction(
    settleReferralReserveId,
    { allocationId: associationAllocationId },
    { cookie: "swenetr_session=rpc-session-merchant-a" },
  );
  if (retriedSettlement.response.status >= 500 || !(retriedSettlement.okValue?.t === 2 && retriedSettlement.okValue?.s === 2)) {
    throw new Error("Same-allocation settlement retry failed after the response was lost: HTTP " + retriedSettlement.response.status + " " + retriedSettlement.body.slice(0, 900));
  }
  const committedSettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT status FROM commission_referral_settlements WHERE allocation_id='" + associationAllocationId + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications WHERE allocation_id='" + associationAllocationId + "')||'|'||(SELECT COUNT(*) FROM budget_surplus_entries WHERE allocation_id='" + associationAllocationId + "' AND bucket_key='referral')||'|'||(SELECT COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries WHERE allocation_id='" + associationAllocationId + "' AND bucket_key='referral')||'|'||(SELECT status FROM commission_reserves WHERE allocation_id='" + associationAllocationId + "' AND bucket_key='referral')||'|'||(SELECT COUNT(*) FROM commission_referral_settlement_audit_events WHERE allocation_id='" + associationAllocationId + "')||'|'||(SELECT COALESCE(SUM(consumed_minor),0)||'/'||COALESCE(SUM(pending_minor),0) FROM commission_referral_reserve_balances WHERE allocation_id='" + associationAllocationId + "');"]);
  if (!committedSettlementState.includes("committed|2|1|10|reserved|1|10/0")) {
    throw new Error("Worker/D1 referral settlement did not conserve the full held pool or preserve held reserve state: " + committedSettlementState);
  }

  const unauthenticatedSettlement = await postServerFunction(settleReferralReserveId, { allocationId: associationAllocationId });
  const customerSettlement = await postServerFunction(settleReferralReserveId, { allocationId: associationAllocationId }, { cookie: "swenetr_session=rpc-session-customer-a" });
  const crossMerchantSettlement = await postServerFunction(settleReferralReserveId, { allocationId: associationAllocationId }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (unauthenticatedSettlement.okValue?.s !== 3 || customerSettlement.okValue?.s !== 3 || crossMerchantSettlement.okValue?.s !== 3) {
    throw new Error("Settlement RPC accepted an unauthenticated, customer, or non-owning merchant actor.");
  }

  const concurrentAllocationId = allocationIdFor("rpc-order-fulfill-concurrent");
  const concurrentSettlements = await Promise.all([
    postServerFunction(settleReferralReserveId, { allocationId: concurrentAllocationId }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
    postServerFunction(settleReferralReserveId, { allocationId: concurrentAllocationId }, { cookie: "swenetr_session=rpc-session-merchant-a" }),
  ]);
  if (concurrentSettlements.some((result) => result.response.status >= 500 || !(result.okValue?.t === 2 && result.okValue?.s === 2))) {
    throw new Error("Concurrent same-allocation settlement calls did not resolve through exact idempotent readback: " + JSON.stringify(concurrentSettlements.map((result) => ({ status: result.response.status, ok: result.okValue, body: result.body.slice(0, 600) }))));
  }
  const concurrentSettlementState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM commission_referral_settlements WHERE allocation_id='" + concurrentAllocationId + "')||'|'||(SELECT COUNT(*) FROM commission_reserve_reclassifications WHERE allocation_id='" + concurrentAllocationId + "')||'|'||(SELECT COUNT(*) FROM budget_surplus_entries WHERE allocation_id='" + concurrentAllocationId + "' AND bucket_key='referral')||'|'||(SELECT COUNT(*) FROM commission_referral_settlement_audit_events WHERE allocation_id='" + concurrentAllocationId + "');"]);
  if (!concurrentSettlementState.includes("1|2|1|1")) {
    throw new Error("Concurrent D1 settlement retries created duplicate settlement destinations: " + concurrentSettlementState);
  }
  console.log("[http-rpc-security] real Worker/D1 referral settlement verified atomic rollback, response-loss retry, same-key concurrency, actor authorization, full reserve conservation, and held-only destination state.");

  const associationSourceOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT r.id||'|'||r.amount_tahawy||'|'||(SELECT CAST(p.amount_minor AS TEXT) FROM association_pool_rewards p WHERE p.order_id=r.order_id AND p.allocation_id=r.allocation_id AND p.merchant_id=r.merchant_id AND p.currency=r.currency LIMIT 1) FROM association_reward_tahawy r WHERE r.order_id='rpc-order-association-valid' AND r.merchant_id='rpc-merchant-b' LIMIT 1;"]);
  const associationSourceMatch = associationSourceOutput.match(/([0-9a-f-]{36})\|([1-9][0-9]*)\|(0|[1-9][0-9]*)/i);
  if (!associationSourceMatch) throw new Error("Could not locate the generated Association TAHAWY source entitlement: " + associationSourceOutput);
  const aggregationSourceId = associationSourceMatch[1];
  const aggregationChoicePayload = {
    sourceEntitlementType: "association_reward_tahawy",
    sourceEntitlementId: aggregationSourceId,
    routeChoice: "swenetr_threshold",
    idempotencyKey: "rpc:aggregation:association-source-1",
  };
  const unauthenticatedAggregationChoice = await postServerFunction(aggregationChoiceId, aggregationChoicePayload);
  if (unauthenticatedAggregationChoice.response.status >= 500 || unauthenticatedAggregationChoice.okValue?.s !== 3) {
    throw new Error("Unauthenticated TAHAWY aggregation choice was not denied: HTTP " + unauthenticatedAggregationChoice.response.status + " " + unauthenticatedAggregationChoice.body.slice(0, 900));
  }
  const crossAccountAggregationChoice = await postServerFunction(aggregationChoiceId, aggregationChoicePayload, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (crossAccountAggregationChoice.response.status >= 500 || crossAccountAggregationChoice.okValue?.s !== 3) {
    throw new Error("Cross-account TAHAWY aggregation claim was not denied: HTTP " + crossAccountAggregationChoice.response.status + " " + crossAccountAggregationChoice.body.slice(0, 900));
  }
  const budgetSurplusBeforeAggregationChoice = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT COUNT(*)||'|'||COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries;"]);
  const recordedAggregationChoice = await postServerFunction(aggregationChoiceId, aggregationChoicePayload, {
    cookie: "swenetr_session=rpc-session-merchant-b",
    d1StatementFault: true,
  });
  if (recordedAggregationChoice.response.status >= 500 || recordedAggregationChoice.okValue?.s !== 2) {
    throw new Error("Beneficiary's TAHAWY aggregation choice failed: HTTP " + recordedAggregationChoice.response.status + " " + recordedAggregationChoice.body.slice(0, 900));
  }
  if (!logStream.join("").includes("SWENETR_TEST_D1_STATEMENT_COMMIT_THEN_THROW_TAHAWY_CLAIM")) {
    throw new Error("The Worker did not confirm the one-shot post-commit TAHAWY claim statement acknowledgement fault.");
  }

  // A separate verified Referral Tree source exercises the opposite event order:
  // the claim INSERT commits, a test-only compensating row commits, and only then
  // does the endpoint perform its final primary readback.
  const reversalRaceSourceOutput = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT r.id||'|'||r.beneficiary_user_id||'|'||r.amount_tahawy||'|'||CAST(r.amount_minor AS TEXT)||'|'||r.currency||'|'||CAST(r.source_minor_digits AS TEXT) FROM referral_tree_rewards r JOIN orders o ON o.id=r.order_id WHERE r.order_id='" + combinedOrderId + "' AND r.beneficiary_user_id='rpc-merchant-d' AND r.status='held' AND o.status='fulfilled' AND r.amount_tahawy<>'0' AND r.source_minor_digits IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries e WHERE e.entry_kind='claim' AND e.source_entitlement_type='referral_tree_reward' AND e.source_entitlement_id=r.id) LIMIT 1;"]);
  const reversalRaceSource = reversalRaceSourceOutput.match(/([0-9a-f-]{36})\|rpc-merchant-d\|([1-9][0-9]*)\|(0|[1-9][0-9]*)\|([A-Z]{3})\|(0|[1-9][0-9]*)/i);
  if (!reversalRaceSource) {
    throw new Error("Could not find a distinct, fulfilled, held, precision-snapshotted Referral Tree source for the TAHAWY reversal/readback ordering test: " + reversalRaceSourceOutput);
  }
  const reversalRacePayload = {
    sourceEntitlementType: "referral_tree_reward",
    sourceEntitlementId: reversalRaceSource[1],
    routeChoice: "swenetr_threshold",
    idempotencyKey: "rpc:aggregation:reverse-before-readback",
  };
  const reversalRaceClaim = await postServerFunction(aggregationChoiceId, reversalRacePayload, {
    cookie: "swenetr_session=rpc-session-merchant-d",
    d1StatementFault: "reverse-before-final-readback",
  });
  if (reversalRaceClaim.response.status >= 500 || reversalRaceClaim.okValue?.s !== 3) {
    throw new Error("TAHAWY claim returned active success despite a compensating reversal committed before final primary readback: HTTP " + reversalRaceClaim.response.status + " " + reversalRaceClaim.body.slice(0, 1000));
  }
  if (!logStream.join("").includes("SWENETR_TEST_TAHAWY_REVERSAL_BEFORE_FINAL_READBACK")) {
    throw new Error("The Worker did not confirm the one-shot test-only reversal before final primary readback.");
  }
  const reversalRaceState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM tahawy_aggregation_book_entries c WHERE c.entry_kind='claim' AND c.source_entitlement_type='referral_tree_reward' AND c.source_entitlement_id='" + reversalRaceSource[1] + "')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_book_entries r JOIN tahawy_aggregation_book_entries c ON c.id=r.compensates_entry_id WHERE r.entry_kind='reversal' AND c.source_entitlement_type='referral_tree_reward' AND c.source_entitlement_id='" + reversalRaceSource[1] + "')||'|'||(SELECT status FROM referral_tree_rewards WHERE id='" + reversalRaceSource[1] + "')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_book_entries c WHERE c.entry_kind='claim' AND c.source_entitlement_type='referral_tree_reward' AND c.source_entitlement_id='" + reversalRaceSource[1] + "' AND EXISTS (SELECT 1 FROM tahawy_aggregation_book_entries r WHERE r.entry_kind='reversal' AND r.compensates_entry_id=c.id));"]);
  if (!reversalRaceState.includes("1|1|held|1")) {
    throw new Error("The test-only reversal/readback ordering did not preserve one immutable claim, one exact compensating row, and the held source state: " + reversalRaceState);
  }
  const reversedClaimReplay = await postServerFunction(aggregationChoiceId, reversalRacePayload, {
    cookie: "swenetr_session=rpc-session-merchant-d",
  });
  if (reversedClaimReplay.response.status >= 500 || reversedClaimReplay.okValue?.s !== 3) {
    throw new Error("An idempotent replay reactivated a TAHAWY claim after its compensating reversal: HTTP " + reversedClaimReplay.response.status + " " + reversedClaimReplay.body.slice(0, 900));
  }
  const reversalReplayState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath,
    "--command", "SELECT (SELECT COUNT(*) FROM tahawy_aggregation_book_entries c WHERE c.entry_kind='claim' AND c.source_entitlement_type='referral_tree_reward' AND c.source_entitlement_id='" + reversalRaceSource[1] + "')||'|'||(SELECT COUNT(*) FROM tahawy_aggregation_book_entries r JOIN tahawy_aggregation_book_entries c ON c.id=r.compensates_entry_id WHERE r.entry_kind='reversal' AND c.source_entitlement_type='referral_tree_reward' AND c.source_entitlement_id='" + reversalRaceSource[1] + "');"]);
  if (!reversalReplayState.includes("1|1")) {
    throw new Error("Replaying a reversed claim changed the immutable claim/reversal pair: " + reversalReplayState);
  }
  console.log("[http-rpc-security] TAHAWY claim was rejected when reversal preceded final readback, and replay could not reactivate it.");

  const repeatedAggregationChoice = await postServerFunction(aggregationChoiceId, aggregationChoicePayload, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (repeatedAggregationChoice.response.status >= 500 || repeatedAggregationChoice.okValue?.s !== 2) {
    throw new Error("Exact idempotent TAHAWY aggregation retry failed: HTTP " + repeatedAggregationChoice.response.status + " " + repeatedAggregationChoice.body.slice(0, 900));
  }
  const conflictingSourceClaim = await postServerFunction(aggregationChoiceId, {
    ...aggregationChoicePayload,
    idempotencyKey: "rpc:aggregation:association-source-conflict",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (conflictingSourceClaim.response.status >= 500 || conflictingSourceClaim.okValue?.s !== 3) {
    throw new Error("A second idempotency key claimed an already-claimed source: HTTP " + conflictingSourceClaim.response.status + " " + conflictingSourceClaim.body.slice(0, 900));
  }
  const conflictingSameKeyChoice = await postServerFunction(aggregationChoiceId, {
    ...aggregationChoicePayload,
    sourceEntitlementId: aggregationSourceId + "-conflict",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (conflictingSameKeyChoice.response.status >= 500 || conflictingSameKeyChoice.okValue?.s !== 3) {
    throw new Error("A reused idempotency key with a conflicting source entitlement was not rejected: HTTP " + conflictingSameKeyChoice.response.status + " " + conflictingSameKeyChoice.body.slice(0, 900));
  }
  const prematureCashChoice = await postServerFunction(aggregationChoiceId, {
    ...aggregationChoicePayload,
    routeChoice: "direct_live_currency",
    idempotencyKey: "rpc:aggregation:premature-cash",
  }, { cookie: "swenetr_session=rpc-session-merchant-b" });
  if (prematureCashChoice.response.status >= 500 || prematureCashChoice.okValue?.s !== 3) {
    throw new Error("Premature live-currency route was not failed closed: HTTP " + prematureCashChoice.response.status + " " + prematureCashChoice.body.slice(0, 900));
  }
  const aggregationLedgerState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT COUNT(*)||'|'||COALESCE(MAX(route_choice),'none')||'|'||COALESCE(MAX(amount_tahawy),'none')||'|'||COALESCE(MAX(source_amount_minor),'none') FROM tahawy_aggregation_book_entries WHERE source_entitlement_id='" + aggregationSourceId + "' AND entry_kind='claim';"]);
  if (!aggregationLedgerState.includes("1|swenetr_threshold|" + associationSourceMatch[2] + "|" + associationSourceMatch[3])) {
    throw new Error("TAHAWY aggregation choice did not persist exactly once or source amount diverged: " + aggregationLedgerState);
  }
  const budgetSurplusAfterAggregationChoice = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT COUNT(*)||'|'||COALESCE(SUM(amount_minor),0) FROM budget_surplus_entries;"]);
  const budgetState = (output) => output.match(/(\d+\|\d+)/)?.[1];
  if (!budgetState(budgetSurplusBeforeAggregationChoice) || budgetState(budgetSurplusBeforeAggregationChoice) !== budgetState(budgetSurplusAfterAggregationChoice)) {
    throw new Error("TAHAWY aggregation choice unexpectedly mutated Budget Surplus: before=" + budgetSurplusBeforeAggregationChoice + " after=" + budgetSurplusAfterAggregationChoice);
  }
  const expectSqlRejection = (command, label) => {
    try {
      runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", command]);
    } catch {
      return;
    }
    throw new Error("Expected SQLite guard to reject " + label + ", but the mutation succeeded.");
  };
  const expectSqlGuardRejection = (command, label, expectedMessage) => {
    try {
      runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", command]);
    } catch (error) {
      const output = String(error.stderr ?? "") + String(error.stdout ?? "") + String(error.message ?? "");
      if (!output.includes(expectedMessage)) {
        throw new Error("Rejected " + label + " for an unexpected reason; expected \"" + expectedMessage + "\", got: " + output.slice(-1800));
      }
      return;
    }
    throw new Error("Expected D1 source guard to reject " + label + ", but the mutation succeeded.");
  };
  expectSqlRejection(
    "UPDATE association_reward_tahawy SET status='reversed' WHERE id='" + aggregationSourceId + "';",
    "reversing a claimed Association TAHAWY entitlement without compensation",
  );
  expectSqlRejection(
    "UPDATE tahawy_aggregation_book_entries SET amount_tahawy='1' WHERE source_entitlement_id='" + aggregationSourceId + "' AND entry_kind='claim';",
    "editing immutable TAHAWY aggregation claim history",
  );
  const protectedAggregationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT (SELECT status FROM association_reward_tahawy WHERE id='" + aggregationSourceId + "')||'|'||(SELECT amount_tahawy FROM tahawy_aggregation_book_entries WHERE source_entitlement_id='" + aggregationSourceId + "' AND entry_kind='claim' LIMIT 1);"]);
  if (!protectedAggregationState.includes("held|" + associationSourceMatch[2])) {
    throw new Error("TAHAWY source or aggregation claim changed after rejected mutation: " + protectedAggregationState);
  }

  const unauthenticatedTahawyStatus = await getServerFunction(tahawyAggregationStatusId);
  if (unauthenticatedTahawyStatus.response.status >= 500 || unauthenticatedTahawyStatus.okValue?.s !== 3) {
    throw new Error("Unauthenticated TAHAWY aggregation status read was not denied: " + unauthenticatedTahawyStatus.body.slice(0, 900));
  }
  const emptyOwnerTahawyStatus = await getServerFunction(tahawyAggregationStatusId, {
    cookie: "swenetr_session=rpc-session-owner-policy",
  });
  if (emptyOwnerTahawyStatus.response.status >= 500 ||
      emptyOwnerTahawyStatus.okValue?.s !== 2 ||
      !emptyOwnerTahawyStatus.body.includes("issuanceEnabled") ||
      !emptyOwnerTahawyStatus.body.includes("liveCurrencySettlementEnabled") ||
      !emptyOwnerTahawyStatus.body.includes("marketTradingEnabled") ||
      !emptyOwnerTahawyStatus.body.includes("planningOnly")) {
    throw new Error("Empty owner account did not receive the planning-only, non-settleable TAHAWY status DTO: " +
      emptyOwnerTahawyStatus.body.slice(0, 1200));
  }
  const nonEmptyMerchantTahawyStatus = await getServerFunction(tahawyAggregationStatusId, {
    cookie: "swenetr_session=rpc-session-merchant-b",
  });
  if (nonEmptyMerchantTahawyStatus.response.status >= 500 ||
      nonEmptyMerchantTahawyStatus.okValue?.s !== 3 ||
      !nonEmptyMerchantTahawyStatus.body.includes("يلزم تدقيق السجل قبل عرض الرصيد")) {
    throw new Error("Non-empty legacy TAHAWY book did not fail closed over Worker RPC pending currency-definition provenance: " +
      nonEmptyMerchantTahawyStatus.body.slice(0, 1200));
  }

  const associationEvidenceCandidateId = "rpc-worker-association-evidence-candidate";
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO canonical_product_identity_duplicate_candidates (id,identity_a_id,identity_b_id,submitted_by_user_id,reason) VALUES ('" +
    associationEvidenceCandidateId + "','rpc-canonical-association','rpc-canonical-association-remainder','rpc-customer-a','Disposable Worker integration fixture for Association evidence access and candidate membership checks.');"]);
  const associationEvidenceRequest = {
    candidateId: associationEvidenceCandidateId,
    canonicalProductId: "rpc-canonical-association",
  };
  const unauthenticatedAssociationEvidence = await getServerFunction(associationLedgerEvidenceId, {
    data: associationEvidenceRequest,
  });
  if (unauthenticatedAssociationEvidence.response.status >= 500 ||
      unauthenticatedAssociationEvidence.okValue?.s !== 3) {
    throw new Error("Unauthenticated Association evidence read was not denied: " +
      unauthenticatedAssociationEvidence.body.slice(0, 1000));
  }
  const ordinaryMerchantAssociationEvidence = await getServerFunction(associationLedgerEvidenceId, {
    cookie: "swenetr_session=rpc-session-merchant-a",
    data: associationEvidenceRequest,
  });
  if (ordinaryMerchantAssociationEvidence.response.status >= 500 ||
      ordinaryMerchantAssociationEvidence.okValue?.s !== 3 ||
      !ordinaryMerchantAssociationEvidence.body.includes("المراجعين المفوضين فقط")) {
    throw new Error("Non-reviewer merchant crossed the Association evidence boundary: " +
      ordinaryMerchantAssociationEvidence.body.slice(0, 1000));
  }
  const nonMemberAssociationEvidence = await getServerFunction(associationLedgerEvidenceId, {
    cookie: "swenetr_session=rpc-session-admin-ai",
    data: { ...associationEvidenceRequest, canonicalProductId: "rpc-canonical-stockout" },
  });
  if (nonMemberAssociationEvidence.response.status >= 500 ||
      nonMemberAssociationEvidence.okValue?.s !== 3 ||
      !nonMemberAssociationEvidence.body.includes("ليست طرفًا في بلاغ التكرار")) {
    throw new Error("Association evidence endpoint accepted a canonical identity outside the candidate pair: " +
      nonMemberAssociationEvidence.body.slice(0, 1000));
  }
  const configuredAdminAssociationEvidence = await getServerFunction(associationLedgerEvidenceId, {
    cookie: "swenetr_session=rpc-session-admin-ai",
    data: associationEvidenceRequest,
  });
  if (configuredAdminAssociationEvidence.response.status >= 500 ||
      configuredAdminAssociationEvidence.okValue?.s !== 2 ||
      !configuredAdminAssociationEvidence.body.includes("piiExcluded") ||
      !configuredAdminAssociationEvidence.body.includes("monetaryUnitsKeptSeparate") ||
      !configuredAdminAssociationEvidence.body.includes("correctionLedgerIncluded")) {
    throw new Error("Configured admin could not read the bounded, PII-excluded Association evidence DTO: " +
      configuredAdminAssociationEvidence.body.slice(0, 1500));
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO canonical_identity_reviewer_authorization_events (id,reviewer_user_id,actor_admin_user_id,action,reason) VALUES ('rpc-worker-reviewer-grant','rpc-merchant-c','rpc-admin-ai','grant','Temporary integration reviewer grant for Association evidence RPC.');"]);
  const delegatedReviewerEvidence = await getServerFunction(associationLedgerEvidenceId, {
    cookie: "swenetr_session=rpc-session-merchant-c",
    data: associationEvidenceRequest,
  });
  if (delegatedReviewerEvidence.response.status >= 500 ||
      delegatedReviewerEvidence.okValue?.s !== 2 ||
      !delegatedReviewerEvidence.body.includes("piiExcluded")) {
    throw new Error("Currently delegated reviewer could not read Association evidence over Worker RPC: " +
      delegatedReviewerEvidence.body.slice(0, 1200));
  }
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO canonical_identity_reviewer_authorization_events (id,reviewer_user_id,actor_admin_user_id,action,reason) VALUES ('rpc-worker-reviewer-revoke','rpc-merchant-c','rpc-admin-ai','revoke','Temporary integration reviewer revocation after successful evidence read.');"]);
  const revokedReviewerEvidence = await getServerFunction(associationLedgerEvidenceId, {
    cookie: "swenetr_session=rpc-session-merchant-c",
    data: associationEvidenceRequest,
  });
  if (revokedReviewerEvidence.response.status >= 500 ||
      revokedReviewerEvidence.okValue?.s !== 3 ||
      !revokedReviewerEvidence.body.includes("المراجعين المفوضين فقط")) {
    throw new Error("Revoked reviewer retained Association evidence access over Worker RPC: " +
      revokedReviewerEvidence.body.slice(0, 1200));
  }
  const associationEvidenceRows = configuredAdminAssociationEvidence.body.match(/"rows":\[/)?.[0];
  if (!associationEvidenceRows || !configuredAdminAssociationEvidence.body.includes("live_pool_snapshot")) {
    throw new Error("Association evidence RPC did not return the expected allocation-grain source rows: " +
      configuredAdminAssociationEvidence.body.slice(0, 1500));
  }
  console.log("[http-rpc-security] Association evidence RPC enforced reviewer/admin access, candidate identity membership, and returned the PII-excluded, unit-separated allocation-grain evidence projection.");

  console.log("[http-rpc-security] TAHAWY status RPC denied unauthenticated reads, returned planning-only disabled flags for an empty owner book, and failed closed for a non-empty legacy book.");

  console.log("[http-rpc-security] TAHAWY choice RPC verified authentication, beneficiary ownership, idempotency conflicts, source amount snapshot, Budget Surplus isolation, immutable claim history, compensation-before-reversal, and premature cash-route denial.");


  const associationRemainder = await postServerFunction(id, { orderId: "rpc-order-association-remainder", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (associationRemainder.response.status >= 500 || !(associationRemainder.okValue?.t === 2 && associationRemainder.okValue?.s === 2)) {
    throw new Error("Association fractional-remainder fulfillment failed: HTTP " + associationRemainder.response.status + " " + associationRemainder.body.slice(0, 1000));
  }
  const associationRemainderState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT idempotency_key FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT COALESCE(SUM(r.amount_minor),0) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-association-remainder';"]);
  if (!associationRemainderState.includes("fulfilled|1|0|1|1|fractional_minor_unit_remainder|budget-surplus:")) {
    throw new Error("Association fractional-minor-unit remainder was not conserved exactly once with its stable Budget Surplus idempotency key: " + associationRemainderState);
  }
  if (!associationRemainderState.includes("|0|2")) {
    throw new Error("Association remainder accounting diverged from the separate TAHAWY entitlement ledger: " + associationRemainderState);
  }
  const repeatedAssociationRemainder = await postServerFunction(id, { orderId: "rpc-order-association-remainder", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (repeatedAssociationRemainder.response.status >= 500 || repeatedAssociationRemainder.okValue?.s !== 2) {
    throw new Error("Repeated Association remainder fulfillment did not return the verified state: HTTP " + repeatedAssociationRemainder.response.status + " " + repeatedAssociationRemainder.body.slice(0, 1000));
  }
  const associationRemainderStateAfterRetry = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT idempotency_key FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT COALESCE(SUM(r.amount_minor),0) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-association-remainder';"]);
  const remainderState = (output) => output.match(/fulfilled\|1\|0\|1\|1\|fractional_minor_unit_remainder\|budget-surplus:[^|]+\|0\|2/)?.[0];
  if (!remainderState(associationRemainderStateAfterRetry) || remainderState(associationRemainderStateAfterRetry) !== remainderState(associationRemainderState)) {
    throw new Error("Repeated fulfillment changed the conserved Association remainder or its idempotency key: before=" + associationRemainderState + " after=" + associationRemainderStateAfterRetry);
  }
  console.log("[http-rpc-security] Association remainder survived a repeated terminal request without duplicate surplus or TAHAWY entries.");


  const noEligibleAssociation = await postServerFunction(id, { orderId: "rpc-order-association-no-eligible", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (noEligibleAssociation.response.status >= 500 || !(noEligibleAssociation.okValue?.t === 2 && noEligibleAssociation.okValue?.s === 2)) {
    throw new Error("Association no-eligible fulfillment failed: HTTP " + noEligibleAssociation.response.status + " " + noEligibleAssociation.body.slice(0, 1000));
  }
  const noEligibleAssociationState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-association-no-eligible';"]);
  if (!noEligibleAssociationState.includes("fulfilled|1|0|1|1|no_eligible_merchants|0")) {
    throw new Error("Association pool without eligible merchants was not transferred to Budget Surplus exactly once: " + noEligibleAssociationState);
  }
  const repeatedNoEligibleAssociation = await postServerFunction(id, { orderId: "rpc-order-association-no-eligible", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (repeatedNoEligibleAssociation.response.status >= 500 || !(repeatedNoEligibleAssociation.okValue?.t === 2 && repeatedNoEligibleAssociation.okValue?.s === 2)) {
    throw new Error("Terminal replay of no-eligible Association order did not return the verified state: HTTP " + repeatedNoEligibleAssociation.response.status + " " + repeatedNoEligibleAssociation.body.slice(0, 1000));
  }
  const noEligibleAssociationStateAfterRetry = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT COALESCE(SUM(b.amount_minor),0) FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association')||'|'||(SELECT reason FROM budget_surplus_entries b JOIN commission_allocations a ON a.id=b.allocation_id WHERE a.order_id=o.id AND b.bucket_key='association' LIMIT 1)||'|'||(SELECT COUNT(*) FROM association_reward_tahawy r WHERE r.order_id=o.id) AS state FROM orders o WHERE o.id='rpc-order-association-no-eligible';"]);
  if (noEligibleAssociationStateAfterRetry !== noEligibleAssociationState) {
    throw new Error("Terminal replay changed the no-eligible Association surplus state: before=" + noEligibleAssociationState + " after=" + noEligibleAssociationStateAfterRetry);
  }
  console.log("[http-rpc-security] Association pool with no eligible merchants is conserved in the separate Budget Surplus ledger.");

  const associationRace = await postServerFunction(id, { orderId: "rpc-order-association-race", status: "fulfilled" }, { cookie: "swenetr_session=rpc-session-merchant-a" });
  if (associationRace.response.status >= 500 || !(associationRace.okValue?.t === 2 && associationRace.okValue?.s === 3)) {
    throw new Error("Association eligibility race was not failed closed: HTTP " + associationRace.response.status + " " + associationRace.body.slice(0, 1000));
  }
  const associationRaceState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT o.status||'|'||(SELECT COUNT(*) FROM commission_allocations a WHERE a.order_id=o.id)||'|'||(SELECT COUNT(*) FROM association_pool_rewards r WHERE r.order_id=o.id)||'|'||(SELECT COUNT(*) FROM commission_reserves cr JOIN commission_allocations a ON a.id=cr.allocation_id WHERE a.order_id=o.id)||'|'||(SELECT status FROM merchant_association_memberships WHERE merchant_id='rpc-merchant-b') AS state FROM orders o WHERE o.id='rpc-order-association-race';"]);
  if (!associationRaceState.includes("accepted|0|0|0|active")) {
    throw new Error("Association eligibility race created an incomplete ledger or failed to roll back: " + associationRaceState);
  }
  console.log("[http-rpc-security] Association membership changed during allocation; fulfillment rolled back with no reward/reserve and membership state restored.");

  // Test-only proof: SQLite/D1 can enforce arbitrary-precision TAHAWY claim caps
  // with decimal-string digit addition inside a database trigger. No production
  // table, migration, source status, or financial row is modified by this fixture.
  const partialDecimalSqlPath = join(persistDir, "partial-decimal-guard.sql");
  const partialDecimalSchema = `
    CREATE TABLE rpc_test_tahawy_claim_caps (
      id TEXT PRIMARY KEY,
      amount_tahawy TEXT NOT NULL CHECK (
        typeof(amount_tahawy)='text' AND length(amount_tahawy)>0
        AND amount_tahawy NOT GLOB '*[^0-9]*'
        AND substr(amount_tahawy,1,1) GLOB '[1-9]'
      )
    );
    CREATE TRIGGER rpc_test_tahawy_claim_caps_immutable_update
    BEFORE UPDATE ON rpc_test_tahawy_claim_caps
    BEGIN SELECT RAISE(ABORT,'test TAHAWY claim cap is immutable'); END;
    CREATE TRIGGER rpc_test_tahawy_claim_caps_no_delete
    BEFORE DELETE ON rpc_test_tahawy_claim_caps
    BEGIN SELECT RAISE(ABORT,'test TAHAWY claim cap cannot be deleted'); END;
    CREATE TRIGGER rpc_test_tahawy_claim_caps_no_replace
    BEFORE INSERT ON rpc_test_tahawy_claim_caps
    WHEN EXISTS (SELECT 1 FROM rpc_test_tahawy_claim_caps WHERE id=NEW.id)
    BEGIN SELECT RAISE(ABORT,'test TAHAWY claim cap cannot be replaced'); END;
    CREATE TABLE rpc_test_tahawy_partial_rows (
      id TEXT PRIMARY KEY,
      claim_id TEXT NOT NULL REFERENCES rpc_test_tahawy_claim_caps(id),
      amount_tahawy TEXT NOT NULL CHECK (
        typeof(amount_tahawy)='text' AND length(amount_tahawy)>0
        AND amount_tahawy NOT GLOB '*[^0-9]*'
        AND substr(amount_tahawy,1,1) GLOB '[1-9]'
      ),
      idempotency_key TEXT NOT NULL,
      UNIQUE(claim_id,idempotency_key)
    );
    CREATE TRIGGER rpc_test_tahawy_partial_rows_immutable_update
    BEFORE UPDATE ON rpc_test_tahawy_partial_rows
    BEGIN SELECT RAISE(ABORT,'test partial compensation facts are immutable'); END;
    CREATE TRIGGER rpc_test_tahawy_partial_rows_no_delete
    BEFORE DELETE ON rpc_test_tahawy_partial_rows
    BEGIN SELECT RAISE(ABORT,'test partial compensation facts cannot be deleted'); END;
    CREATE TRIGGER rpc_test_tahawy_partial_rows_no_replace
    BEFORE INSERT ON rpc_test_tahawy_partial_rows
    WHEN EXISTS (
      SELECT 1 FROM rpc_test_tahawy_partial_rows existing
      WHERE existing.id=NEW.id
         OR (existing.claim_id=NEW.claim_id AND existing.idempotency_key=NEW.idempotency_key)
    )
    BEGIN SELECT RAISE(ABORT,'test partial compensation facts cannot be replaced'); END;
    -- Disposable D1 fixtures mirror only the production source columns used by
    -- the aggregation claim handler. They are not production tables or migrations.
    CREATE TABLE rpc_test_referral_sources (
      id TEXT PRIMARY KEY, beneficiary_user_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL, amount_tahawy TEXT NOT NULL,
      currency TEXT NOT NULL, status TEXT NOT NULL
    );
    CREATE TRIGGER rpc_test_referral_sources_immutable_update
    BEFORE UPDATE ON rpc_test_referral_sources
    BEGIN SELECT RAISE(ABORT,'test partial compensation source facts are immutable'); END;
    CREATE TRIGGER rpc_test_referral_sources_no_delete
    BEFORE DELETE ON rpc_test_referral_sources
    BEGIN SELECT RAISE(ABORT,'test partial compensation source facts cannot be deleted'); END;
    CREATE TRIGGER rpc_test_referral_sources_no_replace
    BEFORE INSERT ON rpc_test_referral_sources
    WHEN EXISTS (SELECT 1 FROM rpc_test_referral_sources WHERE id=NEW.id)
    BEGIN SELECT RAISE(ABORT,'test partial compensation source facts cannot be replaced'); END;
    CREATE TABLE rpc_test_association_tahawy_sources (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, order_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL, amount_tahawy TEXT NOT NULL,
      currency TEXT NOT NULL, status TEXT NOT NULL
    );
    CREATE TRIGGER rpc_test_association_tahawy_sources_immutable_update
    BEFORE UPDATE ON rpc_test_association_tahawy_sources
    BEGIN SELECT RAISE(ABORT,'test partial compensation source facts are immutable'); END;
    CREATE TRIGGER rpc_test_association_tahawy_sources_no_delete
    BEFORE DELETE ON rpc_test_association_tahawy_sources
    BEGIN SELECT RAISE(ABORT,'test partial compensation source facts cannot be deleted'); END;
    CREATE TRIGGER rpc_test_association_tahawy_sources_no_replace
    BEFORE INSERT ON rpc_test_association_tahawy_sources
    WHEN EXISTS (SELECT 1 FROM rpc_test_association_tahawy_sources WHERE id=NEW.id)
    BEGIN SELECT RAISE(ABORT,'test partial compensation source facts cannot be replaced'); END;
    CREATE TABLE rpc_test_association_pool_sources (
      id TEXT PRIMARY KEY, allocation_id TEXT NOT NULL, order_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL, amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL, status TEXT NOT NULL
    );
    CREATE TRIGGER rpc_test_association_pool_sources_immutable_update
    BEFORE UPDATE ON rpc_test_association_pool_sources
    BEGIN SELECT RAISE(ABORT,'test partial compensation source facts are immutable'); END;
    CREATE TRIGGER rpc_test_association_pool_sources_no_delete
    BEFORE DELETE ON rpc_test_association_pool_sources
    BEGIN SELECT RAISE(ABORT,'test partial compensation source facts cannot be deleted'); END;
    CREATE TRIGGER rpc_test_association_pool_sources_no_replace
    BEFORE INSERT ON rpc_test_association_pool_sources
    WHEN EXISTS (SELECT 1 FROM rpc_test_association_pool_sources WHERE id=NEW.id)
    BEGIN SELECT RAISE(ABORT,'test partial compensation source facts cannot be replaced'); END;
    CREATE TABLE rpc_test_tahawy_claim_source_context (
      claim_id TEXT PRIMARY KEY REFERENCES rpc_test_tahawy_claim_caps(id),
      source_type TEXT NOT NULL, source_id TEXT NOT NULL,
      account_user_id TEXT NOT NULL, source_amount_tahawy TEXT NOT NULL,
      source_amount_minor TEXT NOT NULL, source_currency TEXT NOT NULL
    );
    CREATE TRIGGER rpc_test_tahawy_claim_source_context_immutable_update
    BEFORE UPDATE ON rpc_test_tahawy_claim_source_context
    BEGIN SELECT RAISE(ABORT,'test partial compensation source context is immutable'); END;
    CREATE TRIGGER rpc_test_tahawy_claim_source_context_no_delete
    BEFORE DELETE ON rpc_test_tahawy_claim_source_context
    BEGIN SELECT RAISE(ABORT,'test partial compensation source context cannot be deleted'); END;
    CREATE TRIGGER rpc_test_tahawy_claim_source_context_no_replace
    BEFORE INSERT ON rpc_test_tahawy_claim_source_context
    WHEN EXISTS (SELECT 1 FROM rpc_test_tahawy_claim_source_context WHERE claim_id=NEW.claim_id)
    BEGIN SELECT RAISE(ABORT,'test partial compensation source context cannot be replaced'); END;
    CREATE VIEW rpc_test_tahawy_partial_totals AS
    WITH RECURSIVE
    items AS (
      SELECT claim_id,row_number() OVER(PARTITION BY claim_id ORDER BY id) AS rn,amount_tahawy AS amount
      FROM rpc_test_tahawy_partial_rows
    ),
    sum_state(claim_id,rn,digit_pos,sum_text,carry,partial_text) AS (
      SELECT claim_id,1,1,'0',0,'' FROM items GROUP BY claim_id
      UNION ALL
      SELECT state.claim_id,
        CASE WHEN state.digit_pos>max(length(state.sum_text),length(item.amount)) AND state.carry=0
          THEN state.rn+1 ELSE state.rn END,
        CASE WHEN state.digit_pos>max(length(state.sum_text),length(item.amount)) AND state.carry=0
          THEN 1 ELSE state.digit_pos+1 END,
        CASE WHEN state.digit_pos>max(length(state.sum_text),length(item.amount)) AND state.carry=0
          THEN state.partial_text ELSE state.sum_text END,
        CASE WHEN state.digit_pos>max(length(state.sum_text),length(item.amount)) AND state.carry=0
          THEN 0 ELSE (
            CAST(COALESCE(NULLIF(substr(state.sum_text,length(state.sum_text)-state.digit_pos+1,1),''),'0') AS INTEGER)
            + CAST(COALESCE(NULLIF(substr(item.amount,length(item.amount)-state.digit_pos+1,1),''),'0') AS INTEGER)
            + state.carry
          )/10 END,
        CASE WHEN state.digit_pos>max(length(state.sum_text),length(item.amount)) AND state.carry=0
          THEN '' ELSE CAST((
            CAST(COALESCE(NULLIF(substr(state.sum_text,length(state.sum_text)-state.digit_pos+1,1),''),'0') AS INTEGER)
            + CAST(COALESCE(NULLIF(substr(item.amount,length(item.amount)-state.digit_pos+1,1),''),'0') AS INTEGER)
            + state.carry
          )%10 AS TEXT)||state.partial_text END
      FROM sum_state state JOIN items item
        ON item.claim_id=state.claim_id AND item.rn=state.rn
    )
    SELECT claim_id,sum_text AS amount_tahawy
    FROM sum_state
    WHERE rn=(SELECT count(*)+1 FROM items WHERE items.claim_id=sum_state.claim_id)
      AND digit_pos=1 AND carry=0 AND partial_text='';
    CREATE TRIGGER rpc_test_tahawy_partial_source_guard
    BEFORE INSERT ON rpc_test_tahawy_partial_rows
    WHEN NOT EXISTS (
      SELECT 1
      FROM rpc_test_tahawy_claim_source_context context
      JOIN rpc_test_tahawy_claim_caps claim ON claim.id=context.claim_id
      JOIN rpc_test_referral_sources source
        ON context.source_type='referral_tree_reward'
       AND source.id=context.source_id
      WHERE context.claim_id=NEW.claim_id
        AND context.account_user_id=source.beneficiary_user_id
        AND context.source_amount_tahawy=source.amount_tahawy
        AND claim.amount_tahawy=source.amount_tahawy
        AND context.source_amount_minor=CAST(source.amount_minor AS TEXT)
        AND context.source_currency=source.currency
        AND source.status='held'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM rpc_test_tahawy_claim_source_context context
      JOIN rpc_test_tahawy_claim_caps claim ON claim.id=context.claim_id
      JOIN rpc_test_association_tahawy_sources source
        ON context.source_type='association_reward_tahawy'
       AND source.id=context.source_id
      JOIN rpc_test_association_pool_sources pool
        ON pool.allocation_id=source.allocation_id
       AND pool.order_id=source.order_id
       AND pool.merchant_id=source.merchant_id
       AND pool.currency=source.currency
      WHERE context.claim_id=NEW.claim_id
        AND context.account_user_id=source.merchant_id
        AND context.source_amount_tahawy=source.amount_tahawy
        AND claim.amount_tahawy=source.amount_tahawy
        AND context.source_amount_minor=CAST(pool.amount_minor AS TEXT)
        AND context.source_currency=source.currency
        AND source.status='held'
    )
    BEGIN
      SELECT RAISE(ABORT,'test partial compensation source linkage mismatch');
    END;

    CREATE TRIGGER rpc_test_tahawy_partial_cap
    AFTER INSERT ON rpc_test_tahawy_partial_rows
    WHEN EXISTS (
      SELECT 1 FROM rpc_test_tahawy_claim_caps claim
      JOIN rpc_test_tahawy_partial_totals total ON total.claim_id=claim.id
      WHERE claim.id=NEW.claim_id AND (
        length(total.amount_tahawy)>length(claim.amount_tahawy)
        OR (length(total.amount_tahawy)=length(claim.amount_tahawy)
          AND total.amount_tahawy>claim.amount_tahawy)
      )
    )
    BEGIN SELECT RAISE(ABORT,'test TAHAWY exact decimal cap exceeded'); END;
  `;
  const maxClaimAmount = "9".repeat(256);
  const nearCapAmount = "9".repeat(255) + "8";
  writeFileSync(partialDecimalSqlPath, partialDecimalSchema + "\n" +
    "INSERT INTO rpc_test_tahawy_claim_caps(id,amount_tahawy) VALUES('rpc-decimal-claim','" + maxClaimAmount + "');\n" +
    "INSERT INTO rpc_test_referral_sources(id,beneficiary_user_id,amount_minor,amount_tahawy,currency,status) VALUES('rpc-decimal-source','rpc-decimal-beneficiary',100,'" + maxClaimAmount + "','EGP','held');\n" +
    "INSERT INTO rpc_test_tahawy_claim_source_context(claim_id,source_type,source_id,account_user_id,source_amount_tahawy,source_amount_minor,source_currency) VALUES('rpc-decimal-claim','referral_tree_reward','rpc-decimal-source','rpc-decimal-beneficiary','" + maxClaimAmount + "','100','EGP');\n" +
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-a','rpc-decimal-claim','" + nearCapAmount + "','decimal-a');\n" +
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-b','rpc-decimal-claim','1','decimal-b');\n");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--file", partialDecimalSqlPath]);
  const exactDecimalTotal = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT amount_tahawy FROM rpc_test_tahawy_partial_totals WHERE claim_id='rpc-decimal-claim';"]);
  if (!exactDecimalTotal.includes(maxClaimAmount)) {
    throw new Error("D1 exact decimal-string accumulation did not preserve a 256-digit boundary: " + exactDecimalTotal);
  }
  expectSqlRejection(
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-over','rpc-decimal-claim','1','decimal-over');",
    "direct SQL TAHAWY partial compensation above a 256-digit claim cap",
  );
  const decimalGuardState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-decimal-claim')||'|'||(SELECT amount_tahawy FROM rpc_test_tahawy_partial_totals WHERE claim_id='rpc-decimal-claim');"]);
  if (!decimalGuardState.includes("2|" + maxClaimAmount)) {
    throw new Error("D1 exact-decimal cap trigger did not roll back the over-cap direct SQL insert: " + decimalGuardState);
  }
  expectSqlGuardRejection(
    "UPDATE rpc_test_tahawy_partial_rows SET amount_tahawy='1' WHERE id='rpc-decimal-a';",
    "direct SQL mutation of an appended partial-compensation fact",
    "test partial compensation facts are immutable",
  );
  expectSqlGuardRejection(
    "DELETE FROM rpc_test_tahawy_partial_rows WHERE id='rpc-decimal-a';",
    "direct SQL deletion of an appended partial-compensation fact",
    "test partial compensation facts cannot be deleted",
  );
  expectSqlGuardRejection(
    "UPDATE rpc_test_tahawy_claim_caps SET amount_tahawy='1' WHERE id='rpc-decimal-claim';",
    "direct SQL mutation of the original claim cap",
    "test TAHAWY claim cap is immutable",
  );
  expectSqlGuardRejection(
    "DELETE FROM rpc_test_tahawy_claim_caps WHERE id='rpc-decimal-claim';",
    "direct SQL deletion of the original claim cap",
    "test TAHAWY claim cap cannot be deleted",
  );
  expectSqlGuardRejection(
    "INSERT OR REPLACE INTO rpc_test_tahawy_claim_caps(id,amount_tahawy) VALUES('rpc-decimal-claim','1');",
    "direct SQL REPLACE of the original claim cap",
    "test TAHAWY claim cap cannot be replaced",
  );
  expectSqlGuardRejection(
    "INSERT OR REPLACE INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-replace','rpc-decimal-claim','1','decimal-a');",
    "direct SQL REPLACE of an appended partial-compensation fact",
    "test partial compensation facts cannot be replaced",
  );
  console.log("[http-rpc-security] disposable D1 trigger enforced exact 256-digit TAHAWY decimal accumulation, over-cap rejection, immutable claim caps, and append-only partial facts.");

  // D1 test-only source-lineage guard. It exercises real D1 trigger semantics
  // against disposable tables shaped after the production source columns; it
  // does not create a production writer or claim that precision provenance exists.
  const sourceLineageSeed = [
    "INSERT INTO rpc_test_tahawy_claim_caps(id,amount_tahawy) VALUES('rpc-source-referral-valid','1000'),('rpc-source-referral-wrong-beneficiary','1000'),('rpc-source-referral-wrong-tahawy','1000'),('rpc-source-referral-wrong-minor','1000'),('rpc-source-referral-wrong-currency','1000'),('rpc-source-referral-released','1000'),('rpc-source-association-valid','1000'),('rpc-source-association-wrong-link','1000'),('rpc-source-association-wrong-minor','1000'),('rpc-source-association-wrong-currency','1000'),('rpc-source-missing-context','1000');",
    "INSERT INTO rpc_test_referral_sources(id,beneficiary_user_id,amount_minor,amount_tahawy,currency,status) VALUES('rpc-referral-held','rpc-beneficiary-a',100,'1000','EGP','held'),('rpc-referral-released','rpc-beneficiary-a',100,'1000','EGP','released');",
    "INSERT INTO rpc_test_association_tahawy_sources(id,allocation_id,order_id,merchant_id,amount_tahawy,currency,status) VALUES('rpc-association-held','rpc-allocation-a','rpc-order-a','rpc-association-merchant','1000','EGP','held'),('rpc-association-usd','rpc-allocation-usd','rpc-order-usd','rpc-association-merchant','1000','USD','held'),('rpc-association-wrong-link','rpc-allocation-wrong','rpc-order-wrong','rpc-association-merchant','1000','EGP','held');",
    "INSERT INTO rpc_test_association_pool_sources(id,allocation_id,order_id,merchant_id,amount_minor,currency,status) VALUES('rpc-association-pool-a','rpc-allocation-a','rpc-order-a','rpc-association-merchant',100,'EGP','held'),('rpc-association-pool-usd-mismatch','rpc-allocation-usd','rpc-order-usd','rpc-association-merchant',100,'EGP','held'),('rpc-association-pool-wrong-link','rpc-allocation-other','rpc-order-wrong','rpc-association-merchant',100,'EGP','held');",
    "INSERT INTO rpc_test_tahawy_claim_source_context(claim_id,source_type,source_id,account_user_id,source_amount_tahawy,source_amount_minor,source_currency) VALUES('rpc-source-referral-valid','referral_tree_reward','rpc-referral-held','rpc-beneficiary-a','1000','100','EGP'),('rpc-source-referral-wrong-beneficiary','referral_tree_reward','rpc-referral-held','rpc-beneficiary-b','1000','100','EGP'),('rpc-source-referral-wrong-tahawy','referral_tree_reward','rpc-referral-held','rpc-beneficiary-a','999','100','EGP'),('rpc-source-referral-wrong-minor','referral_tree_reward','rpc-referral-held','rpc-beneficiary-a','1000','99','EGP'),('rpc-source-referral-wrong-currency','referral_tree_reward','rpc-referral-held','rpc-beneficiary-a','1000','100','USD'),('rpc-source-referral-released','referral_tree_reward','rpc-referral-released','rpc-beneficiary-a','1000','100','EGP'),('rpc-source-association-valid','association_reward_tahawy','rpc-association-held','rpc-association-merchant','1000','100','EGP'),('rpc-source-association-wrong-link','association_reward_tahawy','rpc-association-wrong-link','rpc-association-merchant','1000','100','EGP'),('rpc-source-association-wrong-minor','association_reward_tahawy','rpc-association-held','rpc-association-merchant','1000','99','EGP'),('rpc-source-association-wrong-currency','association_reward_tahawy','rpc-association-usd','rpc-association-merchant','1000','100','USD');",
  ].join("\n");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", sourceLineageSeed]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-source-referral-valid-row','rpc-source-referral-valid','1','source-referral-valid'),('rpc-source-association-valid-row','rpc-source-association-valid','1','source-association-valid');"]);
  expectSqlGuardRejection(
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-source-referral-wrong-beneficiary-row','rpc-source-referral-wrong-beneficiary','1','source-referral-wrong-beneficiary');",
    "D1 source beneficiary mismatch",
    "test partial compensation source linkage mismatch",
  );
  expectSqlGuardRejection(
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-source-association-wrong-link-row','rpc-source-association-wrong-link','1','source-association-wrong-link');",
    "D1 Association pool allocation-link mismatch",
    "test partial compensation source linkage mismatch",
  );
  expectSqlGuardRejection(
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-source-missing-context-row','rpc-source-missing-context','1','source-missing-context');",
    "D1 missing claim source context",
    "test partial compensation source linkage mismatch",
  );
  expectSqlGuardRejection(
    "UPDATE rpc_test_referral_sources SET amount_tahawy='999' WHERE id='rpc-referral-held';",
    "direct SQL mutation of immutable Referral source facts",
    "test partial compensation source facts are immutable",
  );
  expectSqlGuardRejection(
    "INSERT OR REPLACE INTO rpc_test_referral_sources(id,beneficiary_user_id,amount_minor,amount_tahawy,currency,status) VALUES('rpc-referral-held','rpc-beneficiary-a',100,'999','EGP','held');",
    "direct SQL REPLACE of immutable Referral source facts",
    "test partial compensation source facts cannot be replaced",
  );
  expectSqlGuardRejection(
    "UPDATE rpc_test_association_tahawy_sources SET amount_tahawy='999' WHERE id='rpc-association-held';",
    "direct SQL mutation of immutable Association TAHAWY source facts",
    "test partial compensation source facts are immutable",
  );
  expectSqlGuardRejection(
    "INSERT OR REPLACE INTO rpc_test_association_tahawy_sources(id,allocation_id,order_id,merchant_id,amount_tahawy,currency,status) VALUES('rpc-association-held','rpc-allocation-a','rpc-order-a','rpc-association-merchant','999','EGP','held');",
    "direct SQL REPLACE of immutable Association TAHAWY source facts",
    "test partial compensation source facts cannot be replaced",
  );
  expectSqlGuardRejection(
    "DELETE FROM rpc_test_association_pool_sources WHERE id='rpc-association-pool-a';",
    "direct SQL deletion of immutable Association pool source facts",
    "test partial compensation source facts cannot be deleted",
  );
  expectSqlGuardRejection(
    "INSERT OR REPLACE INTO rpc_test_association_pool_sources(id,allocation_id,order_id,merchant_id,amount_minor,currency,status) VALUES('rpc-association-pool-a','rpc-allocation-a','rpc-order-a','rpc-association-merchant',99,'EGP','held');",
    "direct SQL REPLACE of immutable Association pool source facts",
    "test partial compensation source facts cannot be replaced",
  );
  expectSqlGuardRejection(
    "UPDATE rpc_test_tahawy_claim_source_context SET source_amount_tahawy='999' WHERE claim_id='rpc-source-referral-valid';",
    "direct SQL mutation of immutable claim source context",
    "test partial compensation source context is immutable",
  );
  expectSqlGuardRejection(
    "DELETE FROM rpc_test_tahawy_claim_source_context WHERE claim_id='rpc-source-referral-valid';",
    "direct SQL deletion of immutable claim source context",
    "test partial compensation source context cannot be deleted",
  );
  expectSqlGuardRejection(
    "INSERT OR REPLACE INTO rpc_test_tahawy_claim_source_context(claim_id,source_type,source_id,account_user_id,source_amount_tahawy,source_amount_minor,source_currency) VALUES('rpc-source-referral-valid','referral_tree_reward','rpc-referral-held','rpc-beneficiary-a','1000','100','EGP');",
    "direct SQL REPLACE of immutable claim source context",
    "test partial compensation source context cannot be replaced",
  );
  for (const item of [
    ["rpc-source-referral-wrong-tahawy", "referral-wrong-tahawy"],
    ["rpc-source-referral-wrong-minor", "referral-wrong-minor"],
    ["rpc-source-referral-wrong-currency", "referral-wrong-currency"],
    ["rpc-source-referral-released", "referral-released-source"],
    ["rpc-source-association-wrong-minor", "association-wrong-pool-minor"],
    ["rpc-source-association-wrong-currency", "association-wrong-pool-currency"],
  ]) {
    expectSqlGuardRejection(
      "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('" + item[0] + "-row','" + item[0] + "','1','" + item[1] + "');",
      "D1 " + item[1],
      "test partial compensation source linkage mismatch",
    );
  }
  const sourceLineageState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-source-referral-valid')||'|'||(SELECT COUNT(*) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-source-association-valid')||'|'||(SELECT COUNT(*) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-source-referral-wrong-beneficiary')||'|'||(SELECT COUNT(*) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-source-association-wrong-link')||'|'||(SELECT COUNT(*) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-source-missing-context');"]);
  if (!/1\|1\|0\|0\|0/.test(sourceLineageState)) {
    throw new Error("D1 source-lineage trigger accepted a mismatched beneficiary or Association pool join: " + sourceLineageState);
  }
  console.log("[http-rpc-security] disposable D1 source guard accepted exact Referral/Association lineage and rejected missing context, wrong beneficiary/link, mismatched TAHAWY/minor amount or currency, released source status, and direct source/context mutation.");

  // Design-only D1 prototype for the immutable product -> order -> allocation
  // currency tuple. All objects use rpc_test_* names; no production schema changes.
  const currencyPrecisionPrototypeSql = `
    CREATE TABLE rpc_test_currency_definitions (
      currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'),
      currency_minor_digits INTEGER NOT NULL CHECK(currency_minor_digits BETWEEN 0 AND 4),
      currency_definition_version TEXT NOT NULL CHECK(length(currency_definition_version)>0),
      supported_for_commerce INTEGER NOT NULL CHECK(supported_for_commerce IN (0,1)),
      PRIMARY KEY(currency,currency_definition_version)
    );
    CREATE TABLE rpc_test_products (
      id TEXT PRIMARY KEY, price_minor INTEGER NOT NULL CHECK(price_minor>=0),
      currency TEXT, currency_minor_digits INTEGER,
      currency_definition_version TEXT
    );
    CREATE TABLE rpc_test_orders (
      id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES rpc_test_products(id),
      total_minor INTEGER NOT NULL CHECK(total_minor>=0),
      currency TEXT, currency_minor_digits INTEGER, currency_definition_version TEXT
    );
    CREATE TABLE rpc_test_allocations (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES rpc_test_orders(id),
      amount_minor INTEGER NOT NULL CHECK(amount_minor>=0),
      currency TEXT, currency_minor_digits INTEGER, currency_definition_version TEXT
    );
    INSERT INTO rpc_test_products(id,price_minor,currency,currency_minor_digits,currency_definition_version)
      VALUES('rpc-product-legacy-unknown',1000,NULL,NULL,NULL);
    CREATE TRIGGER rpc_test_currency_definition_immutable
    BEFORE UPDATE ON rpc_test_currency_definitions
    BEGIN SELECT RAISE(ABORT,'test currency definition is immutable'); END;
    CREATE TRIGGER rpc_test_currency_definition_no_delete
    BEFORE DELETE ON rpc_test_currency_definitions
    BEGIN SELECT RAISE(ABORT,'test currency definition is immutable'); END;
    CREATE TRIGGER rpc_test_product_precision_guard
    BEFORE INSERT ON rpc_test_products
    WHEN NOT EXISTS (
      SELECT 1 FROM rpc_test_currency_definitions d
      WHERE d.currency=NEW.currency
        AND d.currency_minor_digits=NEW.currency_minor_digits
        AND d.currency_definition_version=NEW.currency_definition_version
        AND d.supported_for_commerce=1
    )
    BEGIN SELECT RAISE(ABORT,'test product currency precision tuple is unsupported or mismatched'); END;
    CREATE TRIGGER rpc_test_order_precision_guard
    BEFORE INSERT ON rpc_test_orders
    WHEN NOT EXISTS (
      SELECT 1 FROM rpc_test_products p
      JOIN rpc_test_currency_definitions d
        ON d.currency=p.currency
       AND d.currency_minor_digits=p.currency_minor_digits
       AND d.currency_definition_version=p.currency_definition_version
       AND d.supported_for_commerce=1
      WHERE p.id=NEW.product_id
        AND NEW.currency=p.currency
        AND NEW.currency_minor_digits=p.currency_minor_digits
        AND NEW.currency_definition_version=p.currency_definition_version
    )
    BEGIN SELECT RAISE(ABORT,'test order currency precision tuple does not match its product'); END;
    CREATE TRIGGER rpc_test_order_precision_immutable
    BEFORE UPDATE OF product_id,currency,currency_minor_digits,currency_definition_version,total_minor
    ON rpc_test_orders
    BEGIN SELECT RAISE(ABORT,'test order financial snapshot is immutable'); END;
    CREATE TRIGGER rpc_test_allocation_precision_guard
    BEFORE INSERT ON rpc_test_allocations
    WHEN NOT EXISTS (
      SELECT 1 FROM rpc_test_orders o
      WHERE o.id=NEW.order_id
        AND NEW.currency=o.currency
        AND NEW.currency_minor_digits=o.currency_minor_digits
        AND NEW.currency_definition_version=o.currency_definition_version
    )
    BEGIN SELECT RAISE(ABORT,'test allocation currency precision tuple does not match its order'); END;
    CREATE TRIGGER rpc_test_allocation_precision_immutable
    BEFORE UPDATE OF order_id,currency,currency_minor_digits,currency_definition_version,amount_minor
    ON rpc_test_allocations
    BEGIN SELECT RAISE(ABORT,'test allocation financial snapshot is immutable'); END;
    INSERT INTO rpc_test_currency_definitions(currency,currency_minor_digits,currency_definition_version,supported_for_commerce)
      VALUES('EGP',2,'egp-v1',1),('JPY',0,'jpy-v1',0);
    INSERT INTO rpc_test_products(id,price_minor,currency,currency_minor_digits,currency_definition_version)
      VALUES('rpc-product-egp-valid',1000,'EGP',2,'egp-v1');
  `;
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", currencyPrecisionPrototypeSql]);
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "INSERT INTO rpc_test_orders(id,product_id,total_minor,currency,currency_minor_digits,currency_definition_version) VALUES('rpc-order-egp-valid','rpc-product-egp-valid',1000,'EGP',2,'egp-v1'); INSERT INTO rpc_test_allocations(id,order_id,amount_minor,currency,currency_minor_digits,currency_definition_version) VALUES('rpc-allocation-egp-valid','rpc-order-egp-valid',1000,'EGP',2,'egp-v1');"]);
  expectSqlGuardRejection(
    "INSERT INTO rpc_test_products(id,price_minor,currency,currency_minor_digits,currency_definition_version) VALUES('rpc-product-wrong-digits',1000,'EGP',3,'egp-v1');",
    "unsupported EGP exponent",
    "test product currency precision tuple is unsupported or mismatched",
  );
  expectSqlGuardRejection(
    "INSERT INTO rpc_test_orders(id,product_id,total_minor,currency,currency_minor_digits,currency_definition_version) VALUES('rpc-order-legacy-unknown','rpc-product-legacy-unknown',1000,NULL,NULL,NULL);",
    "order from a legacy product with unknown precision",
    "test order currency precision tuple does not match its product",
  );
  expectSqlGuardRejection(
    "INSERT INTO rpc_test_orders(id,product_id,total_minor,currency,currency_minor_digits,currency_definition_version) VALUES('rpc-order-wrong-version','rpc-product-egp-valid',1000,'EGP',2,'egp-v2');",
    "order with a different definition version",
    "test order currency precision tuple does not match its product",
  );
  expectSqlGuardRejection(
    "INSERT INTO rpc_test_allocations(id,order_id,amount_minor,currency,currency_minor_digits,currency_definition_version) VALUES('rpc-allocation-wrong-digits','rpc-order-egp-valid',1000,'EGP',3,'egp-v1');",
    "allocation exponent mismatch",
    "test allocation currency precision tuple does not match its order",
  );
  expectSqlGuardRejection(
    "INSERT INTO rpc_test_products(id,price_minor,currency,currency_minor_digits,currency_definition_version) VALUES('rpc-product-new-unknown',1000,NULL,NULL,NULL);",
    "new product without a currency definition snapshot",
    "test product currency precision tuple is unsupported or mismatched",
  );
  expectSqlGuardRejection(
    "UPDATE rpc_test_currency_definitions SET currency_minor_digits=3 WHERE currency='EGP' AND currency_definition_version='egp-v1';",
    "mutation of an immutable currency definition",
    "test currency definition is immutable",
  );
  expectSqlGuardRejection(
    "INSERT INTO rpc_test_allocations(id,order_id,amount_minor,currency,currency_minor_digits,currency_definition_version) VALUES('rpc-allocation-wrong-version','rpc-order-egp-valid',1000,'EGP',2,'egp-v2');",
    "allocation definition-version mismatch",
    "test allocation currency precision tuple does not match its order",
  );
  expectSqlGuardRejection(
    "UPDATE rpc_test_orders SET currency_minor_digits=3 WHERE id='rpc-order-egp-valid';",
    "mutation of an order precision snapshot",
    "test order financial snapshot is immutable",
  );
  expectSqlGuardRejection(
    "UPDATE rpc_test_allocations SET currency_definition_version='egp-v2' WHERE id='rpc-allocation-egp-valid';",
    "mutation of an allocation definition version",
    "test allocation financial snapshot is immutable",
  );
  const precisionTupleReadback = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT o.currency||'|'||o.currency_minor_digits||'|'||o.currency_definition_version||'|'||a.currency||'|'||a.currency_minor_digits||'|'||a.currency_definition_version FROM rpc_test_orders o JOIN rpc_test_allocations a ON a.order_id=o.id WHERE o.id='rpc-order-egp-valid';"]);
  if (!precisionTupleReadback.includes("EGP|2|egp-v1|EGP|2|egp-v1")) {
    throw new Error("D1 currency precision tuple propagation/readback mismatch: " + precisionTupleReadback);
  }
  console.log("[http-rpc-security] disposable D1 precision prototype enforced immutable currency definitions, new-product tuple requirement, product->order->allocation propagation, legacy-unknown order rejection, mismatch rejection, and order/allocation immutability.");


  // Two independent Wrangler/D1 processes race with distinct idempotency keys.
  // A local SQLite lock is retried only after both contenders settle; lock errors
  // are never counted as successful cap enforcement.
  const concurrentClaimSeed = [
    "INSERT INTO rpc_test_tahawy_claim_caps(id,amount_tahawy) VALUES('rpc-decimal-race-claim','1000');",
    "INSERT INTO rpc_test_referral_sources(id,beneficiary_user_id,amount_minor,amount_tahawy,currency,status) VALUES('rpc-decimal-race-source','rpc-decimal-race-beneficiary',100,'1000','EGP','held');",
    "INSERT INTO rpc_test_tahawy_claim_source_context(claim_id,source_type,source_id,account_user_id,source_amount_tahawy,source_amount_minor,source_currency) VALUES('rpc-decimal-race-claim','referral_tree_reward','rpc-decimal-race-source','rpc-decimal-race-beneficiary','1000','100','EGP');",
  ].join("\n");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", concurrentClaimSeed]);
  const concurrentInsert = (id, key) =>
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('" +
    id + "','rpc-decimal-race-claim','600','" + key + "');";
  const raceArgs = (sql) => ["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", sql];
  const raceCommands = [
    concurrentInsert("rpc-decimal-race-a", "race-key-a"),
    concurrentInsert("rpc-decimal-race-b", "race-key-b"),
  ];
  const raceResults = await Promise.all(raceCommands.map((sql) => runWranglerAsync(raceArgs(sql))));
  const isSqliteLock = (result) => /SQLITE_BUSY|database is locked|database table is locked/i.test(result.stderr + result.stdout);
  const raceSettled = await Promise.all(raceResults.map(async (result, index) =>
    result.code !== 0 && isSqliteLock(result)
      ? await runWranglerAsync(raceArgs(raceCommands[index]))
      : result
  ));
  const raceSuccesses = raceSettled.filter((result) => result.code === 0).length;
  const raceCapRejections = raceSettled.filter((result) =>
    result.code !== 0 && /test TAHAWY exact decimal cap exceeded/i.test(result.stderr + result.stdout)
  ).length;
  if (raceSuccesses !== 1 || raceCapRejections !== 1) {
    throw new Error("Concurrent distinct-key D1 inserts did not serialize to one accepted row plus one cap-trigger rejection. Results: " +
      JSON.stringify(raceSettled.map((result) => ({ code: result.code, stdout: result.stdout.slice(-1200), stderr: result.stderr.slice(-1200) }))));
  }
  const concurrentDecimalState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-decimal-race-claim')||'|'||(SELECT amount_tahawy FROM rpc_test_tahawy_partial_totals WHERE claim_id='rpc-decimal-race-claim');"]);
  if (!/1\|600/.test(concurrentDecimalState)) {
    throw new Error("Concurrent D1 cap enforcement left an unexpected row count or total: " + concurrentDecimalState);
  }
  console.log("[http-rpc-security] disposable D1 concurrent distinct-key inserts serialized: exactly one 600-unit row committed under a 1000-unit claim cap; the competing insert was rejected by the exact-decimal trigger.");
  // Use a separate below-cap claim so duplicate-key rejection cannot be
  // falsely attributed to the cumulative-cap trigger.
  const idempotencySeed = [
    "INSERT INTO rpc_test_tahawy_claim_caps(id,amount_tahawy) VALUES('rpc-decimal-idempotency-claim','1000');",
    "INSERT INTO rpc_test_referral_sources(id,beneficiary_user_id,amount_minor,amount_tahawy,currency,status) VALUES('rpc-decimal-idempotency-source','rpc-decimal-idempotency-beneficiary',100,'1000','EGP','held');",
    "INSERT INTO rpc_test_tahawy_claim_source_context(claim_id,source_type,source_id,account_user_id,source_amount_tahawy,source_amount_minor,source_currency) VALUES('rpc-decimal-idempotency-claim','referral_tree_reward','rpc-decimal-idempotency-source','rpc-decimal-idempotency-beneficiary','1000','100','EGP');",
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-idempotency-initial','rpc-decimal-idempotency-claim','50','idempotency-key-1');",
  ].join("\n");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", idempotencySeed]);
  expectSqlRejection(
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-idempotency-replay','rpc-decimal-idempotency-claim','50','idempotency-key-1');",
    "same-claim exact-payload idempotency-key duplicate below cap",
  );
  expectSqlRejection(
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-idempotency-conflict','rpc-decimal-idempotency-claim','51','idempotency-key-1');",
    "same-claim changed-payload idempotency-key conflict below cap",
  );
  const otherClaimSeed = [
    "INSERT INTO rpc_test_tahawy_claim_caps(id,amount_tahawy) VALUES('rpc-decimal-other-claim','1000');",
    "INSERT INTO rpc_test_referral_sources(id,beneficiary_user_id,amount_minor,amount_tahawy,currency,status) VALUES('rpc-decimal-other-source','rpc-decimal-other-beneficiary',100,'1000','EGP','held');",
    "INSERT INTO rpc_test_tahawy_claim_source_context(claim_id,source_type,source_id,account_user_id,source_amount_tahawy,source_amount_minor,source_currency) VALUES('rpc-decimal-other-claim','referral_tree_reward','rpc-decimal-other-source','rpc-decimal-other-beneficiary','1000','100','EGP');",
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-other-scope','rpc-decimal-other-claim','50','idempotency-key-1');",
  ].join("\n");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", otherClaimSeed]);
  const idempotencyScopeState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT (SELECT COUNT(*) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-decimal-race-claim')||'|'||(SELECT amount_tahawy FROM rpc_test_tahawy_partial_totals WHERE claim_id='rpc-decimal-race-claim')||'|'||(SELECT COUNT(*) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-decimal-idempotency-claim')||'|'||(SELECT amount_tahawy FROM rpc_test_tahawy_partial_totals WHERE claim_id='rpc-decimal-idempotency-claim')||'|'||(SELECT COUNT(*) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-decimal-other-claim')||'|'||(SELECT amount_tahawy FROM rpc_test_tahawy_partial_totals WHERE claim_id='rpc-decimal-other-claim');"]);
  if (!/1\|600\|1\|50\|1\|50/.test(idempotencyScopeState)) {
    throw new Error("D1 claim-scoped idempotency uniqueness changed an existing row or failed to allow the same key on another claim: " + idempotencyScopeState);
  }
  console.log("[http-rpc-security] disposable D1 enforces claim-scoped idempotency-key uniqueness: duplicate same-key attempts (same or changed payload) are rejected, while the same key is valid on a different claim. API replay behavior remains unimplemented/unproven.");

  // Concurrent same-key inserts must leave exactly one immutable fact. This
  // tests D1 uniqueness under two independent Wrangler processes, not API replay.
  const sameKeyRaceSeed = [
    "INSERT INTO rpc_test_tahawy_claim_caps(id,amount_tahawy) VALUES('rpc-decimal-same-key-race-claim','1000');",
    "INSERT INTO rpc_test_referral_sources(id,beneficiary_user_id,amount_minor,amount_tahawy,currency,status) VALUES('rpc-decimal-same-key-race-source','rpc-decimal-same-key-race-beneficiary',100,'1000','EGP','held');",
    "INSERT INTO rpc_test_tahawy_claim_source_context(claim_id,source_type,source_id,account_user_id,source_amount_tahawy,source_amount_minor,source_currency) VALUES('rpc-decimal-same-key-race-claim','referral_tree_reward','rpc-decimal-same-key-race-source','rpc-decimal-same-key-race-beneficiary','1000','100','EGP');",
  ].join("\n");
  runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", sameKeyRaceSeed]);
  const sameKeyRaceSql = [
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-same-key-race-a','rpc-decimal-same-key-race-claim','50','same-key-race-stable');",
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-same-key-race-b','rpc-decimal-same-key-race-claim','50','same-key-race-stable');",
  ];
  const sameKeyRaceInitial = await Promise.all(sameKeyRaceSql.map((sql) => runWranglerAsync(raceArgs(sql))));
  const sameKeyRaceSettled = await Promise.all(sameKeyRaceInitial.map(async (result, index) =>
    result.code !== 0 && isSqliteLock(result)
      ? await runWranglerAsync(raceArgs(sameKeyRaceSql[index]))
      : result
  ));
  const sameKeyRaceSuccesses = sameKeyRaceSettled.filter((result) => result.code === 0).length;
  const sameKeyRaceConflicts = sameKeyRaceSettled.filter((result) =>
    result.code !== 0 && /cannot be replaced|UNIQUE constraint failed/i.test(result.stderr + result.stdout)
  ).length;
  if (sameKeyRaceSuccesses !== 1 || sameKeyRaceConflicts !== 1) {
    throw new Error("Concurrent same-key D1 inserts did not produce one persisted fact and one uniqueness conflict: " +
      JSON.stringify(sameKeyRaceSettled.map((result) => ({ code: result.code, stdout: result.stdout.slice(-1000), stderr: result.stderr.slice(-1000) }))));
  }
  const sameKeyRaceReadback = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT id||'|'||amount_tahawy||'|'||idempotency_key FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-decimal-same-key-race-claim';"]);
  if (!sameKeyRaceReadback.includes("rpc-decimal-same-key-race-a|50|same-key-race-stable") &&
      !sameKeyRaceReadback.includes("rpc-decimal-same-key-race-b|50|same-key-race-stable")) {
    throw new Error("Concurrent same-key D1 readback did not return exactly one expected immutable fact: " + sameKeyRaceReadback);
  }
  expectSqlGuardRejection(
    "INSERT INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-same-key-changed','rpc-decimal-same-key-race-claim','51','same-key-race-stable');",
    "changed-payload reuse of a concurrently committed D1 idempotency key",
    "test partial compensation facts cannot be replaced",
  );
  const sameKeyRaceFinal = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||(SELECT amount_tahawy FROM rpc_test_tahawy_partial_totals WHERE claim_id='rpc-decimal-same-key-race-claim') FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-decimal-same-key-race-claim';"]);
  if (!/1\|50/.test(sameKeyRaceFinal)) {
    throw new Error("Same-key D1 race or changed-payload conflict altered the single committed fact: " + sameKeyRaceFinal);
  }
  console.log("[http-rpc-security] disposable D1 same-key concurrent insert test persisted exactly one 50-unit row, rejected the competing duplicate and changed-payload reuse, and verified durable readback; API-level replay remains unimplemented.");

  // REPLACE conflict resolution must not delete the immutable winning fact.
  expectSqlGuardRejection(
    "INSERT OR REPLACE INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-same-key-replace','rpc-decimal-same-key-race-claim','50','same-key-race-stable');",
    "D1 INSERT OR REPLACE against an existing partial compensation idempotency key",
    "test partial compensation facts cannot be replaced",
  );
  const sameKeyReplaceReadback = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||MIN(id)||'|'||MIN(amount_tahawy)||'|'||MIN(idempotency_key) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-decimal-same-key-race-claim';"]);
  if (!sameKeyReplaceReadback.includes("1|rpc-decimal-same-key-race-a|50|same-key-race-stable") &&
      !sameKeyReplaceReadback.includes("1|rpc-decimal-same-key-race-b|50|same-key-race-stable")) {
    throw new Error("D1 INSERT OR REPLACE changed or removed the immutable same-key race winner: " + sameKeyReplaceReadback);
  }
  console.log("[http-rpc-security] disposable D1 rejects INSERT OR REPLACE against an existing partial compensation key and preserves the original row.");

  expectSqlGuardRejection(
    "INSERT OR REPLACE INTO rpc_test_tahawy_partial_rows(id,claim_id,amount_tahawy,idempotency_key) VALUES('rpc-decimal-same-key-race-a','rpc-decimal-same-key-race-claim','51','different-replace-key');",
    "D1 INSERT OR REPLACE against an existing partial compensation row ID with a different key",
    "test partial compensation facts cannot be replaced",
  );
  const sameIdReplaceReadback = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command",
    "SELECT COUNT(*)||'|'||MIN(id)||'|'||MIN(amount_tahawy)||'|'||MIN(idempotency_key) FROM rpc_test_tahawy_partial_rows WHERE claim_id='rpc-decimal-same-key-race-claim';"]);
  if (!sameIdReplaceReadback.includes("1|rpc-decimal-same-key-race-a|50|same-key-race-stable") &&
      !sameIdReplaceReadback.includes("1|rpc-decimal-same-key-race-b|50|same-key-race-stable")) {
    throw new Error("D1 INSERT OR REPLACE by conflicting row ID changed or removed the immutable fact: " + sameIdReplaceReadback);
  }
  console.log("[http-rpc-security] disposable D1 also rejects REPLACE by primary row ID when the idempotency key differs.");

  const crossOrigin = await postServerFunction(id, { orderId: "rpc-order-own", status: "fulfilled" }, { origin: "https://attacker.invalid", includeReferer: false, cookie: "swenetr_session=rpc-session-merchant-a" });
  if (crossOrigin.response.status < 400 || crossOrigin.response.status >= 500) {
    throw new Error("Cross-origin server-function request was not rejected with a client error (HTTP " + crossOrigin.response.status + "): " + crossOrigin.body.slice(0, 800));
  }
  console.log("[http-rpc-security] authenticated cross-origin mutation rejected with HTTP " + crossOrigin.response.status + ".");

  const missingOrigin = await postServerFunction(id, { orderId: "rpc-order-own", status: "fulfilled" }, { includeOrigin: false, includeReferer: false, cookie: "swenetr_session=rpc-session-merchant-a" });
  if (missingOrigin.response.status < 400 || missingOrigin.response.status >= 500) {
    throw new Error("Authenticated request without Origin/Referer was not rejected with a client error (HTTP " + missingOrigin.response.status + "): " + missingOrigin.body.slice(0, 800));
  }
  console.log("[http-rpc-security] authenticated request with no Origin/Referer rejected with HTTP " + missingOrigin.response.status + ".");

  const finalState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT status||'|'||(SELECT COUNT(*) FROM order_events WHERE order_id='rpc-order-own')||'|'||(SELECT stock FROM products WHERE id='rpc-product-own')||'|'||(SELECT COUNT(*) FROM commission_allocations WHERE order_id='rpc-order-own') AS state FROM orders WHERE id='rpc-order-own';"]);
  if (!finalState.includes("accepted|1|5|0")) throw new Error("Unauthorized/CSRF requests changed the order, stock, event, or allocation state: " + finalState);
  console.log("[http-rpc-security] passed: real Worker RPC exercised session, role, ownership and CSRF checks; denied requests left order state accepted, stock unchanged, and no commission allocation.");
} finally {
  if (responseDropProxy) responseDropProxy.close();
  if (worker && worker.exitCode === null) worker.kill("SIGTERM");
  await new Promise((resolve) => setTimeout(resolve, 300));
  rmSync(persistDir, { recursive: true, force: true });
}
