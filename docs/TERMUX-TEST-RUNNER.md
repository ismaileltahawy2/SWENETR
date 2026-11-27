# SWENETR Termux Test Runner (bootstrap)

This is an opt-in, pull-based test executor for the authorized repository owner. It does not open an inbound port, accept shell commands, push commits, modify branches, deploy, or access production databases.

## Supported protocol

Create a GitHub issue whose title starts with `[TERMUX-RUNNER]` and whose entire body is this JSON object:

```json
{
  "runner_job": "SWENETR_TERMUX_V1",
  "task": "check:ui",
  "ref": "fix/commission-reserve-terminal-states",
  "sha": "FULL_40_CHARACTER_COMMIT_SHA"
}
```

Only these task names are accepted: `check:ui`, `check:adapted`, `typecheck`, `test`, `lint`, `tahawy-focused`. The `tahawy-focused` task runs only `tests/commission-tahawy-order-snapshot.test.ts`, `tests/tahawy-order-payer-snapshot-migration.test.ts`, and `tests/commission-tahawy.test.ts` through the fixed command `bun test`; issue bodies cannot supply or alter command arguments.

Only these refs are accepted in this bootstrap: `fix/commission-reserve-terminal-states`, `ops/termux-test-runner-bootstrap-20261122`, and the isolated verification branch `fix/termux-verification-defects-20261122`. The runner fetches the named remote branch and requires its current commit to equal the requested SHA. It then creates a detached temporary Git worktree at that exact commit. It shares the already-installed root `node_modules` directory by symlink; it does not run install scripts or modify the lockfile.

The runner claims each issue with a comment, posts the command output and exit code, then closes the issue. A completed `SWENETR_TERMUX_RESULT:` is terminal and is never re-run. If a process stops after publishing that durable result but before closing the GitHub issue, the next poll detects the owner-authored result and closes the still-open issue without executing the task again. A claim without a result is not reclaimed automatically. If the Termux process was interrupted, the repository owner may post a new issue comment after the latest claim:

```text
SWENETR_TERMUX_RETRY: Termux process stopped before publishing a result
```

Only runner claim/result markers authored by the repository owner are trusted, and only a retry marker authored by the repository owner and newer than the latest claim permits one recovery attempt. Comments that merely imitate a marker from another account are ignored. The recovery attempt posts a new claim, which consumes the previous retry marker; another interruption requires another owner-authored retry marker. Exact branch/SHA validation still runs on every attempt, so a changed remote branch is rejected. Use one runner instance per repository; the marker is an explicit owner-controlled recovery, not an automatic heartbeat or multi-runner lease.

## Termux setup

Prerequisites: Git, GitHub CLI authenticated to `github.com` with repository access, Bun, and dependencies installed in the repository. On Android ARM64, Cloudflare's `workerd` runtime is not supported; this runner deliberately excludes Worker/D1 runtime checks and Cloudflare builds.

Start a single job scan:

```sh
node scripts/termux-test-runner.mjs --once
```

Poll continuously (keep Termux awake and connected):

```sh
node scripts/termux-test-runner.mjs --poll
```

Stop continuous polling with Ctrl-C. Android may suspend background processes; this is not a persistent service.

## Security boundaries

- No arbitrary command, script path, environment override, URL, or package installation is accepted from an issue.
- Target refs, SHA format, and task names are allowlisted and validated.
- Commands run in a detached temporary worktree, not the user's checked-out working tree.
- The runner only reads from the remote repository and posts issue comments/closes completed job issues. It never pushes code.
- Do not paste tokens into issues, comments, logs, or chat. The runner uses the existing `gh auth` session.
- Do not use this runner for production credentials, live customer data, deployments, migrations, or financial settlement operations.
