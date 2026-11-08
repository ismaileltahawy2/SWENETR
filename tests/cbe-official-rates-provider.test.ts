import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  CBE_OFFICIAL_RATES_URL,
  CbeOfficialRatesProviderError,
  fetchCbeOfficialRates,
} from "../src/lib/commerce/cbe-official-rates-provider";

const fixture = readFileSync(
  new URL("./fixtures/cbe-official-rates-normalized-20261107.html", import.meta.url),
  "utf8",
);
const BASE_INPUT = {
  now: () => new Date("2026-11-07T12:00:00.000Z"),
};

function makeResponse(
  body: BodyInit | null = fixture,
  options: {
    status?: number;
    contentType?: string;
    url?: string;
    redirected?: boolean;
    contentLength?: string;
  } = {},
) {
  const headers = new Headers();
  if (options.contentType !== undefined) headers.set("content-type", options.contentType);
  else headers.set("content-type", "text/html; charset=utf-8");
  if (options.contentLength !== undefined) headers.set("content-length", options.contentLength);
  const response = new Response(body, { status: options.status ?? 200, headers });
  Object.defineProperty(response, "url", {
    value: options.url ?? CBE_OFFICIAL_RATES_URL,
  });
  Object.defineProperty(response, "redirected", {
    value: options.redirected ?? false,
  });
  return response;
}

function providerInput(
  response: Response,
  overrides: Partial<typeof BASE_INPUT> = {},
) {
  let calls = 0;
  const input = {
    ...BASE_INPUT,
    ...overrides,
    fetcher: async (url: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      expect(String(url)).toBe(CBE_OFFICIAL_RATES_URL);
      expect(init?.method).toBe("GET");
      expect(init?.cache).toBe("no-store");
      expect((init?.headers as Record<string, string>).accept).toBe("text/html");
      expect(init?.redirect).toBe("manual");
      return response;
    },
  };
  return { input, calls: () => calls };
}

async function expectProviderError(
  response: Response,
  code: string,
  overrides: Partial<typeof BASE_INPUT> = {},
) {
  const { input } = providerInput(response, overrides);
  try {
    await fetchCbeOfficialRates(input);
    throw new Error("Expected CBE provider to reject the supplied response.");
  } catch (error) {
    expect(error).toBeInstanceOf(CbeOfficialRatesProviderError);
    expect((error as CbeOfficialRatesProviderError).code).toBe(code);
  }
}

