import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const roots = { server: "dist/server", client: "dist/client" };
const forbiddenClientMarkers = [
  "ai_task_runs",
  "ai_task_state_events",
  "ai_task_results",
  "ai_human_approval_records",
  "ai_human_approval_consumptions",
  "ai_action_manifests",
  "ai_task_execution_plans",
  "recordTaskHumanApproval",
  "consumeTaskBoundHumanApproval",
  "persistAiActionManifest",
  "persistAiExecutionPlan",
  "persistAiTaskResult",
  "createAiTaskRun",
  "transitionAiTaskRun",
];

async function collectJavaScript(root) {
  const files = [];
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) files.push(path);
    }
  }
  await walk(root);
  return Promise.all(files.map(async (path) => ({ path, source: await readFile(path, "utf8") })));
}

function requireCondition(condition, message) {
  if (!condition) throw new Error("[ai-client-server-boundary] " + message);
}

const serverFiles = await collectJavaScript(roots.server);
const clientFiles = await collectJavaScript(roots.client);
requireCondition(serverFiles.length > 0, "no generated server JavaScript files were found");
requireCondition(clientFiles.length > 0, "no generated client JavaScript files were found");

const serverSource = serverFiles.map((file) => file.source).join("\n");
const clientSource = clientFiles.map((file) => file.source).join("\n");

for (const marker of forbiddenClientMarkers) {
  requireCondition(!clientSource.includes(marker), "server-only AI marker leaked into client bundle: " + marker);
}

for (const marker of ["ai_task_runs", "ai_human_approval_records", "ai_action_manifests", "ai_task_execution_plans"]) {
  requireCondition(serverSource.includes(marker), "expected AI persistence marker is absent from server bundle: " + marker);
}

console.log("[ai-client-server-boundary] passed: server-only AI persistence markers are present in server output and absent from client output.");
