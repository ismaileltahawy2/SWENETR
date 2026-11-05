import { describe, expect, test } from "bun:test";
import { inspectCurrencyListOneXml } from "../scripts/inspect-currency-list-one.mjs";

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ISO_4217 Pblshd="2026-09-17">
  <CcyTbl>
    <CcyNtry><CtryNm>EGYPT</CtryNm><CcyNm>Egyptian Pound</CcyNm><Ccy>EGP</Ccy><CcyNbr>818</CcyNbr><CcyMnrUnts>2</CcyMnrUnts></CcyNtry>
    <CcyNtry><CtryNm>JAPAN</CtryNm><CcyNm>Yen</CcyNm><Ccy>JPY</Ccy><CcyNbr>392</CcyNbr><CcyMnrUnts>0</CcyMnrUnts></CcyNtry>
    <CcyNtry><CtryNm>FUND</CtryNm><CcyNm IsFund="true">Test Fund Unit</CcyNm><Ccy>XAF</Ccy><CcyNbr>950</CcyNbr><CcyMnrUnts>N.A.</CcyMnrUnts></CcyNtry>
    <CcyNtry><CtryNm>NO CURRENCY</CtryNm><CcyNm>No universal currency</CcyNm></CcyNtry>
    <CcyNtry><CtryNm>EGYPT ALT ROW</CtryNm><CcyNm>Egyptian Pound</CcyNm><Ccy>EGP</Ccy><CcyNbr>818</CcyNbr><CcyMnrUnts>2</CcyMnrUnts></CcyNtry>
  </CcyTbl>
</ISO_4217>`;

describe("inspectCurrencyListOneXml", () => {
  test("validates rows, preserves leading-zero numeric codes and deduplicates consistent currency facts", () => {
    const report = inspectCurrencyListOneXml(xml);

    expect(report.publicationDate).toBe("2026-09-17");
    expect(report.rows).toBe(5);
    expect(report.codedRows).toBe(4);
    expect(report.noCodeRows).toBe(1);
    expect(report.uniqueCodes).toBe(3);
    expect(report.duplicateCodeRows).toBe(1);
    expect(report.fundRows).toBe(1);
    expect(report.uniqueCodesWithNaMinorUnit).toBe(1);
    expect(report.precisionCounts).toEqual({ "0": 1, "2": 1 });
    expect(report.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  test("rejects conflicting duplicate code mappings", () => {
    const conflicting = xml.replace(
      "<CcyMnrUnts>2</CcyMnrUnts></CcyNtry>\n  </CcyTbl>",
      "<CcyMnrUnts>3</CcyMnrUnts></CcyNtry>\n  </CcyTbl>",
    );
    expect(() => inspectCurrencyListOneXml(conflicting)).toThrow(/Conflicting duplicate currency code EGP/);
  });

  test("rejects malformed coded rows and non-List-One XML", () => {
    const malformed = xml.replace("<CcyNbr>818</CcyNbr>", "<CcyNbr>81</CcyNbr>");
    expect(() => inspectCurrencyListOneXml(malformed)).toThrow(/Malformed coded List One entry/);
    expect(() => inspectCurrencyListOneXml("<root/>")).toThrow(/not a supported SIX ISO_4217 List One XML/);
    expect(() => inspectCurrencyListOneXml("")).toThrow(TypeError);
  });
});
