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
    // Match by the generated registration's name, then inspect the preceding
    // registration window. Bundlers may insert filename/metadata between fields.
    const nameMarker = 'name: "' + target + '"';
    let cursor = 0;
    let id = null;
    while ((cursor = source.indexOf(nameMarker, cursor)) !== -1) {
      const start = Math.max(0, cursor - 900);
      const registration = source.slice(start, cursor + nameMarker.length + 180);
      if (registration.includes("createServerRpc(")) {
        id = registration.match(/id: "([a-f0-9]{64})"/)?.[1] ?? null;
        if (id) break;
      }
      cursor += nameMarker.length;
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


// Inspect generated browser call sites as well: the HTTP request contract must
// be derived from the matching client bundle, not guessed from server internals.
const clientRoot = "dist/client";
const clientFiles = [];
try {
  await walkClient(clientRoot);
} catch (error) {
  console.log(`[server-transport-client] unable to scan client bundle: ${error instanceof Error ? error.message : String(error)}`);
}
async function walkClient(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walkClient(path);
    else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) clientFiles.push(path);
  }
}
const rpcIds = {
  loginAccount: "6230e0f03e2a4d6e2dd7e65595648e2cf664944ed17a92ba153a30074e130348",
  logoutAccount: "28acfbaea77e69acb969f4dbaf3ede212c9b84a84b4dc7a518211401f7d4b1d4",
  updateOrderStatus: "59c1ec2dc44bc1ee6575011430670d766b2fa952a398b020d5a0bdc2e3036819",
};
for (const path of clientFiles) {
  const source = await readFile(path, "utf8");
  for (const [name, id] of Object.entries(rpcIds)) {
    let cursor = 0;
    let found = 0;
    while ((cursor = source.indexOf(id, cursor)) !== -1 && found < 3) {
      const start = Math.max(0, cursor - 700);
      const end = Math.min(source.length, cursor + id.length + 1100);
      console.log(`[server-transport-client] function=${name} file=${path} snippet=${source.slice(start, end).replace(/\s+/g, " ")}`);
      found++;
      cursor += id.length;
    }
  }
}
if (!clientFiles.length) {
  console.log("[server-transport-client] no generated client JS files found");
}


// Capture client-side transport implementation around the actual request markers.
for (const path of clientFiles) {
  const source = await readFile(path, "utf8");
  for (const needle of ["x-tsr-serverFn", "application/json", "/_serverFn/", "function go", "function Pu", "function Zo", "function Qo", "JSON.stringify(await", "go=", "go ="]) {
    const count = emitMatches(source, path, needle, 2, "client-request-contract");
    if (count) console.log(`[server-transport-client-contract] marker=${needle} matches=${count}`);
  }
}
