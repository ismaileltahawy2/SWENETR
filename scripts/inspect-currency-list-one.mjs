import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CODE = /^[A-Z]{3}$/;
const NUMERIC = /^\d{3}$/;
const MINOR = /^(?:N\.A\.|[0-4])$/;

function readTag(block, tag) {
  const match = block.match(new RegExp("<" + tag + "(?:\\s+[^>]*)?>([^<]*)</" + tag + ">"));
  return match?.[1]?.trim() ?? null;
}

export function inspectCurrencyListOneXml(xml, bytes = Buffer.byteLength(xml, "utf8")) {
  if (typeof xml !== "string" || !xml.trim()) throw new TypeError("XML input must be non-empty text");
  const root = xml.match(/<ISO_4217\s+Pblshd="(\d{4}-\d{2}-\d{2})"[^>]*>/);
  if (!root || !/<CcyTbl>/.test(xml) || !/<\/CcyTbl>/.test(xml)) {
    throw new Error("Input is not a supported SIX ISO_4217 List One XML document");
  }

  const blocks = [...xml.matchAll(/<CcyNtry>([\s\S]*?)<\/CcyNtry>/g)].map((match) => match[1]);
  if (blocks.length === 0) throw new Error("List One contains no currency entries");

  const rows = blocks.map((block, index) => {
    const country = readTag(block, "CtryNm");
    const currencyName = readTag(block, "CcyNm");
    const code = readTag(block, "Ccy");
    const numeric = readTag(block, "CcyNbr");
    const minor = readTag(block, "CcyMnrUnts");
    const isFund = /<CcyNm\s+IsFund="true"\s*>/.test(block);

    if (!country || !currencyName) {
      throw new Error(`Missing country or currency name at row ${index + 1}`);
    }
    if (code === null && numeric === null && minor === null) {
      return { index, code: null, numeric: null, minor: null, isFund };
    }
    if (!code || !CODE.test(code) || !numeric || !NUMERIC.test(numeric) || !minor || !MINOR.test(minor)) {
      throw new Error(`Malformed coded List One entry at row ${index + 1}`);
    }
    return { index, code, numeric, minor, isFund };
  });

  const byCode = new Map();
  for (const row of rows) {
    if (!row.code) continue;
    const previous = byCode.get(row.code);
    if (previous && (
      previous.numeric !== row.numeric
      || previous.minor !== row.minor
      || previous.isFund !== row.isFund
    )) {
      throw new Error(`Conflicting duplicate currency code ${row.code}`);
    }
    if (!previous) byCode.set(row.code, row);
  }

  const precisionCounts = {};
  let naCodes = 0;
  for (const row of byCode.values()) {
    if (row.minor === "N.A.") naCodes += 1;
    else precisionCounts[row.minor] = (precisionCounts[row.minor] ?? 0) + 1;
  }

  let supported = null;
  if (typeof Intl.supportedValuesOf === "function") {
    try {
      supported = new Set(Intl.supportedValuesOf("currency"));
    } catch {
      supported = null;
    }
  }
  const runtimeMismatches = [];
  const runtimeUnsupported = [];
  for (const row of byCode.values()) {
    if (row.minor === "N.A.") continue;
    const supportedByRuntime = supported ? supported.has(row.code) : null;
    let runtimeDigits = null;
    try {
      runtimeDigits = new Intl.NumberFormat("en", {
        style: "currency",
        currency: row.code,
      }).resolvedOptions().maximumFractionDigits;
    } catch {
      // The runtime may not implement a source-listed code.
    }
    if (supportedByRuntime === false || runtimeDigits === null) {
      runtimeUnsupported.push(row.code);
    } else if (runtimeDigits !== Number(row.minor)) {
      runtimeMismatches.push({
        code: row.code,
        sourceMinorDigits: Number(row.minor),
        runtimeMinorDigits: runtimeDigits,
      });
    }
  }

  return {
    source: "SIX ISO 4217 List One",
    publicationDate: root[1],
    byteLength: bytes,
    sha256: createHash("sha256").update(xml, "utf8").digest("hex"),
    rows: rows.length,
    codedRows: rows.filter((row) => row.code !== null).length,
    noCodeRows: rows.filter((row) => row.code === null).length,
    uniqueCodes: byCode.size,
    duplicateCodeRows: rows.filter((row) => row.code !== null).length - byCode.size,
    fundRows: rows.filter((row) => row.isFund).length,
    uniqueCodesWithNaMinorUnit: naCodes,
    precisionCounts,
    runtime: {
      supportedValuesOfAvailable: supported !== null,
      supportedCurrencyCount: supported?.size ?? null,
      unsupportedCodes: runtimeUnsupported.sort(),
      mismatches: runtimeMismatches.sort((a, b) => a.code.localeCompare(b.code)),
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const path = process.argv[2];
  if (!path) {
    process.stderr.write("Usage: bun scripts/inspect-currency-list-one.mjs <path-to-list-one.xml>\n");
    process.exitCode = 2;
  } else {
    const bytes = await readFile(path);
    const report = inspectCurrencyListOneXml(bytes.toString("utf8"), bytes.byteLength);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  }
}
