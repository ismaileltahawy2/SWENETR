export type CbeCurrencyCode =
  | "USD" | "EUR" | "GBP" | "CAD" | "DKK" | "NOK" | "SEK" | "CHF"
  | "JPY" | "SAR" | "KWD" | "AED" | "AUD" | "BHD" | "OMR" | "QAR"
  | "JOD" | "CNY";

export type CbeOfficialRate = {
  currencyCode: CbeCurrencyCode;
  currencyName: string;
  buyEgpPerQuoteUnit: string;
  sellEgpPerQuoteUnit: string;
  quoteUnits: 1 | 100;
};

export type CbeOfficialRatesSnapshot = {
  sourceSeries: "cbe-official-exchange-rates";
  publishedOn: string;
  denomination: "EGP";
  headers: ["Currency", "Buy", "Sell"];
  rowCount: 18;
  rates: CbeOfficialRate[];
};

export type CbeParseErrorCode =
  | "invalid_input" | "response_too_large" | "wrong_series" | "wrong_denomination"
  | "ambiguous_publication_date" | "invalid_publication_date" | "publication_date_mismatch"
  | "unexpected_table_count" | "unexpected_headers" | "unexpected_row_count"
  | "invalid_row_shape" | "unknown_currency" | "duplicate_currency"
  | "missing_currency" | "invalid_quote" | "invalid_buy_sell_order";

export class CbeOfficialRatesParseError extends Error {
  constructor(readonly code: CbeParseErrorCode, message: string) {
    super(message);
    this.name = "CbeOfficialRatesParseError";
  }
}

const MAX_HTML_BYTES = 1024 * 1024;

const CURRENCY_BY_SOURCE_NAME: Readonly<Record<string, {
  code: CbeCurrencyCode;
  quoteUnits: 1 | 100;
}>> = {
  "US Dollar": { code: "USD", quoteUnits: 1 },
  "Euro": { code: "EUR", quoteUnits: 1 },
  "Pound Sterling": { code: "GBP", quoteUnits: 1 },
  "Canadian Dollar": { code: "CAD", quoteUnits: 1 },
  "Danish Krone": { code: "DKK", quoteUnits: 1 },
  "Norwegian Krone": { code: "NOK", quoteUnits: 1 },
  "Swedish Krona": { code: "SEK", quoteUnits: 1 },
  "Swiss Franc": { code: "CHF", quoteUnits: 1 },
  "Japanese Yen 100": { code: "JPY", quoteUnits: 100 },
  "Saudi Riyal": { code: "SAR", quoteUnits: 1 },
  "Kuwaiti Dinar": { code: "KWD", quoteUnits: 1 },
  "UAE Dirham": { code: "AED", quoteUnits: 1 },
  "Australian Dollar": { code: "AUD", quoteUnits: 1 },
  "Bahraini Dinar": { code: "BHD", quoteUnits: 1 },
  "Omani Riyal": { code: "OMR", quoteUnits: 1 },
  "Qatari Riyal": { code: "QAR", quoteUnits: 1 },
  "Jordanian Dinar": { code: "JOD", quoteUnits: 1 },
  "Chinese Yuan": { code: "CNY", quoteUnits: 1 },
};

function fail(code: CbeParseErrorCode, message: string): never {
  throw new CbeOfficialRatesParseError(code, message);
}

function decodeNumericHtmlEntity(value: string, radix: 10 | 16): string {
  const codePoint = Number.parseInt(value, radix);
  // Malformed remote HTML must not escape as a RangeError.
  if (!Number.isInteger(codePoint) || codePoint <= 0 || codePoint > 0x10ffff
    || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
    return "\uFFFD";
  }
  return String.fromCodePoint(codePoint);
}

function decodeHtmlText(value: string): string {
  return value
    .replace(/<!--[\\s\\S]*?-->/g, " ")
    .replace(/<script\\b[\\s\\S]*?<\\/script>/gi, " ")
    .replace(/<style\\b[\\s\\S]*?<\\/style>/gi, " ")
    .replace(/<br\\b[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\\d+);/g, (_match, decimal: string) => decodeNumericHtmlEntity(decimal, 10))
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => decodeNumericHtmlEntity(hex, 16))
    .replace(/\\s+/g, " ")
    .trim();
}

