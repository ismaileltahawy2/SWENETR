import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { collectCurrencyPrecision } from "./currency-precision-runtime-cases.mjs";

if (!process.versions.bun) {
  throw new Error("Run this diagnostic with the pinned Bun runtime.");
}

const configPath = "wrangler.cloudflare.jsonc";
const workerEntry = "scripts/currency-precision-worker-probe.mjs";
const port = 8799;
const config = JSON.parse(await readFile(configPath, "utf8"));
const packageJson = JSON.parse(await readFile("package.json", "utf8"));
const bunReport = collectCurrencyPrecision();

// Wrangler validates the configured assets directory even though this probe
// serves only its dedicated Worker entry. The full production build is an
// earlier CI gate and may be skipped after an unrelated contract failure.
await mkdir("dist/client", { recursive: true });

let stdout = "";
let stderr = "";
let workerSpawnError = null;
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
    env: {
      ...process.env,
      CI: "1",
      WRANGLER_SEND_METRICS: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

const workerClosed = new Promise((resolve) => worker.once("close", resolve));
worker.once("error", (error) => { workerSpawnError = error; });

worker.stdout?.setEncoding("utf8");
worker.stderr?.setEncoding("utf8");
worker.stdout?.on("data", (chunk) => { stdout += chunk; });
worker.stderr?.on("data", (chunk) => { stderr += chunk; });

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function stopWorker() {
  if (workerSpawnError || worker.pid === undefined || worker.exitCode !== null || worker.signalCode !== null) return;
  worker.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => worker.once("exit", resolve)),
    wait(5000),
  ]);
  if (worker.exitCode === null && worker.signalCode === null) worker.kill("SIGKILL");
}

try {
  let workerReport = null;
  let lastError = null;

  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (workerSpawnError) {
      await Promise.race([workerClosed, wait(1000)]);
      throw new Error(
        `Wrangler failed to spawn the local precision probe (code ${workerSpawnError.code ?? "unknown"}).
`
        + `spawn error: ${workerSpawnError.message}
`
        + `stderr:
${stderr || "(empty)"}
stdout:
${stdout || "(empty)"}`,
      );
    }
    if (worker.exitCode !== null || worker.signalCode !== null) {
      // The child "exit" event can precede the final stdout/stderr data events.
      // Wait briefly for "close" so the original Wrangler diagnostic is retained.
      await Promise.race([workerClosed, wait(1000)]);
      throw new Error(
        `Wrangler exited before the probe was ready (code ${worker.exitCode}, signal ${worker.signalCode}).\n`
        + `stderr:\n${stderr || "(empty)"}\nstdout:\n${stdout || "(empty)"}`,
      );
    }

    try {
      const response = await fetch(`http://127.0.0.1:${port}/`);
      if (response.ok) {
        workerReport = await response.json();
        break;
      }
      lastError = new Error(`Worker probe returned HTTP ${response.status}.`);
    } catch (error) {
      lastError = error;
    }
    await wait(250);
  }

  if (!workerReport) {
    throw new Error(
      `Local Workerd precision probe did not start: ${lastError?.message ?? "timeout"}\n${stderr}\n${stdout}`,
    );
  }
  if (
    workerReport.runtime !== "workerd-local"
    || !Array.isArray(workerReport.entries)
    || workerReport.entries.length !== bunReport.entries.length
  ) {
    throw new Error("Local Workerd probe returned an incomplete or unexpected report.");
  }

  const expectedCodes = new Set(bunReport.entries.map((entry) => entry.code));
  const actualCodes = workerReport.entries.map((entry) => entry.code);
  const actualCodeSet = new Set(actualCodes);
  if (
    actualCodeSet.size !== actualCodes.length
    || actualCodeSet.size !== expectedCodes.size
    || [...expectedCodes].some((code) => !actualCodeSet.has(code))
  ) {
    throw new Error("Local Workerd probe returned duplicate, missing, or unexpected currency codes.");
  }

  const bunByCode = new Map(bunReport.entries.map((entry) => [entry.code, entry]));
  const workerdByCode = new Map(workerReport.entries.map((entry) => [entry.code, entry]));
  const comparison = bunReport.entries.map((bunEntry) => {
    const workerdEntry = workerdByCode.get(bunEntry.code);
    return {
      code: bunEntry.code,
      sourceMinorDigits: bunEntry.sourceMinorDigits,
      isFund: bunEntry.isFund,
      bunIntlMinorDigits: bunEntry.intlMinorDigits,
      workerdIntlMinorDigits: workerdEntry?.intlMinorDigits ?? null,
      bunMatchesSource: bunEntry.matchesSource,
      workerdMatchesSource: workerdEntry?.matchesSource ?? false,
      runtimesAgree:
        bunEntry.intlMinorDigits === (workerdEntry?.intlMinorDigits ?? null)
        && bunEntry.intlSupportsCode === (workerdEntry?.intlSupportsCode ?? null),
    };
  });

  const report = {
    diagnosticOnly: true,
    productionRuntimeClaim: false,
    bun: {
      version: process.versions.bun,
      nodeCompatibilityVersion: process.versions.node ?? null,
      icuVersion: process.versions.icu ?? null,
      supportedValuesOfAvailable: bunReport.supportedValuesOfAvailable,
      supportedCurrencyCount: bunReport.supportedCurrencyCount,
      mismatches: bunReport.entries.filter((entry) => !entry.matchesSource).map((entry) => entry.code),
    },
    workerd: {
      mode: "Wrangler local dev / local workerd",
      wranglerVersion: packageJson.devDependencies?.wrangler ?? null,
      config: configPath,
      compatibilityDate: config.compatibility_date ?? null,
      compatibilityFlags: config.compatibility_flags ?? [],
      reportedVersions: workerReport.versions,
      supportedValuesOfAvailable: workerReport.supportedValuesOfAvailable,
      supportedCurrencyCount: workerReport.supportedCurrencyCount,
      mismatches: workerReport.entries.filter((entry) => !entry.matchesSource).map((entry) => entry.code),
    },
    comparison: {
      bunWorkerdDifferences: comparison.filter((entry) => !entry.runtimesAgree).map((entry) => entry.code),
      entries: comparison,
    },
    note: "The source values are a small regression vector extracted from the user-supplied List One XML. This local diagnostic does not authenticate the source file, activate a registry, or represent production Cloudflare runtime measurements.",
  };

  const serializedReport = `${JSON.stringify(report, null, 2)}\n`;
  await mkdir("test-results", { recursive: true });
  await writeFile("test-results/currency-precision-runtime.json", serializedReport);
  process.stdout.write(serializedReport);
} finally {
  await stopWorker();
}
