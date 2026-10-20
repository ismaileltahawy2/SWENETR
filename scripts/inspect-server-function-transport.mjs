import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const root = "dist/server";
const targetExports = ["loginAccount", "logoutAccount", "updateOrderStatus"];
const needles = [
  "/_serverFn",
  "x-tsr-serverFn",
  "serverFnId",
  "serverFnPayload",
  "handleServerAction",
  "getServerFnById",
  "content-type",
];
const files = [];
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path);
    else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) files.push(path);
  }
}
await walk(root);

function emitMatches(source, path, needle, cap, label) {
  let from = 0;
  let emitted = 0;
  while ((from = source.indexOf(needle, from)) !== -1 && emitted < cap) {
    const start = Math.max(0, from - 420);
    const end = Math.min(source.length, from + needle.length + 520);
    const snippet = source.slice(start, end).replace(/\s+/g, " ");
    console.log(`[server-transport-inspect] type=${label} file=${path} needle=${JSON.stringify(needle)} offset=${from} snippet=${snippet}`);
    emitted++;
    from += needle.length;
  }
  return emitted;
}

// Search known exported functions first so generic transport markers cannot
// consume the diagnostic output cap before their generated manifest context.
let targetMatches = 0;
for (const path of files) {
  const source = await readFile(path, "utf8");
  for (const target of targetExports) {
    targetMatches += emitMatches(source, path, target, 8, "target-export");
  }
}
if (!targetMatches) {
  console.log("[server-transport-inspect] No target export names found verbatim in generated server JS; names may be transformed or represented only by IDs.");
}

let matches = 0;
for (const path of files) {
  const source = await readFile(path, "utf8");
  for (const needle of needles) {
    matches += emitMatches(source, path, needle, 5, "transport");
    if (matches >= 60) {
      console.log("[server-transport-inspect] transport output capped at 60 matches");
      process.exit(0);
    }
  }
}
if (!matches) {
  console.log("[server-transport-inspect] No known transport markers found; inspect generated server entry manually.");
  // Diagnostic only: an unknown marker must not mask the existing verification results.
}
