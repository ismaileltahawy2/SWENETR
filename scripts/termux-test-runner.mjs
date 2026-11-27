#!/usr/bin/env node
/**
 * SWENETR Termux pull-based test runner.
 * Executes only named, locally allowlisted checks against an exact remote commit.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, existsSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { assertExactTermuxTargetSha, hasOwnerTermuxRunnerResult, shouldProcessTermuxRunnerIssue } from "./termux-runner-claim.mjs";

const REPO = "ismaileltahawy2/SWENETR";
const ORIGIN = "origin";
const ALLOWED_REFS = new Set([
  "fix/commission-reserve-terminal-states",
  "ops/termux-test-runner-bootstrap-20261122",
  "fix/termux-verification-defects-20261122",
  "fix/shared-commission-payer-split-20261124",
  "fix/termux-issue-200-full-suite-20261127",
]);
const TASKS = Object.freeze({
  "check:ui": { command: "bun", args: ["run", "check:ui"], timeout: 5 * 60_000 },
  "check:adapted": { command: "bun", args: ["run", "check:adapted"], timeout: 5 * 60_000 },
  "typecheck": { command: "bun", args: ["run", "typecheck"], timeout: 15 * 60_000 },
  "test": { command: "bun", args: ["run", "test", "--timeout", "30000"], timeout: 60 * 60_000 },
  "tahawy-focused": {
    command: "bun",
    args: ["test", "tests/commission-tahawy-order-snapshot.test.ts", "tests/tahawy-order-payer-snapshot-migration.test.ts", "tests/commission-tahawy.test.ts"],
    timeout: 10 * 60_000,
  },
  "payer-tahawy-focused": {
    command: "bun",
    args: [
      "test",
      "tests/commission-payer-tahawy.test.ts",
      "tests/commission-payer-tahawy-integration.test.ts",
      "tests/commission-payer-tahawy-sqlite.test.ts",
      "tests/format-merchant-listed-price.test.ts",
      "tests/customer-order-history-boundary.test.ts",
      "tests/merchant-dashboard-attribution.test.ts",
      "tests/tahawy-aggregation-book.test.ts",
    ],
    timeout: 20 * 60_000,
  },
  "lint": { command: "bun", args: ["run", "lint"], timeout: 20 * 60_000 },
});
const RUNNER_ID = randomUUID();
const ROOT = resolve(new URL("..", import.meta.url).pathname);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? ROOT,
    encoding: "utf8",
    timeout: options.timeout ?? 60_000,
    maxBuffer: 12 * 1024 * 1024,
    env: { ...process.env, CI: "1", NO_COLOR: "1" },
  });
  if (result.error) throw result.error;
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    signal: result.signal ?? null,
  };
}

function gh(args, options = {}) {
  return run("gh", args, options);
}

function git(args, options = {}) {
  return run("git", args, options);
}

function assertOk(result, label) {
  if (result.status !== 0) {
    throw new Error(`${label} failed (exit ${result.status}): ${(result.stderr || result.stdout).slice(-4000)}`);
  }
}

function parseJob(body) {
  let job;
  try { job = JSON.parse(body.trim()); } catch {
    throw new Error("Issue body must contain only the documented JSON job object.");
  }
  const allowedKeys = ["runner_job", "task", "ref", "sha"];
  if (!job || typeof job !== "object" || Array.isArray(job) ||
      Object.keys(job).some((key) => !allowedKeys.includes(key)) ||
      allowedKeys.some((key) => typeof job[key] !== "string")) {
    throw new Error("Malformed job: expected exactly runner_job, task, ref, and sha string fields.");
  }
  if (job.runner_job !== "SWENETR_TERMUX_V1") throw new Error("Unsupported runner_job protocol.");
  if (!Object.hasOwn(TASKS, job.task)) throw new Error(`Task is not allowlisted: ${job.task}`);
  if (!ALLOWED_REFS.has(job.ref) || job.ref.includes("..")) throw new Error("Target ref is not allowlisted.");
  if (!/^[a-f0-9]{40}$/.test(job.sha)) throw new Error("Target SHA must be a full 40-character lowercase commit SHA.");
  return job;
}

function issueComments(number) {
  const result = gh(["api", "--method", "GET", `repos/${REPO}/issues/${number}/comments`, "-f", "per_page=100"]);
  assertOk(result, "Reading issue comments");
  return JSON.parse(result.stdout || "[]");
}

function postComment(number, body) {
  const result = gh(["api", "--method", "POST", `repos/${REPO}/issues/${number}/comments`, "-f", `body=${body}`]);
  assertOk(result, "Posting job result");
}

function closeIssue(number) {
  const result = gh(["issue", "close", String(number), "--repo", REPO]);
  assertOk(result, "Closing completed job issue");
}

function runTask(job) {
  const tempRoot = mkdtempSync(join(tmpdir(), "swenetr-termux-"));
  const worktree = join(tempRoot, "checkout");
  let output = "";
  let exitCode = 1;
  try {
    const fetch = git(["fetch", "--no-tags", ORIGIN, `refs/heads/${job.ref}`]);
    assertOk(fetch, "Fetching target branch");
    const fetchedSha = git(["rev-parse", "FETCH_HEAD"]);
    assertOk(fetchedSha, "Resolving fetched target");
    assertExactTermuxTargetSha(job.sha, fetchedSha.stdout.trim());
    const add = git(["worktree", "add", "--detach", worktree, job.sha]);
    assertOk(add, "Creating isolated worktree");

    const sharedModules = join(ROOT, "node_modules");
    if (!existsSync(sharedModules)) throw new Error("Root node_modules is missing; install dependencies in Termux first.");
    symlinkSync(sharedModules, join(worktree, "node_modules"), "dir");

    const spec = TASKS[job.task];
    const result = run(spec.command, spec.args, { cwd: worktree, timeout: spec.timeout });
    output = [result.stdout, result.stderr].filter(Boolean).join("\n");
    exitCode = result.status;
    if (result.signal) output += `\nTerminated by signal: ${result.signal}`;
  } catch (error) {
    output += `\nRUNNER ERROR: ${error.message}`;
    exitCode = 2;
  } finally {
    if (existsSync(worktree)) {
      const remove = git(["worktree", "remove", "--force", worktree]);
      if (remove.status !== 0) output += `\nCleanup warning: ${remove.stderr.slice(-1000)}`;
    }
    rmSync(tempRoot, { recursive: true, force: true });
  }
  return { exitCode, output };
}

async function processIssue(issue) {
  const number = issue.number;
  const comments = issueComments(number);
  const ownerLogin = REPO.split("/")[0];
  if (hasOwnerTermuxRunnerResult(comments, ownerLogin)) {
    // The result comment is the durable completion record. If the prior
    // process stopped before closing the issue, finish that idempotent step.
    closeIssue(number);
    return false;
  }
  if (!shouldProcessTermuxRunnerIssue(comments, ownerLogin)) return false;

  const claim = `SWENETR_TERMUX_CLAIM: ${RUNNER_ID}\nClaimed by the authorized Termux runner. A task is now in progress.`;
  postComment(number, claim);

  let job;
  let result;
  try {
    job = parseJob(issue.body ?? "");
    result = runTask(job);
  } catch (error) {
    result = { exitCode: 2, output: `RUNNER REJECTED JOB: ${error.message}` };
  }

  const output = result.output.replace(/```/g, "` ` `");
  const chunkSize = 42_000;
  const chunks = [];
  for (let offset = 0; offset < output.length; offset += chunkSize) {
    chunks.push(output.slice(offset, offset + chunkSize));
  }
  const summary = [
    `SWENETR_TERMUX_RESULT: ${RUNNER_ID}`,
    `Task: ${job?.task ?? "unvalidated"}`,
    `Target: ${job?.ref ?? "unvalidated"} @ ${job?.sha ?? "unvalidated"}`,
    `Exit code: ${result.exitCode}`,
    `Diagnostic output chunks: ${chunks.length}`,
    "Full output follows in consecutively numbered comments; no tail truncation.",
  ].join("\n");
  postComment(number, summary);
  for (let index = 0; index < chunks.length; index += 1) {
    postComment(number, [
      `SWENETR_TERMUX_OUTPUT: ${RUNNER_ID} part ${index + 1}/${chunks.length}`,
      "```text",
      chunks[index],
      "```",
    ].join("\n"));
  }
  closeIssue(number);
  process.stdout.write(`Job #${number} completed with exit code ${result.exitCode}.\n`);
  return true;
}

function listJobs() {
  const result = gh([
    "issue", "list", "--repo", REPO, "--state", "open",
    "--search", "is:issue in:title TERMUX-RUNNER",
    "--json", "number,title,body", "--limit", "30",
  ]);
  assertOk(result, "Listing runner jobs");
  return JSON.parse(result.stdout || "[]").filter((issue) =>
    issue.title?.startsWith("[TERMUX-RUNNER]"),
  );
}

async function main() {
  const once = process.argv.includes("--once");
  const poll = process.argv.includes("--poll");
  if (!once && !poll) {
    process.stderr.write("Usage: node scripts/termux-test-runner.mjs --once | --poll\n");
    process.exitCode = 2;
    return;
  }
  assertOk(gh(["auth", "status"]), "GitHub CLI authentication");
  assertOk(git(["rev-parse", "--show-toplevel"]), "Checking repository");
  process.stdout.write(`SWENETR Termux runner ready. Runner ID: ${RUNNER_ID}\n`);
  do {
    const jobs = listJobs();
    let processed = false;
    for (const issue of jobs) {
      if (await processIssue(issue)) { processed = true; break; }
    }
    if (once) {
      if (!processed) process.stdout.write("No pending runner jobs.\n");
      return;
    }
    if (!processed) await new Promise((resolvePromise) => setTimeout(resolvePromise, 30_000));
  } while (poll);
}

main().catch((error) => {
  process.stderr.write(`Runner fatal error: ${error.message}\n`);
  process.exitCode = 1;
});
