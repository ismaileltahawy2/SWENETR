import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  CbeOfficialRatesParseError,
  parseCbeOfficialRatesPage,
  type CbeParseErrorCode,
} from "../src/lib/commerce/cbe-official-rates-parser";

const fixture = readFileSync(
  new URL("./fixtures/cbe-official-rates-normalized-20261107.html", import.meta.url),
  "utf8",
);

function expectParseError(html: unknown, code: CbeParseErrorCode) {
  try {
    parseCbeOfficialRatesPage(html);
    throw new Error("Expected CBE parser to reject the supplied input.");
  } catch (error) {
    expect(error).toBeInstanceOf(CbeOfficialRatesParseError);
    expect((error as CbeOfficialRatesParseError).code).toBe(code);
  }
}

describe("parseCbeOfficialRatesPage", () => {
  test("parses the reviewed 18-row CBE Official Exchange Rates fixture", () => {
    const snapshot = parseCbeOfficialRatesPage(fixture);
    expect(snapshot.sourceSeries).toBe("cbe-official-exchange-rates");
    expect(snapshot.publishedOn).toBe("2026-11-05");
    expect(snapshot.denomination).toBe("EGP");
    expect(snapshot.headers).toEqual(["Currency", "Buy", "Sell"]);
    expect(snapshot.rowCount).toBe(18);
    expect(snapshot.rates).toHaveLength(18);
    expect(snapshot.rates[0]).toEqual({
      currencyCode: "USD",
      currencyName: "US Dollar",
      buyEgpPerQuoteUnit: "53.8726",
      sellEgpPerQuoteUnit: "54.0120",
      quoteUnits: 1,
    });
    expect(snapshot.rates.find((rate) => rate.currencyCode === "JPY")).toEqual({
      currencyCode: "JPY",
      currencyName: "Japanese Yen 100",
      buyEgpPerQuoteUnit: "34.0083",
      sellEgpPerQuoteUnit: "34.1049",
      quoteUnits: 100,
    });
  });

  test("rejects empty, non-string, and oversized inputs", () => {
    expectParseError("", "invalid_input");
    expectParseError(null, "invalid_input");
    expectParseError(7, "invalid_input");
    expectParseError(fixture + " ".repeat(1024 * 1024), "response_too_large");
  });

  test("rejects the wrong rate series and the Average Market/Client series", () => {
    expectParseError(fixture.replace("CBE Official Exchange rates", "CBE Exchange Rates"), "wrong_series");
    expectParseError(fixture.replace("</body>", "<p>Average Client Rate</p></body>"), "wrong_series");
  });

  test("requires the source to state that rates are expressed in pounds", () => {
    expectParseError(
      fixture.replace("rates and prices are expressed in pounds", "rates and prices are expressed in dollars"),
      "wrong_denomination",
    );
  });

  test("requires one explicit publication date pair and matching calendar dates", () => {
    expectParseError(fixture.replace("Rates for Date: 05/11/2026", "Rates for Date: 06/11/2026"), "publication_date_mismatch");
    expectParseError(fixture.replace("Rates for Date: 05/11/2026", "Rates for Date: 31/02/2026"), "invalid_publication_date");
    expectParseError(fixture.replace("Rates for Date: 05/11/2026", "Published: 05/11/2026"), "ambiguous_publication_date");
    expectParseError(fixture.replace("Last Updated: 05 Nov 2026", "Last Updated: 06 Nov 2026"), "publication_date_mismatch");
  });

  test("rejects multiple tables, wrong headers, and incomplete row sets", () => {
    expectParseError(fixture.replace("</body>", "<table></table></body>"), "unexpected_table_count");
    expectParseError(fixture.replace("<th>Buy</th>", "<th>Mid</th>"), "unexpected_headers");
    const withoutLastRow = fixture.replace(
      "<tr><td>Chinese Yuan</td><td>8.0782</td><td>8.1002</td></tr>",
      "",
    );
    expectParseError(withoutLastRow, "unexpected_row_count");
  });

  test("rejects unknown and duplicate currencies rather than silently mapping them", () => {
    expectParseError(fixture.replace("<td>Euro</td>", "<td>Atlantis Dollar</td>"), "unknown_currency");
    expectParseError(fixture.replace("<td>Euro</td>", "<td>US Dollar</td>"), "duplicate_currency");
  });

  test("rejects malformed precision, zero/negative values, and inverted buy/sell quotes", () => {
    expectParseError(fixture.replace("53.8726", "53.87"), "invalid_quote");
    expectParseError(fixture.replace("53.8726", "0.0000"), "invalid_buy_sell_order");
    expectParseError(fixture.replace("53.8726", "54.1120"), "invalid_buy_sell_order");
  });

  test("decodes valid decimal and hexadecimal numeric HTML entities in currency labels", () => {
    const html = fixture
      .replace("<td>US Dollar</td>", "<td>US&#32;Dollar</td>")
      .replace("<td>Euro</td>", "<td>&#x45;uro</td>");
    const snapshot = parseCbeOfficialRatesPage(html);
    expect(snapshot.rates[0].currencyCode).toBe("USD");
    expect(snapshot.rates[1].currencyCode).toBe("EUR");
  });

  test("rejects invalid numeric HTML entities without leaking Unicode RangeErrors", () => {
    expectParseError(
      fixture.replace("<td>US Dollar</td>", "<td>US Dollar&#x110000;</td>"),
      "unknown_currency",
    );
    expectParseError(
      fixture.replace("<td>US Dollar</td>", "<td>US Dollar&#55296;</td>"),
      "unknown_currency",
    );
    expectParseError(
      fixture.replace("<td>US Dollar</td>", "<td>US Dollar&#0;</td>"),
      "unknown_currency",
    );
  });

});
