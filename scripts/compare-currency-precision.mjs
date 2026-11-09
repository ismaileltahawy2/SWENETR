import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CODE = /^[A-Z]{3}$/;
const DIGITS = /^[0-4]$/;

function attributes(source) {
  const result = {};
  for (const match of source.matchAll(/([A-Za-z][A-Za-z0-9_-]*)="([^"]*)"/g)) {
    result[match[1]] = match[2];
  }
  return result;
}

function readTag(block, tag) {
  return block.match(new RegExp("<" + tag + "(?:\\s+[^>]*)?>([^<]*)</" + tag + ">"))?.[1]?.trim() ?? null;
}

export function parseSixListOne(xml) {
  if (typeof xml !== "string" || !xml.trim()) throw new TypeError("SIX XML must be non-empty text");
  const root = xml.match(/<ISO_4217\\s+Pblshd="(\\d{4}-\\d{2}-\\d{2})"[^>]*>/);
  if (!root || !/<CcyTbl>/.test(xml) || !/<\\/CcyTbl>/.test(xml)) {
    throw new Error("Input is not a supported SIX ISO_4217 List One XML document");
  }

  const blocks = [...xml.matchAll(/<CcyNtry>([\\s\\S]*?)<\\/CcyNtry>/g)].map((match) => match[1]);
  if (!blocks.length) throw new Error("SIX List One contains no entries");

  const rows = blocks.map((block, index) => {
    const code = readTag(block, "Ccy");
    const numeric = readTag(block, "CcyNbr");
    const minor = readTag(block, "CcyMnrUnts");
    const isFund = /<CcyNm\\s+IsFund="true"\\s*>/.test(block);
    if (!readTag(block, "CtryNm") || !readTag(block, "CcyNm")) {
      throw new Error(`Missing country or currency name at SIX row ${index + 1}`);
    }
    if (code === null && numeric === null && minor === null) {
      return { code: null, numeric: null, minor: null, isFund };
    }
    if (!code || !CODE.test(code) || !numeric || !/^\\d{3}$/.test(numeric)
      || !minor || !(minor === "N.A." || DIGITS.test(minor))) {
      throw new Error(`Malformed coded SIX List One row ${index + 1}`);
    }
    return { code, numeric, minor, isFund };
  });

  const byCode = new Map();
  for (const row of rows) {
    if (!row.code) continue;
    const previous = byCode.get(row.code);
    if (previous && (
      previous.numeric !== row.numeric || previous.minor !== row.minor || previous.isFund !== row.isFund
    )) {
      throw new Error(`Conflicting duplicate SIX currency code ${row.code}`);
    }
    if (!previous) byCode.set(row.code, row);
  }
  return { publicationDate: root[1], rows, byCode };
}

export function parseCldrFractions(xml) {
  if (typeof xml !== "string" || !xml.trim()) throw new TypeError("CLDR XML must be non-empty text");
  if (!/<supplementalData\\b/.test(xml) || !/<currencyData\\b/.test(xml) || !/<fractions\\b/.test(xml)) {
    throw new Error("Input is not CLDR supplementalData.xml with currencyData/fractions");
  }

  const fractionsBlock = xml.match(/<fractions\\b[^>]*>([\\s\\S]*?)<\\/fractions>/)?.[1];
  if (!fractionsBlock) throw new Error("CLDR currencyData/fractions section is missing");
  const byCode = new Map();

  for (const match of fractionsBlock.matchAll(/<info\\b([^>]*)\\/?>/g)) {
    const attrs = attributes(match[1]);
    const code = attrs.iso4217;
    if (!code || !(code === "DEFAULT" || CODE.test(code)) || !DIGITS.test(attrs.digits ?? "")) {
      throw new Error("Malformed CLDR currency fraction info entry");
    }
    const record = {
      digits: Number(attrs.digits),
      rounding: Number(attrs.rounding ?? "0"),
      cashDigits: attrs.cashDigits === undefined ? null : Number(attrs.cashDigits),
      cashRounding: attrs.cashRounding === undefined ? null : Number(attrs.cashRounding),
    };
    if (![record.rounding, record.cashDigits, record.cashRounding].every(
      (value) => value === null || (Number.isInteger(value) && value >= 0),
    )) {
      throw new Error(`Malformed CLDR rounding metadata for ${code}`);
    }
    const previous = byCode.get(code);
    if (previous && JSON.stringify(previous) !== JSON.stringify(record)) {
      throw new Error(`Conflicting duplicate CLDR fraction entry ${code}`);
    }
    byCode.set(code, record);
  }

  if (!byCode.has("DEFAULT")) throw new Error("CLDR fractions DEFAULT record is required for fallback");
  return byCode;
}

