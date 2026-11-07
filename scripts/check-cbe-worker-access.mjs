import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";

if (!process.versions.bun) {
  throw new Error("Run this opt-in diagnostic with the repository's pinned Bun runtime.");
}

const configPath = "wrangler.cbe-probe.jsonc";
const workerEntry = "scripts/cbe-worker-access-probe.mjs";
const port = 8801;
const worker = spawn(
  "node_modules/.bin/wrangler",
  [
    "dev",
    workerEntry,
    "--config",
    configPath,
    "--local",
    "--port",
    String(port),
    "--ip",
    "127.0.0.1",
    "--log-level",
    "error",
  ],
  {
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let stdout = "";
let stderr = "";
worker.stdout.setEncoding("utf8");
worker.stderr.setEncoding("utf8");
worker.stdout.on("data", (chunk) => { stdout += chunk; });
worker.stderr.on("data", (chunk) => { stderr += chunk; });

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function stopWorker() {
  if (worker.exitCode !== null || worker.signalCode !== null) return;
  worker.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => worker.once("exit", resolve)),
    wait(5000),
  ]);
  if (worker.exitCode === null && worker.signalCode === null) worker.kill("SIGKILL");
}

try {
  let ready = false;
  let lastError = null;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (worker.exitCode !== null) {
      throw new Error(`Wrangler exited before the probe was ready (code ${worker.exitCode}).`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/__ready`);
      if (response.ok) {
        const body = await response.json();
        if (body.runtime === "workerd-local-cbe-probe") {
          ready = true;
          break;
        }
      }
      lastError = new Error(`Worker readiness endpoint returned HTTP ${response.status}.`);
    } catch (error) {
      lastError = error;
    }
    await wait(250);
  }
  if (!ready) {
    throw new Error(`Local Workerd probe did not start: ${lastError?.message ?? "timeout"}\n${stderr}\n${stdout}`);
  }

  // The official origin is contacted exactly once, after local Workerd is ready.
  const response = await fetch(`http://127.0.0.1:${port}/`, {
    signal: AbortSignal.timeout(20_000),
  });
  const report = await response.json();
  if (report.runtime !== "workerd-local-cbe-probe" || report.diagnosticOnly !== true) {
    throw new Error("Worker returned an unexpected CBE probe report.");
  }

  const { rawTableHtml, ...summary } = report;
  const serialized = `${JSON.stringify(summary, null, 2)}\n`;
  await mkdir("test-results", { recursive: true });
  await writeFile("test-results/cbe-worker-access.json", serialized);
  if (typeof rawTableHtml === "string" && rawTableHtml.length > 0 && report.bodyTooLarge === false) {
    await writeFile("test-results/cbe-official-page.tables.html", rawTableHtml);
  } else {
    throw new Error("Bounded raw CBE table capture is missing or exceeds 256 KiB; refusing to mark the diagnostic complete.");
  }
  process.stdout.write(serialized);

  const acceptable = report.originOk === true
    && report.finalHostIsCbe === true
    && report.originHttpStatus === 200
    && report.isHtml === true
    && report.bodyTooLarge === false
    && report.hasCurrencyHeader === true
    && report.hasBuyHeader === true
    && report.hasSellHeader === true
    && report.hasOfficialSeriesLabel === true
    && report.hasAverageMarketSeriesLabel === false;
  if (!acceptable) {
    process.exitCode = 1;
    process.stderr.write("CBE direct GET did not satisfy the basic official-page transport checks. No parser/provider was enabled.\n");
  }
} finally {
  await stopWorker();
}
