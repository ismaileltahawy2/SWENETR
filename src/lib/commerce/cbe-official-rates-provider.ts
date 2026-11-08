import { isCbeRateDateFresh } from "./cbe-official-rates-freshness";
import {
  parseCbeOfficialRatesPage,
  type CbeOfficialRatesSnapshot,
} from "./cbe-official-rates-parser";

export const CBE_OFFICIAL_RATES_URL =
  "https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates";
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 3;

export type CbeOfficialRatesProviderInput = {
  /** Injected fetch keeps transport deterministic in tests and server-only at call sites. */
  fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  /** Optional deterministic server clock for tests; production uses the Worker clock. */
  now?: () => Date;
  /** Mandatory owner-reviewed freshness policy; no default is inferred. */
  maxAgeDays: number;
};

export type CbeOfficialRatesObservation = {
  source: "Central Bank of Egypt";
  sourceUrl: typeof CBE_OFFICIAL_RATES_URL;
  retrievedAt: string;
  todayEgyptLocalDate: string;
  freshnessMaxAgeDays: number;
  responseSha256: string;
  redirected: boolean;
  snapshot: CbeOfficialRatesSnapshot;
};

export type CbeOfficialRatesProviderErrorCode =
  | "invalid_input"
  | "invalid_freshness_policy"
  | "fetch_failed"
  | "http_error"
  | "unexpected_origin"
  | "invalid_content_type"
  | "response_too_large"
  | "empty_response"
  | "invalid_encoding"
  | "stale_rate";

export class CbeOfficialRatesProviderError extends Error {
  constructor(readonly code: CbeOfficialRatesProviderErrorCode, message: string) {
    super(message);
    this.name = "CbeOfficialRatesProviderError";
  }
}

function fail(code: CbeOfficialRatesProviderErrorCode, message: string): never {
  throw new CbeOfficialRatesProviderError(code, message);
}

function egyptLocalDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) {
    fail("invalid_input", "The Worker could not derive the Egypt-local publication date.");
  }
  return year + "-" + month + "-" + day;
}

async function readBoundedBody(response: Response): Promise<Uint8Array> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength && /^\\d+$/.test(declaredLength)
    && Number(declaredLength) > MAX_RESPONSE_BYTES) {
    await response.body?.cancel();
    fail("response_too_large", "CBE response exceeds the 1 MiB read limit.");
  }

  if (!response.body) fail("empty_response", "CBE response has no readable body.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        fail("response_too_large", "CBE response exceeds the 1 MiB read limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) fail("empty_response", "CBE response body is empty.");
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Reads the official public CBE HTML page once, validates its origin and strict
 * table contract, and returns an attributed read-only observation. It has no
 * database/cache dependency and cannot affect product, order, or financial data.
 */
export async function fetchCbeOfficialRates(
  input: CbeOfficialRatesProviderInput,
): Promise<CbeOfficialRatesObservation> {
  if (!input || typeof input !== "object" || typeof input.fetcher !== "function") {
    fail("invalid_input", "A server-side fetch implementation is required.");
  }
  if (!Number.isSafeInteger(input.maxAgeDays) || input.maxAgeDays < 0 || input.maxAgeDays > 30) {
    fail("invalid_freshness_policy", "An explicit maxAgeDays value from 0 through 30 is required.");
  }
  const retrievedAtDate = input.now ? input.now() : new Date();
  if (!(retrievedAtDate instanceof Date) || !Number.isFinite(retrievedAtDate.getTime())) {
    fail("invalid_input", "A valid server clock value is required.");
  }
  const retrievedAt = retrievedAtDate.toISOString();
  const todayEgyptLocalDate = egyptLocalDate(retrievedAtDate);

  let requestUrl = CBE_OFFICIAL_RATES_URL;
  let response: Response | undefined;
  let redirected = false;
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    try {
      response = await input.fetcher(requestUrl, {
        method: "GET",
        headers: { accept: "text/html" },
        // Inspect redirects before following them; never send a request to an
        // off-origin Location returned by the official page.
        redirect: "manual",
        signal: AbortSignal.timeout(12_000),
      });
    } catch (error) {
      fail("fetch_failed", error instanceof Error ? error.message : String(error));
    }

    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) fail("unexpected_origin", "CBE redirect did not include a Location header.");
    if (redirectCount === MAX_REDIRECTS) {
      fail("unexpected_origin", "CBE exceeded the permitted same-origin redirect limit.");
    }
    let target: URL;
    try {
      target = new URL(location, requestUrl);
    } catch {
      fail("unexpected_origin", "CBE redirect Location is not a valid URL.");
    }
    if (target.protocol !== "https:" || target.hostname !== "www.cbe.org.eg"
      || target.port !== "" || target.username !== "" || target.password !== "") {
      fail("unexpected_origin", "CBE redirect attempted to leave the official HTTPS origin.");
    }
    requestUrl = target.toString();
    redirected = true;
  }

  if (!response) fail("fetch_failed", "CBE provider did not receive an HTTP response.");
  if (![301, 302, 303, 307, 308].includes(response.status)
    && (!response.ok || response.status !== 200)) {
    await response.body?.cancel();
    fail("http_error", "CBE official rates returned HTTP " + response.status + ".");
  }

  let finalUrl: URL;
  try {
    finalUrl = new URL(response.url);
  } catch {
    await response.body?.cancel();
    fail("unexpected_origin", "CBE response did not expose a verifiable final URL.");
  }
  if (finalUrl.protocol !== "https:" || finalUrl.hostname !== "www.cbe.org.eg"
    || finalUrl.port !== "" || finalUrl.username !== "" || finalUrl.password !== "") {
    await response.body?.cancel();
    fail("unexpected_origin", "CBE response redirected outside the official HTTPS origin.");
  }
  if (response.redirected || finalUrl.href !== new URL(requestUrl).href) {
    await response.body?.cancel();
    fail("unexpected_origin", "CBE fetcher followed an unvalidated redirect outside the manual redirect chain.");
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!/text\\/html/i.test(contentType)) {
    await response.body?.cancel();
    fail("invalid_content_type", "CBE official rates response must be HTML.");
  }
  const charset = contentType.match(/charset\\s*=\\s*["']?([^;"'\\s]+)/i)?.[1];
  if (charset && !/^utf-?8$/i.test(charset)) {
    await response.body?.cancel();
    fail("invalid_content_type", "CBE response encoding must be UTF-8.");
  }

  const rawBytes = await readBoundedBody(response);
  let html: string;
  try {
    html = new TextDecoder("utf-8", { fatal: true }).decode(rawBytes);
  } catch {
    fail("invalid_encoding", "CBE response is not valid UTF-8.");
  }

  const digest = await crypto.subtle.digest("SHA-256", rawBytes);
  const responseSha256 = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const snapshot = parseCbeOfficialRatesPage(html);
  if (!isCbeRateDateFresh({
    publishedOn: snapshot.publishedOn,
    todayEgyptLocalDate,
    maxAgeDays: input.maxAgeDays,
  })) {
    fail("stale_rate", "CBE publication date is outside the explicitly supplied freshness window.");
  }

  return {
    source: "Central Bank of Egypt",
    sourceUrl: CBE_OFFICIAL_RATES_URL,
    retrievedAt,
    todayEgyptLocalDate,
    freshnessMaxAgeDays: input.maxAgeDays,
    responseSha256,
    redirected: redirected || response.redirected,
    snapshot,
  };
}
