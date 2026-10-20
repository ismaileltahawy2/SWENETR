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
      const registration = source.slice(Math.max(0, cursor - 1000), cursor + marker.length + 200);
      if (registration.includes("createServerRpc(")) {
        const id = registration.match(/id: "([a-f0-9]{64})"/)?.[1];
        if (id) return id;
      }
      cursor += marker.length;
    }
  }
  throw new Error("Could not derive the built server-function ID for " + functionName);
}
function queryState() {
  return run([
    "d1", "execute", dbName, "--local", "--persist-to", persistDir,
    "--config", config, "--command",
    "SELECT (SELECT stock FROM products WHERE id='http-product-1') || '|' || (SELECT status FROM orders WHERE id='http-order-1') || '|' || (SELECT COUNT(*) FROM order_events WHERE order_id='http-order-1') || '|' || (SELECT COUNT(*) FROM commission_allocations WHERE order_id='http-order-1') AS state",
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

  for (const name of readdirSync(join(root, "migrations")).filter((name) => /^000.*\.sql$/.test(name)).sort()) {
    const migrationPath = join(root, "migrations", name);
    const migrationSql = readFileSync(migrationPath, "utf8");
    // Strip SQL line/block comments before checking; a commented example must not count as a migration statement.
    const executableSql = migrationSql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "").trim();
    if (!/\b(?:CREATE|ALTER|INSERT|UPDATE|DELETE|DROP|PRAGMA|WITH|REPLACE)\b/i.test(executableSql)) continue;
    run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--file", migrationPath]);
  }

  writeFileSync(sqlFile, `
INSERT INTO users (id,full_name,email,password_hash,password_salt,role)
VALUES ('http-merchant-a','HTTP Test Merchant','http-merchant-a@example.invalid','not-used','not-used','merchant');
INSERT INTO products (id,owner_id,title,description,category,price_minor,currency,stock,status)
VALUES ('http-product-1','http-merchant-a','HTTP Auth Test Product','','Test',1000,'EGP',5,'active');
INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,commission_status)
VALUES ('http-order-1','http-product-1','http-merchant-a','Test Customer','01000000000','Test address',1,1000,1000,'EGP','pending','not_applicable');
`);

  run(["d1", "execute", dbName, "--local", "--persist-to", persistDir, "--config", config, "--file", sqlFile]);

  const id = findRpcId("updateOrderStatus");
  workerLogFd = openSync(workerLog, "a");
  worker = spawn("bunx", [
    "wrangler", "dev", "--local", "--persist-to", persistDir, "--config", config,
    "--ip", "127.0.0.1", "--port", "8802", "--log-level", "error",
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

  const payload = await toJSONAsync({ data: { orderId: "http-order-1", status: "accepted" } });
  const attempts = [
    { label: "HTTP-AUTH-01 no session cookie", cookie: undefined },
    { label: "HTTP-AUTH-02 unknown session cookie", cookie: "swenetr_session=invalid-session-token" },
  ];
  for (const attempt of attempts) {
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
    const denied = Array.isArray(resultKeys) && resultKeys.includes("ok")
      && Array.isArray(resultValues) && resultValues[0]?.t === 2 && resultValues[0]?.s === 3
      && responseText.includes("سجّل الدخول بحساب تاجر أولًا.");
    if (!denied) throw new Error("Expected mutation denial for " + attempt.label + "; response was: " + responseText.slice(0, 500));

    const stateOutput = queryState();
    if (!stateOutput.includes("5|pending|0|0")) {
      throw new Error(attempt.label + " changed order/stock/events/allocations. D1 output: " + stateOutput);
    }
    console.log(attempt.label + " passed: mutation denied and persisted state unchanged.");
  }
  console.log("Persisted state unchanged after both cases: stock=5, order=pending, order events=0, commission allocations=0.");
  console.log("Scope limitation: valid/expired seeded sessions, role/ownership, replay, login/logout, checkout race, and cancellation/fulfillment race remain open.");
} finally {
  if (worker && worker.exitCode === null) worker.kill("SIGTERM");
  if (workerLogFd !== undefined) closeSync(workerLogFd);
  await new Promise((resolve) => setTimeout(resolve, 300));
  rmSync(persistDir, { recursive: true, force: true });
}
