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
  }
}
if (!matches) {
  console.log("[server-transport-inspect] No known transport markers found; inspect generated server entry manually.");
}

const builtEntry = files.find((path) => path.endsWith("/index.js"));
if (builtEntry) {
  const source = await readFile(builtEntry, "utf8");
  for (const target of targetExports) {
    const marker = 'createServerRpc({ id: "';
    let cursor = 0;
    let id = null;
    while ((cursor = source.indexOf(marker, cursor)) !== -1) {
      const end = Math.min(source.length, cursor + 260);
      const registration = source.slice(cursor, end);
      if (registration.includes('name: "' + target + '"')) {
        id = registration.match(/id: "([a-f0-9]{64})"/)?.[1] ?? null;
        break;
      }
      cursor += marker.length;
    }
    console.log(`[server-transport-contract] function=${target} id=${id ?? "NOT_FOUND"}`);
  }
  const start = source.indexOf('const contentType = request.headers.get("Content-Type")');
  if (start >= 0) {
    const end = Math.min(source.length, start + 3200);
    const contract = source.slice(start, end);
    for (let offset = 0; offset < contract.length; offset += 700) {
      console.log(`[server-transport-contract] payload-code-part=${Math.floor(offset / 700) + 1} ${contract.slice(offset, offset + 700).replace(/\s+/g, " ")}`);
    }
  } else {
    console.log("[server-transport-contract] Content-Type parser block NOT_FOUND");
  }
}
