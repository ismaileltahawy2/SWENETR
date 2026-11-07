import { parseCbeOfficialRatesPage } from "../src/lib/commerce/cbe-official-rates-parser.ts";

const CBE_OFFICIAL_RATES_URL = "https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates";
const MAX_RESPONSE_BYTES = 1024 * 1024;

function dateCandidates(html) {
  const found = new Set();
  const patterns = [
    /\b\d{4}-\d{2}-\d{2}\b/g,
    /\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}\b/gi,
  ];
  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) found.add(match[0]);
  }
  return [...found].slice(0, 12);
}

function extractTableHtml(html) {
  const tables = [...html.matchAll(/<table\b[\s\S]*?<\/table>/gi)].map((match) => match[0]);
  const combined = tables.join("\n\n");
  const byteLength = new TextEncoder().encode(combined).byteLength;
  return byteLength > 256 * 1024 ? null : combined;
}

async function readBoundedBody(response) {
  if (!response.body) return { html: "", bytes: 0, tooLarge: false };
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      return { html: "", bytes, tooLarge: true };
    }
    chunks.push(value);
  }
  const joined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { html: new TextDecoder().decode(joined), bytes, tooLarge: false };
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/__ready") {
      return Response.json({ ready: true, runtime: "workerd-local-cbe-probe" });
    }

    const startedAt = new Date().toISOString();
    try {
      // One ordinary server-side GET to the official public page. No browser,
      // proxy, alternate endpoint, custom identity, or access-control bypass.
      const response = await fetch(CBE_OFFICIAL_RATES_URL, {
        method: "GET",
        headers: { accept: "text/html" },
        signal: AbortSignal.timeout(12_000),
      });
      const contentType = response.headers.get("content-type") ?? "";
      let finalHostIsCbe = false;
      try { finalHostIsCbe = new URL(response.url).hostname === "www.cbe.org.eg"; } catch { /* missing or invalid final URL */ }
      const body = await readBoundedBody(response);
      const isHtml = /text\/html/i.test(contentType);
      const title = isHtml
        ? (body.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 200)
        : "";
      const hasCurrencyHeader = isHtml && /\bCurrency\b/i.test(body.html);
      const hasBuyHeader = isHtml && /\bBuy\b/i.test(body.html);
      const hasSellHeader = isHtml && /\bSell\b/i.test(body.html);
      const hasOfficialSeriesLabel = isHtml && /Official Exchange Rates/i.test(body.html);
      const hasAverageMarketSeriesLabel = isHtml && /Average (?:Market|Client) Rate/i.test(body.html);
      let parsedSnapshot = null;
      let parserError = null;
      if (isHtml && !body.tooLarge) {
        try {
          parsedSnapshot = parseCbeOfficialRatesPage(body.html);
        } catch (error) {
          parserError = {
            code: typeof error?.code === "string" ? error.code : "unexpected_parser_error",
            message: error instanceof Error ? error.message : String(error),
          };
        }
      }
      const digest = !body.tooLarge
        ? await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.html))
        : null;
      const bodySha256 = digest
        ? [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
        : null;

      return Response.json({
        diagnosticOnly: true,
        runtime: "workerd-local-cbe-probe",
        requestedUrl: CBE_OFFICIAL_RATES_URL,
        finalUrl: response.url || null,
        finalHostIsCbe,
        redirected: response.redirected,
        requestedAt: startedAt,
        completedAt: new Date().toISOString(),
        originHttpStatus: response.status,
        originOk: response.ok,
        contentType,
        cacheControl: response.headers.get("cache-control"),
        etag: response.headers.get("etag"),
        lastModified: response.headers.get("last-modified"),
        responseDate: response.headers.get("date"),
        bodyBytes: body.bytes,
        bodyTooLarge: body.tooLarge,
        bodySha256,
        isHtml,
        title,
        hasOfficialSeriesLabel,
        hasAverageMarketSeriesLabel,
        hasCurrencyHeader,
        hasBuyHeader,
        hasSellHeader,
        publicationDateCandidates: body.tooLarge ? [] : dateCandidates(body.html),
        // Diagnostic-only capture: retain semantic table fragments only.
        rawTableHtml: body.tooLarge ? null : extractTableHtml(body.html),
        parserValidated: parsedSnapshot !== null,
        parsedSnapshot,
        parserError,
        productionRuntimeClaim: false,
      });
    } catch (error) {
      return Response.json({
        diagnosticOnly: true,
        runtime: "workerd-local-cbe-probe",
        requestedUrl: CBE_OFFICIAL_RATES_URL,
        requestedAt: startedAt,
        completedAt: new Date().toISOString(),
        originOk: false,
        error: error instanceof Error ? error.message : String(error),
        parserValidated: false,
        productionRuntimeClaim: false,
      });
    }
  },
};
