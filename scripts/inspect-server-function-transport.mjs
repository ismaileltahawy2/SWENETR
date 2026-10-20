import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const root = "dist/server";
const needles = [
  "/_serverFn",
  "_serverFn",
  "x-tsr",
  "serverFnId",
  "serverFnPayload",
  "serverFn",
  "content-type",
];
const files = [];
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path);
    else if (/\\.(?:js|mjs|cjs)$/.test(entry.name)) files.push(path);
  }
}
await walk(root);
let matches = 0;
for (const path of files) {
  const source = await readFile(path, "utf8");
  for (const needle of needles) {
    let from = 0;
    while ((from = source.indexOf(needle, from)) !== -1) {
      const start = Math.max(0, from - 180);
      const end = Math.min(source.length, from + needle.length + 260);
      const snippet = source.slice(start, end).replace(/\\s+/g, " ");
      console.log(`[server-transport-inspect] file=${path} needle=${JSON.stringify(needle)} offset=${from} snippet=${snippet}`);
      matches++;
      from += needle.length;
      if (matches >= 100) {
        console.log("[server-transport-inspect] output capped at 100 matches");
        process.exit(0);
      }
    }
  }
}
if (!matches) {
  console.log("[server-transport-inspect] No known transport markers found; inspect generated server entry manually.");
  // Diagnostic only: an unknown marker must not mask the existing verification results.
}
