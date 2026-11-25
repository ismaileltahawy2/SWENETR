import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SOURCE_URL = "https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml";
const NON_TRANSACTION_CODES = new Set([
  "XAU", "XAG", "XPD", "XPT", // precious metals
  "XBA", "XBB", "XBC", "XBD", // bond-market units
  "XTS", // testing code
  "XXX", // no currency
  "XDR", // IMF special drawing right; not a national transaction currency
]);

function tag(block, name) {
  const match = block.match(new RegExp("<" + name + "(?:\\s+[^>]*)?>([^<]*)</" + name + ">"));
  return match?.[1]?.trim() ?? null;
}

export function normalizeSixListOne(xml) {
  if (typeof xml !== "string" || !xml.trim()) throw new TypeError("SIX XML must be non-empty text");
  const root = xml.match(/<ISO_4217\\s+Pblshd="(\\d{4}-\\d{2}-\\d{2})"[^>]*>/);
  if (!root || !/<CcyTbl>/.test(xml) || !/<\\/CcyTbl>/.test(xml)) {
    throw new Error("Source is not a SIX ISO 4217 List One XML document");
  }
  const blocks = [...xml.matchAll(/<CcyNtry>([\\s\\S]*?)<\\/CcyNtry>/g)].map((m) => m[1]);
  if (blocks.length < 100) throw new Error("List One is unexpectedly incomplete");
  const byCode = new Map();
  const excluded = { fund: 0, noMinorUnit: 0, nonTransactionCode: 0, noCode: 0 };
  for (const [index, block] of blocks.entries()) {
    const code = tag(block, "Ccy");
    const numeric = tag(block, "CcyNbr");
    const minor = tag(block, "CcyMnrUnts");
    const name = tag(block, "CcyNm");
    const country = tag(block, "CtryNm");
    if (!code && !numeric && !minor) { excluded.noCode += 1; continue; }
    if (!code || !/^[A-Z]{3}$/.test(code) || !numeric || !/^\\d{3}$/.test(numeric) || !name || !country) {
      throw new Error("Malformed SIX List One row " + (index + 1));
    }
    if (/<CcyNm\\s+IsFund="true"\\s*>/.test(block)) { excluded.fund += 1; continue; }
    if (NON_TRANSACTION_CODES.has(code)) { excluded.nonTransactionCode += 1; continue; }
    if (!minor || !/^[0-4]$/.test(minor)) { excluded.noMinorUnit += 1; continue; }
    const prior = byCode.get(code);
    const row = { code, numeric, minorUnitPrecision: Number(minor), currencyName: name, countries: [country] };
    if (prior) {
      if (prior.numeric !== numeric || prior.minorUnitPrecision !== Number(minor) || prior.currencyName !== name) {
        throw new Error("Conflicting SIX metadata for " + code);
      }
      if (!prior.countries.includes(country)) prior.countries.push(country);
    } else byCode.set(code, row);
  }
  if (byCode.size < 100) throw new Error("Too few eligible currency definitions; refusing partial import");
  return {
    source: "SIX ISO 4217 Maintenance Agency — List One",
    sourceUri: SOURCE_URL,
    publicationDate: root[1],
    sourceSha256: createHash("sha256").update(xml, "utf8").digest("hex"),
    importedAt: new Date().toISOString(),
    excluded,
    currencies: [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code)),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const output = resolve(process.argv[2] ?? "src/lib/commerce/data/iso4217-currency-definitions.json");
  const response = await fetch(SOURCE_URL, { headers: { accept: "application/xml,text/xml;q=0.9" } });
  if (!response.ok) throw new Error("SIX List One download failed with HTTP " + response.status);
  const xml = await response.text();
  const normalized = normalizeSixListOne(xml);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(normalized, null, 2) + "\\n", "utf8");
  process.stdout.write(JSON.stringify({
    output,
    publicationDate: normalized.publicationDate,
    currencies: normalized.currencies.length,
    excluded: normalized.excluded,
    sourceSha256: normalized.sourceSha256,
  }, null, 2) + "\\n");
}
