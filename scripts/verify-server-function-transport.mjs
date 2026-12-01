import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const serverRoot = "dist/server";
const clientRoot = "dist/client";
const targetFunctions = ["loginAccount", "logoutAccount", "placeOrder", "registerAccount", "updateOrderStatus", "recordMyTahawyAggregationChoice", "readAiCommerceResource", "prepareAiSupplierWorkspace", "approveAiTask", "listMyAiTaskRuns", "listMyAiTaskStateEvents", "getMyAiTaskResult", "listPendingAiTaskApprovals", "getAiTaskAudit", "listRecentAiTasks"];

async function collectJavaScript(root) {
  const files = [];
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) files.push(path);
    }
  }
  await walk(root);
  return Promise.all(files.map(async (path) => ({ path, source: await readFile(path, "utf8") })));
}

function registeredFunctionId(source, functionName) {
  const marker = 'name: "' + functionName + '"';
  let cursor = 0;
  while ((cursor = source.indexOf(marker, cursor)) !== -1) {
    const registrationStart = source.lastIndexOf("createServerRpc(", cursor);
    const nextRegistrationStart = source.indexOf("createServerRpc(", cursor + marker.length);
    const registration = registrationStart >= 0
      ? source.slice(registrationStart, nextRegistrationStart >= 0 ? nextRegistrationStart : cursor + marker.length + 1800)
      : source.slice(Math.max(0, cursor - 1400), cursor + marker.length + 400);
    if (registration.includes(marker)) {
      const id = registration.match(/id: "([a-f0-9]{64})"/)?.[1];
      if (id) return id;
    }
    cursor += marker.length;
  }
  return null;
}

function requireCondition(condition, message) {
  if (!condition) throw new Error("[server-transport-contract] " + message);
}

const serverFiles = await collectJavaScript(serverRoot);
const clientFiles = await collectJavaScript(clientRoot);
requireCondition(serverFiles.length > 0, "no generated server JavaScript files were found");
requireCondition(clientFiles.length > 0, "no generated client JavaScript files were found");

const serverSource = serverFiles.map((file) => file.source).join("\n");
const clientSource = clientFiles.map((file) => file.source).join("\n");
requireCondition(serverSource.includes("/_serverFn/"), "generated server bundle does not expose the inspected /_serverFn/ transport prefix");
requireCondition(serverSource.includes("x-tsr-serverFn"), "generated server bundle does not expose the inspected x-tsr-serverFn request marker");

for (const functionName of targetFunctions) {
  let id = null;
  let serverFile = null;
  for (const file of serverFiles) {
    id = registeredFunctionId(file.source, functionName);
    if (id) {
      serverFile = file.path;
      break;
    }
  }
  requireCondition(id, "could not derive the built server-function ID for " + functionName + "; inspect this exact build before writing an HTTP test");
  requireCondition(clientSource.includes(id), "built client bundle does not reference the server ID for " + functionName + "; refusing to assume the transport mapping");
  console.log("[server-transport-contract] function=" + functionName + " id=" + id + " serverFile=" + serverFile + " clientReference=verified");
}

console.log("[server-transport-contract] passed: function IDs were derived from this build and matched to client references.");