export function compareCurrencyPrecision({ sixXml, cldrXml, sixBytes, cldrBytes, cldrRelease }) {
  if (typeof cldrRelease !== "string" || !cldrRelease.trim()) {
    throw new Error("An explicit CLDR release/tag is required; do not infer it from file contents");
  }
  const six = parseSixListOne(sixXml);
  const cldr = parseCldrFractions(cldrXml);
  const fallback = cldr.get("DEFAULT");

  const entries = [...six.byCode.values()].sort((a, b) => a.code.localeCompare(b.code)).map((row) => {
    const cldrRecord = cldr.get(row.code) ?? fallback;
    if (row.minor === "N.A.") {
      return {
        code: row.code,
        numeric: row.numeric,
        isFund: row.isFund,
        sixMinorUnits: null,
        cldrDigits: cldrRecord.digits,
        cldrExplicit: cldr.has(row.code),
        status: "NOT_COMPARABLE",
        cashDigits: cldrRecord.cashDigits,
        cashRounding: cldrRecord.cashRounding,
      };
    }
    const sixDigits = Number(row.minor);
    return {
      code: row.code,
      numeric: row.numeric,
      isFund: row.isFund,
      sixMinorUnits: sixDigits,
      cldrDigits: cldrRecord.digits,
      cldrExplicit: cldr.has(row.code),
      status: sixDigits === cldrRecord.digits ? "MATCH" : "DISPUTED",
      cashDigits: cldrRecord.cashDigits,
      cashRounding: cldrRecord.cashRounding,
    };
  });

  const sixSourceBytes = sixBytes ?? Buffer.from(sixXml, "utf8");
  const cldrSourceBytes = cldrBytes ?? Buffer.from(cldrXml, "utf8");
  const count = (status) => entries.filter((entry) => entry.status === status).length;

  return {
    reportVersion: 1,
    generatedAt: null,
    six: {
      source: "SIX ISO 4217 List One",
      publicationDate: six.publicationDate,
      byteLength: sixSourceBytes.byteLength,
      sha256: createHash("sha256").update(sixSourceBytes).digest("hex"),
      rows: six.rows.length,
      codedRows: six.rows.filter((row) => row.code !== null).length,
      noCodeRows: six.rows.filter((row) => row.code === null).length,
      uniqueCodes: six.byCode.size,
    },
    cldr: {
      source: "Unicode CLDR supplementalData.xml currencyData/fractions",
      release: cldrRelease,
      byteLength: cldrSourceBytes.byteLength,
      sha256: createHash("sha256").update(cldrSourceBytes).digest("hex"),
      explicitFractionRecords: cldr.size - 1,
      defaultDigits: fallback.digits,
    },
    summary: {
      compared: count("MATCH") + count("DISPUTED"),
      matches: count("MATCH"),
      disputed: count("DISPUTED"),
      notComparable: count("NOT_COMPARABLE"),
    },
    entries,
    policy: "Comparison only. CLDR does not override SIX. DISPUTED and NOT_COMPARABLE entries must fail closed for future accounting-registry activation pending review. Cash fields are reported separately and never replace ordinary digits.",
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [sixPath, cldrPath, cldrRelease] = process.argv.slice(2);
  if (!sixPath || !cldrPath || !cldrRelease) {
    process.stderr.write(
      "Usage: bun scripts/compare-currency-precision.mjs <six-list-one.xml> <cldr-supplementalData.xml> <cldr-release-tag>\\n",
    );
    process.exitCode = 2;
  } else {
    const [sixBytes, cldrBytes] = await Promise.all([readFile(sixPath), readFile(cldrPath)]);
    const report = compareCurrencyPrecision({
      sixXml: sixBytes.toString("utf8"),
      cldrXml: cldrBytes.toString("utf8"),
      sixBytes,
      cldrBytes,
      cldrRelease,
    });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\\n`);
  }
}