function toIsoDate(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || year < 1 || year > 9999) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(day) || day < 1) return null;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day > days[month - 1]) return null;
  return String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function parsePublicationDates(html: string): string {
  const text = decodeHtmlText(html);
  const ratesDateMatches = [...text.matchAll(/\bRates\s+for\s+Date\s*:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\b/gi)];
  const updatedDateMatches = [...text.matchAll(/\bLast\s+Updated\s*:\s*(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})\b/gi)];
  if (ratesDateMatches.length !== 1 || updatedDateMatches.length !== 1) {
    fail("ambiguous_publication_date", "Expected exactly one Rates for Date and one Last Updated date.");
  }

  const ratesDate = ratesDateMatches[0];
  const updatedDate = updatedDateMatches[0];
  const monthIndex = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    .indexOf(updatedDate[2].slice(0, 3).toLowerCase());
  const ratesIso = toIsoDate(Number(ratesDate[3]), Number(ratesDate[2]), Number(ratesDate[1]));
  const updatedIso = toIsoDate(Number(updatedDate[3]), monthIndex + 1, Number(updatedDate[1]));
  if (!ratesIso || !updatedIso) fail("invalid_publication_date", "CBE publication date is not a valid calendar date.");
  if (ratesIso !== updatedIso) fail("publication_date_mismatch", "Rates for Date does not match Last Updated.");
  return ratesIso;
}

function extractCellText(rowHtml: string): string[] {
  return [...rowHtml.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)]
    .map((match) => decodeHtmlText(match[1]));
}

/**
 * Parses only the CBE Official Exchange Rates HTML page.
 * This is a strict, read-only parser; it does not fetch data, apply freshness
 * policy, convert product prices, or write financial records.
 */
export function parseCbeOfficialRatesPage(html: unknown): CbeOfficialRatesSnapshot {
  if (typeof html !== "string" || html.trim().length === 0) {
    fail("invalid_input", "CBE response must be a non-empty HTML string.");
  }
  if (new TextEncoder().encode(html).byteLength > MAX_HTML_BYTES) {
    fail("response_too_large", "CBE HTML response exceeds the 1 MiB parser limit.");
  }
  if (!/CBE\s+Official\s+Exchange\s+rates/i.test(html)
    || /Average\s+(?:Market|Client)\s+Rate/i.test(html)) {
    fail("wrong_series", "Response is not the CBE Official Exchange Rates series.");
  }
  if (!/rates\s+and\s+prices\s+are\s+expressed\s+in\s+pounds/i.test(decodeHtmlText(html))) {
    fail("wrong_denomination", "CBE page does not explicitly identify pound denomination.");
  }

  const publishedOn = parsePublicationDates(html);
  const tables = [...html.matchAll(/<table\b[\s\S]*?<\/table>/gi)].map((match) => match[0]);
  if (tables.length !== 1) {
    fail("unexpected_table_count", "Expected one CBE rate table; received " + tables.length + ".");
  }

  const rowHtml = [...tables[0].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) => match[1]);
  if (rowHtml.length !== 19) {
    fail("unexpected_row_count", "Expected one header and 18 currency rows; received " + rowHtml.length + " rows.");
  }
  const rows = rowHtml.map(extractCellText);
  const headers = rows[0];
  const expectedHeaders = ["currency", "buy", "sell"];
  if (headers.length !== 3 || headers.some((header, index) => header.toLowerCase() !== expectedHeaders[index])) {
    fail("unexpected_headers", "CBE table headers must be exactly Currency, Buy, Sell.");
  }

  const seen = new Set<string>();
  const rates = rows.slice(1).map((cells): CbeOfficialRate => {
    if (cells.length !== 3) fail("invalid_row_shape", "Each CBE currency row must have exactly three cells.");
    const [currencyName, buy, sell] = cells;
    const currency = Object.prototype.hasOwnProperty.call(CURRENCY_BY_SOURCE_NAME, currencyName)
      ? CURRENCY_BY_SOURCE_NAME[currencyName]
      : undefined;
    if (!currency) fail("unknown_currency", "Unrecognized CBE currency label: " + currencyName + ".");
    if (seen.has(currency.code)) fail("duplicate_currency", "Duplicate CBE currency code: " + currency.code + ".");
    seen.add(currency.code);

    if (!/^\d+\.\d{4}$/.test(buy) || !/^\d+\.\d{4}$/.test(sell)) {
      fail("invalid_quote", "CBE Buy/Sell quote for " + currency.code + " must contain exactly four decimal places.");
    }
    const buyScaled = BigInt(buy.replace(".", ""));
    const sellScaled = BigInt(sell.replace(".", ""));
    if (buyScaled <= 0n || sellScaled <= 0n || buyScaled > sellScaled) {
      fail("invalid_buy_sell_order", "CBE Buy/Sell ordering is invalid for " + currency.code + ".");
    }

    return {
      currencyCode: currency.code,
      currencyName,
      buyEgpPerQuoteUnit: buy,
      sellEgpPerQuoteUnit: sell,
      quoteUnits: currency.quoteUnits,
    };
  });

  if (seen.size !== Object.keys(CURRENCY_BY_SOURCE_NAME).length) {
    fail("missing_currency", "CBE rate table does not contain the complete reviewed currency set.");
  }

  return {
    sourceSeries: "cbe-official-exchange-rates",
    publishedOn,
    denomination: "EGP",
    headers: ["Currency", "Buy", "Sell"],
    rowCount: 18,
    rates,
  };
}
