import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";

function decodeCellHtml(value) {
  return value
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function validateOfficialRateTable(rawTableHtml) {
  const tables = [...rawTableHtml.matchAll(/<table\b[\s\S]*?<\/table>/gi)].map((match) => match[0]);
  if (tables.length !== 1) throw new Error(`Expected exactly one official rate table; received ${tables.length}.`);
  const rowHtml = [...tables[0].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) => match[1]);
  if (rowHtml.length !== 19) throw new Error(`Expected one header plus 18 currency rows; received ${rowHtml.length} rows.`);
  const rows = rowHtml.map((row) => [...row.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => decodeCellHtml(cell[1])));
  const headers = rows[0].map((value) => value.toLowerCase());
  if (headers.join("|") !== "currency|buy|sell") throw new Error(`Unexpected official rate headers: ${headers.join("|")}.`);
  const expectedNames = [
    "US Dollar", "Euro", "Pound Sterling", "Canadian Dollar", "Danish Krone",
    "Norwegian Krone", "Swedish Krona", "Swiss Franc", "Japanese Yen 100",
    "Saudi Riyal", "Kuwaiti Dinar", "UAE Dirham", "Australian Dollar",
    "Bahraini Dinar", "Omani Riyal", "Qatari Riyal", "Jordanian Dinar", "Chinese Yuan",
  ];
  const seen = new Set();
  const quotes = rows.slice(1).map((cells) => {
    if (cells.length !== 3) throw new Error(`Currency row must contain exactly three cells: ${cells.join("|")}.`);
    const [currency, buy, sell] = cells;
    if (!currency || seen.has(currency)) throw new Error(`Missing or duplicate currency label: ${currency}.`);
    seen.add(currency);
    for (const [side, value] of [["buy", buy], ["sell", sell]]) {
      if (!/^\d+\.\d{4}$/.test(value)) throw new Error(`Malformed ${side} quote for ${currency}: ${value}.`);
    }
    const buyScaled = BigInt(buy.replace(".", ""));
    const sellScaled = BigInt(sell.replace(".", ""));
    if (buyScaled <= 0n || sellScaled <= 0n || buyScaled > sellScaled) {
      throw new Error(`Invalid buy/sell ordering for ${currency}.`);
    }
    return { currency, buy, sell, quoteUnits: currency === "Japanese Yen 100" ? 100 : 1 };
  });
  if (expectedNames.some((name) => !seen.has(name)) || seen.size !== expectedNames.length) {
    throw new Error("Official currency row set differs from the reviewed 18-row source contract.");
  }
  return { headers, rowCount: quotes.length, quotes };
}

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
  const table = validateOfficialRateTable(rawTableHtml);
  const snapshot = report.parsedSnapshot;
  if (report.parserValidated !== true || !snapshot || snapshot.rowCount !== 18 || snapshot.rates?.length !== 18) {
    throw new Error("The strict CBE parser did not validate the live response in Workerd: " + JSON.stringify(report.parserError));
  }
  const parsedRows = snapshot.rates.map((rate) => ({
    currency: rate.currencyName,
    buy: rate.buyEgpPerQuoteUnit,
    sell: rate.sellEgpPerQuoteUnit,
    quoteUnits: rate.quoteUnits,
  }));
  if (JSON.stringify(parsedRows) !== JSON.stringify(table.quotes)) {
    throw new Error("Workerd parser output differs from the independent diagnostic table assertions.");
  }
  const validated = {
    diagnosticOnly: true,
    source: "CBE Official Exchange Rates",
    publicationDate: snapshot.publishedOn,
    headers: table.headers,
    rowCount: table.rowCount,
    quotes: table.quotes,
    parserValidated: true,
    parserRuntime: "local-workerd",
    responseTextSha256: report.bodySha256,
  };
  await writeFile("test-results/cbe-official-page.parsed.json", `${JSON.stringify(validated, null, 2)}\n`);
  process.stdout.write(serialized);
  process.stdout.write(`${JSON.stringify({ rawTableValidation: "passed", workerdParserValidation: "passed", publicationDate: snapshot.publishedOn, rowCount: table.rowCount, currencies: table.quotes.map((quote) => quote.currency) }, null, 2)}\n`);

  const acceptable = report.originOk === true
    && report.finalHostIsCbe === true
    && report.originHttpStatus === 200
    && report.isHtml === true
    && report.bodyTooLarge === false
    && report.hasCurrencyHeader === true
    && report.hasBuyHeader === true
    && report.hasSellHeader === true
    && report.hasOfficialSeriesLabel === true
    && report.hasAverageMarketSeriesLabel === false
    && report.parserValidated === true
    && report.parsedSnapshot?.sourceSeries === "cbe-official-exchange-rates"
    && report.parsedSnapshot?.rowCount === 18;
  if (!acceptable) {
    process.exitCode = 1;
    process.stderr.write("CBE direct GET did not satisfy the basic official-page transport checks. No parser/provider was enabled.\n");
  }
} finally {
  await stopWorker();
}
