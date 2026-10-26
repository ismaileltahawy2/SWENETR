# HTTP server-function harness investigation

**Checkpoint:** 2026-10-20 18:44 UTC  
**Branch:** `fix/fulfillment-allocation-atomicity`  
**PR:** [#15](https://github.com/ismaileltahawy2/SWENETR/pull/15) — draft, unmerged  
**Disposition:** Investigation only; HTTP/session release gate remains OPEN.

## Confirmed from the repository

- `src/server.ts` delegates requests to TanStack Start's generated `@tanstack/react-start/server-entry`; this is the production request entry to exercise.
- `vite.config.ts` configures the Cloudflare build with `SWENETR_CLOUDFLARE=1`, the Cloudflare Vite plugin, and the `wrangler.cloudflare.jsonc` config. The SSR bundle is intended to run as a Worker and leaves `cloudflare:workers` as a runtime-provided module.
- `src/lib/bindings.server.ts` reads the runtime `env` from `cloudflare:workers`; server functions need a correctly bound Worker runtime for D1 access.
- The current local D1 test Worker uses the test-only Wrangler config and directly exercises commerce services/database invariants. It does not mount the generated TanStack Start request entry or invoke the generated server-function transport.
- The project uses TanStack Start `@tanstack/react-start` and Vite 8; the package scripts currently include build, typecheck, and Bun tests, but no browser automation dependency or dedicated server-function HTTP integration script.
- The latest PR head is `8db2dd50ece611f3a1999c1bccc0a97f187c88b7`. The workflow-run lookup and combined commit status returned no runs/checks for this exact head. This is **not evidence of a pass or failure**; verification is missing.

## Why no guessed endpoint was added

A test that guesses TanStack Start's generated server-function URL or payload format could pass while never reaching the intended handler. Likewise, calling exported service helpers would bypass request parsing, session-cookie handling, and authorization transport. The harness must derive its request protocol from the installed TanStack Start version/build output and prove that a real request reaches a known server function.

## Safe implementation plan

1. Build the Worker bundle using the existing Cloudflare Vite configuration in CI/local disposable environment.
2. Inspect the generated server entry and generated server-function manifest/transport from that exact build to identify the supported request shape; do not hardcode a guessed endpoint.
3. Mount that built entry in a test-only Wrangler Worker with only the dummy local D1 binding from `wrangler.test.jsonc`. Add a fail-closed guard to reject remote execution and production config.
4. Seed disposable merchant/customer/session/order fixtures and issue HTTP requests through the discovered real transport. Assert response plus persisted D1 state for missing/expired session, customer role, cross-merchant order, own order, logout/replay, checkout stock race, and cancellation/fulfillment race.
5. Run full CI on the exact code commit and record the run URL/SHA. If the generated transport cannot be safely invoked by the current harness, report that blocker rather than substituting direct service tests.

## Release boundaries

- Keep PR #15 draft and unmerged until the HTTP/session gate and remaining commerce acceptance checks pass.
- Do not use `wrangler.cloudflare.jsonc` or any preview/production binding for tests; use only the test config and explicit local execution.
- No production migration, deployment, payout, reserve release, secrets/DNS changes, or `main` changes are authorized by this investigation.


## Generated transport inspection checkpoint — 2026-10-20 19:04 UTC

- Added `scripts/inspect-server-function-transport.mjs` to inspect the actual Cloudflare build output under `dist/server`. The first draft had over-escaped regular expressions; corrected them in commit `2a68bb66206ed475eea1ade6bdfed9a8ad3c5b57`.
- CI run [39480155654](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39480155654) passed on that commit. Its logs confirm the built server entry is `dist/server/index.js`, the server-function route prefix is `/_serverFn/`, and the generated handler reads the `x-tsr-serverFn` header. The same run passed local D1 rollback/concurrency checks, the Worker HTTP-entry smoke test, and the production bundle build.
- This is discovery evidence, **not yet a complete request contract**: the inspector has not extracted the per-function IDs and payload serialization shape needed to safely invoke `loginAccount` or `updateOrderStatus`. Do not treat transport inspection as HTTP/session authorization coverage.
- Next step: extend the diagnostic to extract the generated manifest entries for the known exports (`loginAccount`, `logoutAccount`, `updateOrderStatus`) and their function IDs, then build the isolated HTTP test harness only from the verified manifest and serialization code. Keep the test bound to local disposable D1 and fail closed if it detects remote configuration.
- Release gate remains **OPEN**; PR #15 remains draft/unmerged. No production data, migration, deployment, payout, or reserve release was touched.

## Server-function ID extraction checkpoint — 2026-10-20 19:10 UTC

The generated Cloudflare bundle from the successful transport-inspection run exposed the registered handler IDs below. These are build-derived values, not guessed endpoint identifiers:

- `loginAccount`: `6230e0f03e2a4d6e2dd7e65595648e2cf664944ed17a92ba153a30074e130348`
- `logoutAccount`: `28acfbaea77e69acb969f4dbaf3ede212c9b84a84b4dc7a518211401f7d4b1d4`
- `updateOrderStatus`: `59c1ec2dc44bc1ee6575011430670d766b2fa952a398b020d5a0bdc2e3036819`

The generated resolver maps these IDs to the corresponding `*_createServerFn_handler` exports, and the handler path parses a request body through TanStack's Seroval payload parser. The exact accepted content-type branches and serialized payload framing still need to be captured cleanly from the generated handler before issuing test mutations. IDs must be re-derived from each built bundle rather than assumed stable across source changes.

The inspector now emits concise function-ID lines and segmented payload-parser excerpts after the generic marker scan. Latest code head at this checkpoint: `38833c7b24e76d4c71a52924f853a3c4d56d546e`; CI is still running, so this diagnostic revision is not yet marked verified. The HTTP/session release gate remains **OPEN**.



## Concurrent terminal HTTP request failure checkpoint — 2026-10-20 21:15 UTC

- Test harness now waits for both terminal requests to settle with `Promise.allSettled` before teardown, preserving the strict invariant assertions and preventing the first rejection from immediately triggering cleanup while the other request remains in flight.
- Two runs on head `7945e98b72109a8d2bbf27b593a272d57e0becc4` both failed at `HTTP-RACE-09`: [39498574336](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39498574336), [39498580036](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39498580036).
- Detailed logs from run 39498580036 show **both** concurrent terminal requests failing at the HTTP transport with `SocketError: other side closed` / `UND_ERR_SOCKET`. The Wrangler process still reported `exitCode=null` and `signalCode=null`; its info log showed the worker ready and all preceding requests (including checkout) returning HTTP 200, but no terminal-race request completion lines.
- This narrows the symptom to a concurrent-request transport/handler path, but does **not** identify a proven root cause. Do not infer that cancellation or fulfillment service logic itself is the cause. Next diagnostic should run each terminal action independently against freshly seeded state through the same HTTP harness, capture status/body and persisted state, then compare with concurrent requests. Preserve strict race invariants; do not add retries or weaken assertions.
- Release gate remains **OPEN**. PR #15 remains draft/unmerged; no production deployment, migration, payout, or reserve release.


## Isolated terminal control result — 2026-10-20 21:23 UTC

- CI run [39499741186](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39499741186) failed in `HTTP-TERMINAL-CONTROL` before the cancellation control or concurrent race ran.
- The new independent fulfillment request failed at the real HTTP transport with `SocketError: other side closed` / `UND_ERR_SOCKET`. Wrangler's Worker process remained alive; its log had no completion entry for the failing terminal request.
- The post-failure local D1 query reported `4|accepted|0|0`: the isolated order stayed accepted, its product stock remained 4, no order event was added, and no commission allocation was persisted. Thus this run does **not** show a committed partial fulfillment.
- Earlier authentication, session/logout, checkout concurrency, local migrations, typecheck, automated tests, Worker bundle build, generated transport inspection, and HTTP-entry smoke checks all passed in this run. The production bundle step was skipped because the HTTP test failed.
- Current diagnostic narrows the next investigation to the real server-function request/handler path triggered by `fulfilled`, before any persisted fulfillment writes. It does not prove whether the defect is in TanStack/Worker transport, runtime exception handling, or service invocation. Next step: instrument the handler/service boundary in a test-safe way to capture the thrown exception and verify the generated server-function request, then rerun isolated fulfillment and cancellation before the race test.
- Release gate remains **OPEN**. PR #15 remains draft/unmerged; no production binding, migration, deployment, payout, or reserve release was used.

## Independent cancellation transport failure checkpoint — 2026-10-20 21:27 UTC

- The isolated-control order was changed to exercise cancellation before fulfillment, so one action's failure cannot hide the other action's result.
- CI run [39500268842](https://github.com/ismaileltahawy2/SWENETR/actions/runs/39500268842) failed at the independent **cancelled** request, before fulfillment or the terminal race ran. The request failed with `SocketError: other side closed` / `UND_ERR_SOCKET`; Wrangler remained alive.
- The post-failure local D1 state remained `4|accepted|0|0`: no cancellation, stock restoration, event, or allocation was committed. Earlier auth/session/logout and concurrent checkout checks passed in this run.
- This result broadens the failure beyond fulfillment-specific accounting: both terminal statuses can fail before a logged HTTP completion. It still does not prove the root cause, and the available worker log tail contains no completion line for the failed request.
- Added test-only exception logging at the fulfillment and cancellation service boundaries, rethrowing original errors unchanged. The next CI run should determine whether either service is entered and throws; do not suppress exceptions, retry mutations, or weaken invariants.
- Release gate remains **OPEN**; PR #15 remains draft/unmerged. All tests use disposable local D1; no production resources were touched.