describe("fetchCbeOfficialRates", () => {
  test("fetches only the official CBE page and returns a fresh attributed read-only observation", async () => {
    const { input, calls } = providerInput(makeResponse());
    const result = await fetchCbeOfficialRates(input);
    expect(calls()).toBe(1);
    expect(result.source).toBe("Central Bank of Egypt");
    expect(result.sourceUrl).toBe(CBE_OFFICIAL_RATES_URL);
    expect(result.retrievedAt).toBe("2026-11-07T12:00:00.000Z");
    expect(result.todayEgyptLocalDate).toBe("2026-11-07");
    expect(result.freshnessMaxAgeDays).toBe(4);
    expect(result.snapshot.publishedOn).toBe("2026-11-05");
    expect(result.snapshot.rates).toHaveLength(18);
    expect(result.snapshot.rates.find((rate) => rate.currencyCode === "JPY")?.quoteUnits).toBe(100);
    expect(result.responseSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.redirected).toBe(false);
    expect("db" in result).toBe(false);
  });

  test("derives the freshness calendar date in Africa/Cairo, not UTC", async () => {
    const { input } = providerInput(makeResponse(), {
      now: () => new Date("2026-11-07T22:30:00.000Z"),
    });
    const result = await fetchCbeOfficialRates(input);
    expect(result.retrievedAt).toBe("2026-11-07T22:30:00.000Z");
    expect(result.todayEgyptLocalDate).toBe("2026-11-08");
  });

  test("follows only same-origin HTTPS redirects after validating the Location", async () => {
    const target = "https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates/current";
    const calls: string[] = [];
    const result = await fetchCbeOfficialRates({
      ...BASE_INPUT,
      fetcher: async (url, init) => {
        calls.push(String(url));
        expect(init?.redirect).toBe("manual");
        if (calls.length === 1) {
          return new Response(null, {
            status: 302,
            headers: { location: target },
          });
        }
        return makeResponse(fixture, { url: target });
      },
    });
    expect(calls).toEqual([CBE_OFFICIAL_RATES_URL, target]);
    expect(result.redirected).toBe(true);
  });

  test("rejects an off-origin redirect before making a request to that origin", async () => {
    let calls = 0;
    await expect(fetchCbeOfficialRates({
      ...BASE_INPUT,
      fetcher: async () => {
        calls += 1;
        return new Response(null, {
          status: 302,
          headers: { location: "https://rates.example.invalid/cbe" },
        });
      },
    })).rejects.toMatchObject({ code: "unexpected_origin" });
    expect(calls).toBe(1);
  });

  test("rejects fetchers that followed redirects automatically instead of exposing the validated chain", async () => {
    await expectProviderError(
      makeResponse(fixture, {
        url: "https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates/current",
        redirected: true,
      }),
      "unexpected_origin",
    );
  });

  test("rejects foreign final origins, non-HTTPS URLs, credentials, and nonstandard ports", async () => {
    await expectProviderError(
      makeResponse(fixture, { url: "https://rates.example.invalid/cbe" }),
      "unexpected_origin",
    );
    await expectProviderError(
      makeResponse(fixture, { url: "http://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates" }),
      "unexpected_origin",
    );
    await expectProviderError(
      makeResponse(fixture, { url: "https://user:pass@www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates" }),
      "unexpected_origin",
    );
    await expectProviderError(
      makeResponse(fixture, { url: "https://www.cbe.org.eg:8443/en/economic-research/statistics/cbe-exchange-rates" }),
      "unexpected_origin",
    );
  });

  test("rejects non-200 responses and non-HTML content", async () => {
    await expectProviderError(makeResponse("unavailable", { status: 503 }), "http_error");
    await expectProviderError(makeResponse("{}", { contentType: "application/json" }), "invalid_content_type");
    await expectProviderError(makeResponse("x", { contentType: "text/html; charset=windows-1256" }), "invalid_content_type");
  });

  test("rejects declared and streamed bodies larger than one mebibyte", async () => {
    await expectProviderError(
      makeResponse("x", { contentLength: String(1024 * 1024 + 1) }),
      "response_too_large",
    );
    await expectProviderError(
      makeResponse("x".repeat(1024 * 1024 + 1)),
      "response_too_large",
    );
  });

  test("rejects empty and invalid UTF-8 response bodies", async () => {
    await expectProviderError(makeResponse(null), "empty_response");
    await expectProviderError(
      makeResponse(new Uint8Array([0xff, 0xfe])),
      "invalid_encoding",
    );
  });

  test("accepts exactly four calendar days and rejects the fifth", async () => {
    const { input } = providerInput(makeResponse(), {
      now: () => new Date("2026-11-09T12:00:00.000Z"),
    });
    const result = await fetchCbeOfficialRates(input);
    expect(result.freshnessMaxAgeDays).toBe(4);
  });

  test("rejects CBE data more than four calendar days old", async () => {
    await expectProviderError(
      makeResponse(),
      "stale_rate",
      { now: () => new Date("2026-11-10T12:00:00.000Z") },
    );
  });

  test("requires a valid server clock before network access", async () => {
    let called = false;
    const fetcher = async () => {
      called = true;
      return makeResponse();
    };
    await expect(fetchCbeOfficialRates({
      ...BASE_INPUT,
      now: () => new Date("invalid"),
      fetcher,
    })).rejects.toMatchObject({ code: "invalid_input" });
    expect(called).toBe(false);
  });

  test("preserves strict parser failures instead of returning a partial quote set", async () => {
    const malformed = fixture.replace("<td>Euro</td>", "<td>Unknown Currency</td>");
    const { input } = providerInput(makeResponse(malformed));
    await expect(fetchCbeOfficialRates(input)).rejects.toMatchObject({
      code: "unknown_currency",
    });
  });

  test("resolves relative same-origin redirect locations against the current request URL", async () => {
    const target = new URL(
      "./current",
      CBE_OFFICIAL_RATES_URL + "/",
    ).toString();
    const calls: string[] = [];
    const result = await fetchCbeOfficialRates({
      ...BASE_INPUT,
      fetcher: async (url, init) => {
        calls.push(String(url));
        expect(init?.redirect).toBe("manual");
        if (calls.length === 1) {
          return new Response(null, {
            status: 302,
            headers: { location: "/en/economic-research/statistics/cbe-exchange-rates/current" },
          });
        }
        return makeResponse(fixture, { url: target });
      },
    });
    expect(calls).toEqual([CBE_OFFICIAL_RATES_URL, target]);
    expect(result.redirected).toBe(true);
  });

  test("stops at the configured redirect limit without issuing an extra request", async () => {
    let calls = 0;
    await expect(fetchCbeOfficialRates({
      ...BASE_INPUT,
      fetcher: async (url) => {
        calls += 1;
        return new Response(null, {
          status: 302,
          headers: { location: String(url) + "?hop=" + calls },
        });
      },
    })).rejects.toMatchObject({ code: "unexpected_origin" });
    expect(calls).toBe(4);
  });

});
