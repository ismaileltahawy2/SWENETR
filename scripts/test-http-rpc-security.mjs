import { execFileSync, spawn } from "node:child_process";
import { closeSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { toJSONAsync } from "seroval";

const root = process.cwd();
const configPath = resolve(root, "wrangler.d1-test.jsonc");
const expectedConfigName = "swenetr-d1-test-only";
const expectedDatabaseId = "00000000-0000-0000-0000-000000000000";
const databaseName = expectedConfigName;
const baseUrl = "http://127.0.0.1:8803";
const persistDir = mkdtempSync(join(tmpdir(), "swenetr-rpc-security-"));
const workerLog = join(persistDir, "worker.log");
let worker;
let workerLogFd;

function runWrangler(args) {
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

async function postServerFunction(id, data, { origin = baseUrl, includeOrigin = true, includeReferer = true, cookie } = {}) {
  const headers = {
    "content-type": "application/json",
    "x-tsr-serverFn": "true",
    accept: "application/json",
  };
  if (includeOrigin && origin) headers.origin = origin;
  if (includeReferer) headers.referer = baseUrl + "/";
  if (cookie) headers.cookie = cookie;
  const response = await fetch(baseUrl + "/_serverFn/" + id, {
    method: "POST",
    headers,
    body: JSON.stringify(await toJSONAsync({ data })),
  });
  const body = await response.text();
  let wire;
  try { wire = JSON.parse(body); } catch { wire = null; }
  return { response, body, wire, okValue: decodeOkValue(wire) };
}

function assertDenied(result, label) {
  if (result.response.status >= 500) {
    throw new Error(label + " returned HTTP " + result.response.status + ": " + result.body.slice(0, 800));
  }
  if (result.response.status < 400 && result.okValue?.t === 2 && result.okValue?.s === 2) {
    throw new Error(label + " unexpectedly returned a successful server-function result: " + result.body.slice(0, 800));
  }
  if (result.response.status < 400 && !(result.okValue?.t === 2 && result.okValue?.s === 3)) {
    throw new Error(label + " returned neither an HTTP denial nor a decoded ok:false result: " + result.body.slice(0, 800));
  }
}

try {
  const config = readFileSync(configPath, "utf8");
  if (!config.includes('"name": "' + expectedConfigName + '"') ||
      !config.includes('"database_name": "' + expectedConfigName + '"') ||
      !config.includes('"database_id": "' + expectedDatabaseId + '"') ||
      !config.includes('"binding": "DB"')) {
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

  const status = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT COUNT(*) AS count FROM orders;"]);
  if (!/\bcount\b[\s\S]*\b0\b/.test(status) && !/\b0\b/.test(status)) {
    throw new Error("Fresh local test database unexpectedly contains order fixtures: " + status);
  }

  const id = findRpcId("updateOrderStatus");
  workerLogFd = undefined;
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

  const sameOrigin = await postServerFunction(id, { orderId: "rpc-no-order", status: "fulfilled" });
  if (sameOrigin.response.status >= 500) {
    throw new Error("Same-origin unauthenticated RPC returned HTTP " + sameOrigin.response.status + ": " + sameOrigin.body.slice(0, 800));
  }
  if (!(sameOrigin.okValue?.t === 2 && sameOrigin.okValue?.s === 3)) {
    throw new Error("Same-origin unauthenticated RPC did not return the expected ok:false result: " + sameOrigin.body.slice(0, 800));
  }
  console.log("[http-rpc-security] same-origin unauthenticated updateOrderStatus denied through actual RPC.");

  const crossOrigin = await postServerFunction(id, { orderId: "rpc-no-order", status: "fulfilled" }, { origin: "https://attacker.invalid" });
  if (crossOrigin.response.status < 400 || crossOrigin.response.status >= 500) {
    throw new Error("Cross-origin server-function request was not rejected with a client error (HTTP " + crossOrigin.response.status + "): " + crossOrigin.body.slice(0, 800));
  }
  console.log("[http-rpc-security] cross-origin server-function request rejected with HTTP " + crossOrigin.response.status + ".");

  const missingOrigin = await postServerFunction(id, { orderId: "rpc-no-order", status: "fulfilled" }, { includeOrigin: false, includeReferer: false });
  assertDenied(missingOrigin, "server-function request with Origin and Referer absent");
  console.log("[http-rpc-security] request with no Origin/Referer was denied.");

  const finalState = runWrangler(["d1", "execute", databaseName, "--local", "--persist-to", persistDir, "--config", configPath, "--command", "SELECT (SELECT COUNT(*) FROM orders) AS orders,(SELECT COUNT(*) FROM order_events) AS events,(SELECT COUNT(*) FROM commission_allocations) AS allocations;"]);
  if (!/\b0\b/.test(finalState)) throw new Error("Unauthenticated/CSRF requests changed local commerce state: " + finalState);
  console.log("[http-rpc-security] passed: real built Worker RPC denied unauthorized/cross-origin requests and left fresh D1 state unchanged.");
} finally {
  if (worker && worker.exitCode === null) worker.kill("SIGTERM");
  if (workerLogFd !== undefined) closeSync(workerLogFd);
  await new Promise((resolve) => setTimeout(resolve, 300));
  rmSync(persistDir, { recursive: true, force: true });
}
