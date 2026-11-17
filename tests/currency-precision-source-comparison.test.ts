import { describe, expect, test } from "bun:test";
import {
  compareCurrencyPrecision,
  parseCldrFractions,
  parseSixListOne,
} from "../scripts/compare-currency-precision.mjs";

// Synthetic fixtures validate parser and fallback behavior; they are not upstream currency data.
const sixXml = `<?xml version="1.0" encoding="UTF-8"?>
<ISO_4217 Pblshd="2026-09-17">
  <CcyTbl>
    <CcyNtry><CtryNm>TEST A</CtryNm><CcyNm>Test A</CcyNm><Ccy>AAA</Ccy><CcyNbr>001</CcyNbr><CcyMnrUnts>2</CcyMnrUnts></CcyNtry>
    <CcyNtry><CtryNm>TEST B</CtryNm><CcyNm>Test B</CcyNm><Ccy>BBB</Ccy><CcyNbr>002</CcyNbr><CcyMnrUnts>3</CcyMnrUnts></CcyNtry>
    <CcyNtry><CtryNm>TEST FUND</CtryNm><CcyNm IsFund="true">Test Fund</CcyNm><Ccy>CCC</Ccy><CcyNbr>003</CcyNbr><CcyMnrUnts>N.A.</CcyMnrUnts></CcyNtry>
    <CcyNtry><CtryNm>NO CURRENCY</CtryNm><CcyNm>No universal currency</CcyNm></CcyNtry>
  </CcyTbl>
</ISO_4217>`;

const cldrXml = `<?xml version="1.0" encoding="UTF-8"?>
<supplementalData>
  <currencyData>
    <fractions>
      <info iso4217="AAA" digits="2" rounding="0"/>
      <info iso4217="BBB" digits="0" rounding="0" cashRounding="5"/>
      <info iso4217="DEFAULT" digits="2" rounding="0"/>
    </fractions>
  </currencyData>
</supplementalData>`;

describe("currency precision source comparison", () => {
  test("compares SIX minor units with CLDR ordinary digits and keeps cash metadata separate", () => {
    const report = compareCurrencyPrecision({ sixXml, cldrXml, cldrRelease: "synthetic-test-tag" });

    expect(report.six.publicationDate).toBe("2026-09-17");
    expect(report.six.rows).toBe(4);
    expect(report.six.uniqueCodes).toBe(3);
    expect(report.cldr.defaultDigits).toBe(2);
    expect(report.summary).toEqual({ compared: 2, matches: 1, disputed: 1, notComparable: 1 });

    const bbb = report.entries.find((entry) => entry.code === "BBB");
    expect(bbb.status).toBe("DISPUTED");
    expect(bbb.cldrDigits).toBe(0);
    expect(bbb.cashRounding).toBe(5);

    const ccc = report.entries.find((entry) => entry.code === "CCC");
    expect(ccc.status).toBe("NOT_COMPARABLE");
    expect(report.six.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(report.cldr.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  test("uses the explicit CLDR record when present and the required default for absent codes", () => {
    const report = compareCurrencyPrecision({ sixXml, cldrXml, cldrRelease: "release-test" });
    const aaa = report.entries.find((entry) => entry.code === "AAA");
    const bbb = report.entries.find((entry) => entry.code === "BBB");
    expect(aaa.cldrExplicit).toBe(true);
    expect(bbb.cldrExplicit).toBe(true);
    expect(report.entries.find((entry) => entry.code === "CCC").cldrExplicit).toBe(false);
  });

  test("rejects missing release metadata and malformed source documents", () => {
    expect(() => compareCurrencyPrecision({ sixXml, cldrXml })).toThrow(/explicit CLDR release/);
    expect(() => parseSixListOne("<root/>")).toThrow(/not a supported SIX/);
    expect(() => parseCldrFractions("<supplementalData/>")).toThrow("currencyData/fractions");
    expect(() => parseCldrFractions(cldrXml.replace('iso4217="DEFAULT" digits="2"', 'iso4217="DEFAULT" digits="x"')))
      .toThrow(/Malformed CLDR/);
  });

  test("rejects inconsistent duplicate source facts and missing CLDR fallback", () => {
    const duplicate = sixXml.replace(
      "</CcyTbl>",
      '<CcyNtry><CtryNm>TEST A DUPLICATE</CtryNm><CcyNm>Test A</CcyNm><Ccy>AAA</Ccy><CcyNbr>001</CcyNbr><CcyMnrUnts>1</CcyMnrUnts></CcyNtry></CcyTbl>',
    );
    expect(() => parseSixListOne(duplicate)).toThrow(/Conflicting duplicate SIX currency code AAA/);
    expect(() => parseCldrFractions(cldrXml.replace('<info iso4217="DEFAULT" digits="2" rounding="0"/>', "")))
      .toThrow(/DEFAULT record is required/);
  });
});
