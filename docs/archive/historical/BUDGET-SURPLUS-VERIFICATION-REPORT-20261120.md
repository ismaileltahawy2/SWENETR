> **ARCHIVED — 2026-12-07.** Historical Budget Surplus verification snapshot; not current runtime acceptance.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

# Budget Surplus Correction — Verification Report

Date: 2026-11-20  
Branch: `fix/commission-reserve-terminal-states`  
Scope: correction workflow, net-pool conservation, TAHAWY exact arithmetic, and isolated Worker/D1 verification.

## Executive result

**NOT COMPLETE — runtime verification is blocked.** Direct source review now covers all six migrations (0256–0261) and the complete correction regression fixture. The migration fixture contains 17 authored cases, not 13 as previously recorded; two additional terminal-actor attribution regressions were added in this pass. Source review also found and fixed one deterministic correctness issue in TAHAWY net aggregation. Authenticated Worker/RPC regression coverage has been added to the isolated test harness. The relevant CircleCI check for the RPC test commit was observed as `pending`; no CI pass is claimed.

No production D1 database was accessed or changed. No production correction, payout, transfer, reserve release, merge, or deployment occurred.

## Six verification gates

| # | Gate | Result | Evidence / remaining work |
|---|---|---|---|
| 1 | Inspect migrations 0256–0261 and trigger lineage | **SOURCE REVIEW COMPLETE** | Directly inspected all six SQL bodies and the final trigger/view replacement sequence. Runtime application and post-migration D1 assertions remain pending. |
| 2 | Inspect the migration regressions and 5 TAHAWY net cases | **SOURCE REVIEW COMPLETE** | Directly inspected all 17 authored migration-fixture cases and all five TAHAWY net cases. Added two more cases for cash and TAHAWY terminal events attributed to a non-approver. None has been run with Bun. |
| 3 | Run focused Bun tests and full Bun suite | **BLOCKED** | This execution environment has Node.js 22 but no Bun binary and no checked-out repository. Neither `bun test` nor `bun run test` was executed. |
| 4 | Run the complete ordered local D1 migration chain | **BLOCKED** | The checked-in harness is pinned to `wrangler.d1-test.jsonc`, the `swenetr-d1-test-only` database, a zero placeholder database ID, and `--local` only. Wrangler is unavailable here; the chain was not run. |
| 5 | Add and execute authenticated Worker/RPC tests | **AUTHORED / NOT EXECUTED** | `scripts/test-http-rpc-security.mjs` now covers correction request intake, configured-owner request denial, non-owner approval denial, request replay/conflict, requester-scoped status, source-row preservation, concurrent approvals, and forced batch rollback/retry. |
| 6 | Test true D1 concurrent approval and rollback | **AUTHORED / NOT EXECUTED** | The Worker harness sends concurrent owner approvals and asserts exactly one winner; a test-only trigger forces reversal insertion failure and verifies approval/reversal/terminal-event rollback before retry. Real D1 execution remains pending. |

## Source findings and changes

### TAHAWY net calculation

File: `src/lib/commerce/budget-surplus-net.ts`

The previous implementation checked for a negative running total after each row. A valid ledger could therefore be rejected when a reversal row appeared before its corresponding credit row, even if the final net was positive. SQL row order is not guaranteed without an explicit `ORDER BY`.

The helper now:
- validates every amount as canonical positive decimal text;
- aggregates credits and reversals with `BigInt`;
- checks for a negative result only after aggregation;
- preserves allocation/component/currency isolation and deterministic output sorting.

File: `tests/budget-surplus-net.test.ts`

Added a fifth case proving reversal-before-credit ordering produces the same correct final net.

A local Node.js 22 check executed four isolated assertions against a copy of the updated helper logic: 39-digit precision, reversed row ordering, rejection of noncanonical text, and rejection of a negative final net. All four passed. This is not a Bun run and does not validate the repository test harness.

### Migration source review

- 0256: immutable source snapshot, canonical positive decimal text, independent approval, lifecycle actor checks, exact cumulative reversal cap, and append-only guards.
- 0257: cash net view and cash allocation-pool cap wiring; TAHAWY Association pool conservation uses recursive digit-by-digit arithmetic rather than SQLite numeric casts. Its initial reversal netting is intentionally superseded by the later terminal-event gate.
- 0258: explicit `BEFORE INSERT` no-replace guards for correction cases, approvals, reversal entries and lifecycle events.
- 0260: explicit no-replace guards for original cash and TAHAWY source rows.
- 0259 and 0261: D1 harness source assertions require terminal `reversed` event attribution in netting and canonical TAHAWY amount guards, but the migration files themselves remain to be directly inspected.

### Worker/RPC test coverage added

File: `scripts/test-http-rpc-security.mjs`

The new isolated Worker tests use the test owner binding and seeded merchant sessions. They assert:
- configured owner cannot submit a correction request;
- authenticated non-owner can submit and replay the same request;
- changed request payload cannot reuse an idempotency key;
- non-owner cannot approve;
- concurrent owner approvals converge to one persisted approval/reversal/terminal event;
- original cash source amount remains unchanged;
- forced reversal insert failure leaves no partial approval, reversal or terminal event;
- after removing the test-only failure trigger, the same approval key can be retried;
- request status is visible only to the authenticated requester.

These are authored tests, not observed runtime results.

## CI and execution environment

- CircleCI `ci/circleci: verify` for RPC test commit `a09b8eb1ea679257e526318994d2786d0849a167`: **pending** at last inspection.
- The subsequent documentation commit did not expose a status check in the GitHub status response.
- Available local binaries: Node.js 22.16.0. Bun, Wrangler and SQLite CLI are absent.
- No repository checkout is available in the execution container, so the repository's Bun scripts cannot be invoked from this session.

## Required closeout sequence

1. Run the 17-case correction migration fixture and five TAHAWY net tests with Bun.
2. Run the full `bun run test` suite.
3. Run `bun run test:d1:local` against the test-only local D1 configuration; require exact migration-ledger parity, all six correction migrations applied in order, the expected final trigger/view bodies, and a clean foreign-key check.
4. Run `bun run build:cloudflare` and `bun run test:http-rpc-security`; inspect the exact-head CI job and logs.
5. Confirm concurrent approval single-winner behavior, atomic rollback, idempotent retry, and wrong-terminal-actor non-release in the disposable D1 database.
6. Only close the verification gate after all runtime outputs are captured and reviewed.

**Release boundary:** keep correction execution and all financial release paths fail-closed until all six gates have actual runtime evidence.


## 2026-11-20 — Full correction migration and regression fixture source audit

- Retrieved and directly inspected all six migration SQL files, 0256 through 0261, and the actual fixture `tests/budget-surplus-linked-corrections.test.ts`.
- Corrected a stale inventory count: the fixture contained 15 cases before this pass, not 13. Added two more regression cases, bringing it to 17: a wrong-actor terminal `reversed` event must not reduce the cash net view or release TAHAWY Association pool capacity.
- Confirmed 0259 replaces the cash net view and both TAHAWY pool-cap triggers so only a terminal event whose actor matches the independent approver counts as a completed reversal. Confirmed 0261 rejects non-canonical TAHAWY source/reward text and fails closed if malformed legacy rows already exist in the affected pool.
- Confirmed the 0256 source snapshot and exact cumulative reversal guards, 0257 initial pool-conservation wiring, 0258 append-only correction evidence no-replace guards, and 0260 original-source no-replace guards. The 0259 replacement is necessary because 0257 initially nets reversal rows before terminal completion.
- Static source audit is complete for this six-migration chain and its focused fixture. Runtime Bun/D1 execution remains blocked in this environment; no test pass is claimed.


## Worker/RPC harness refinement — 2026-11-20

- Changed the isolated correction API harness to select two distinct positive cash Budget Surplus source rows. The concurrent approval scenario uses the first source; the forced rollback/retry scenario uses the second. This avoids assuming one source has at least two minor units and prevents the first completed correction from consuming capacity needed by the rollback test.
- Verified the two-row SQLite `group_concat` selection query with a local SQLite in-memory check and verified the corresponding Node 22 output matcher against a representative uppercase-hex result. This validates only the selector/matcher logic, not the Worker or D1 integration harness.
- Latest correction-fixture test commit: `69a5b356e471444c8e4fba0e0203a2f0fb51e5b2`; latest Worker/RPC harness refinement commit: `761a8776b8c7e63575d61fd2016eb8a3c45b9a93`. CircleCI `ci/circleci: verify` remained `pending` on both inspected code commits, including the latest harness commit `761a8776b8c7e63575d61fd2016eb8a3c45b9a93`.
- The local execution container has Node.js 22.16.0 but no Bun or Wrangler, and DNS resolution for `bun.com` is unavailable. Repository tests, migrations, Worker build, and authenticated RPC harness therefore remain unexecuted here.


## Requester-facing status consistency fix — 2026-11-20

- Found three requester/idempotency status queries that classified a case as `reversed` when any terminal event existed, without matching its actor to the independent approver. This was inconsistent with migration 0259 and with the requester status endpoint.
- Updated all three status expressions to require a join between the terminal event and the approval record with `event.actor_user_id = approval.approver_user_id`. Also constrained the post-batch persisted-state verification query to the same actor match.
- Extended the isolated Worker/RPC harness to corrupt the terminal actor in the disposable D1 fixture after a successful approval, then verify that idempotent request replay and requester status report `approved`, not `reversed`, and expose no reversal ID. This is authored regression coverage only; the harness has not run.
- Code commits: API status fix `8fbe24c15e79aa3d223ec047528b215e0f52c77c`; Worker/RPC regression `df5a30e98cd2bc867205f5909af84844f4420e99`. Runtime Bun/Wrangler and D1 execution remains pending.

- Latest inspected API commit: `8fbe24c15e79aa3d223ec047528b215e0f52c77c`; latest Worker/RPC regression commit: `df5a30e98cd2bc867205f5909af84844f4420e99`. CircleCI `ci/circleci: verify` remained `pending` on both at the latest status check. The correction status fix is source-reviewed but not runtime-verified.


## Cash source no-replace key alignment — 2026-11-20

- Cross-checked migration 0260 against the original cash Budget Surplus table rebuild in migration 0121. The canonical cash uniqueness key is `(allocation_id, bucket_key, reason)`, not merely `(allocation_id, bucket_key)`.
- Found that the cash no-replace trigger was broader than the actual unique key and could reject a legitimate second surplus entry for the same allocation/bucket when its reason differed.
- Narrowed the trigger collision predicate to include `reason=NEW.reason`, preserving protection against replacement of an existing logical source row while allowing distinct documented reasons.
- Updated the linked-corrections fixture to model the real cash unique constraint and added a regression that inserts a distinct reason into the same allocation/bucket. Existing same-reason collision assertions remain.
- Commits: migration `490f8388f3a8c3b6783e5c1f2f1da7e48f843459`; regression fixture `2d1a203a16699cc78e41f6ec75027acdf09e5deb`.
- This is a source-reviewed fix with authored regression coverage only. Bun/D1 runtime execution and CI remain pending; no test pass is claimed.


- Latest branch-head documentation commit after the cash no-replace correction: `377a4c0802474d7dbc3a025904d2a968f5c87611`. Its `ci/circleci: verify` status was checked and remained `pending`; the CircleCI job URL is `https://app.circleci.com/workflow/e73e84ce-e093-4d0f-9be9-8c16d46fd483/job/f239ef2f-b6aa-49f6-aa28-8d0b1872971e`. This is not a test result.
- Tightened the fixture assertion to prove two different cash reasons coexist within the same allocation and bucket (not merely in separate allocations). The focused fixture remains 17 test cases; Bun/D1 execution is still pending.


## CI infrastructure retry evidence — 2026-11-20

- Inspected GitHub Actions run `44654283894` for branch commit `2d1a203a16699cc78e41f6ec75027acdf09e5deb`. The first attempt failed within three seconds; the job record had `runner_id=0`, an empty `runner_name`, and no executed steps.
- Retried the failed job once through GitHub Actions. Attempt 2 also failed within three seconds with the same runner-unassigned signature (`runner_id=0`, empty runner name, no steps). The workflow job logs endpoint returned `BlobNotFound`, so no application/test failure can be diagnosed from this run.
- This is evidence of a runner/dispatch infrastructure failure, not evidence that the code or tests passed or failed. No source files or migrations were changed for this retry.
- CircleCI `ci/circleci: verify` remained `pending` on the same code commit at the latest check. Bun/D1/Worker runtime gates remain open; no runtime pass is claimed.


## Repeated GitHub Actions runner allocation signature — 2026-11-20

- Inspected three independent workflow runs for the same Budget Surplus code path: `44652263625` (RPC harness commit), `44654104845` (cash distinct-reason fixture), and `44654283894` (same-allocation/bucket regression).
- All three jobs terminated as `failure` before executing any step. Each job record reports `runner_id=0`, an empty `runner_name`, and `steps=[]`. The last run was explicitly retried once; attempt 2 retained the same signature.
- This repeated signature strengthens the diagnosis that GitHub-hosted runner allocation/dispatch is the immediate CI blocker. It does not validate the code and does not prove a test failure.
- The repository workflow configuration targets `ubuntu-24.04` and contains checkout, Bun installation, dependency installation, typecheck, test, and build steps; none of those steps started in the inspected jobs.
- No further retry was issued in this pass to avoid repeating an infrastructure-only attempt without a changed runner condition. CircleCI remains pending, and all D1/Worker runtime gates remain open.


## Follow-up source immutability audit — 2026-11-20

- Re-read the original TAHAWY surplus source schema in migration `0068`: source rows have unconditional UPDATE and DELETE rejection triggers. The later canonical-value guard in migration `0261` is therefore not bypassable by updating an existing TAHAWY surplus source row.
- Re-read the Association TAHAWY reward schema in migration `0069`: amount and allocation facts are immutable, while only the lifecycle status is mutable; the terminal-state guard in migration `0080` prevents reopening a reversed reward. This supports the insert-time canonical checks and fail-closed legacy-row checks in migration `0261`.
- Re-read migrations `0256` and `0259` against the API's current status and persisted-state queries. The request, approval, reversal and terminal event remain separately recorded; the terminal actor must equal the independent approver before the reversal is reflected in cash/TAHAWY net views or API status.
- No new source-level correctness defect was identified in this pass. No production data or ledger rows were modified. Runtime migration-chain, Bun, D1 and Worker/RPC verification remains outstanding.


## Exact reversal linkage status hardening — 2026-11-20

- A deeper idempotency/read-status audit found that requester replay classified a case as `reversed` when the independent approver's terminal event existed, but did not also require the linked reversal row to match the case's source kind, source ID, allocation, component, currency, and exact correction amount.
- Hardened all three requester idempotency/status expressions and the requester status endpoint join so a terminal event without an exact matching reversal row remains `approved` and exposes no reversal ID.
- Extended the disposable Worker/RPC harness to corrupt the reversal amount after restoring the legitimate approver attribution; both idempotent replay and requester status must remain fail-closed. The harness change is authored only and has not been executed.
- Code commits: API status hardening `1c9595d539c17f11b715d75b45666e95259892f2`; RPC regression `6af8bdb9ebaf1580c3e2249c896010b912743abf`. Bun/Worker/D1 runtime verification remains pending.

- Final status-query alignment: the requester status `CASE` now derives `reversed` from the exact-match reversal row (`r.id`), not merely the presence of a terminal event. Follow-up API commit: `25f9392f2583338c504f100dca953b8c21683905`.


## Owner TAHAWY net-ledger exact-linkage hardening — 2026-11-20

- The cross-surface audit found the owner ledger's TAHAWY net query also joined terminal events by actor but did not constrain the reversal row to the correction case's complete source snapshot and exact approved amount.
- Tightened that query's reversal-to-case join across source kind, source entry ID, allocation, component, currency, and correction amount. A malformed/mismatched reversal row can no longer be counted in the owner TAHAWY net calculation.
- This is a source-level query correction; no Bun, Worker, or D1 runtime test has been executed. The owner ledger and all financial operations remain behind the existing verification gate.
- API commit: `4cf1f291886973d73b1d1d50248791b15b46fb39`.


## Database pool-cap exact reversal linkage hardening — 2026-11-20

- Direct inspection of migration 0259 found the cash net view and both TAHAWY Association pool-cap triggers trusted the independent approver's terminal event but did not independently verify that the reversal row still matched the correction case's complete source identity and exact amount.
- Hardened migration 0259 so cash netting and both TAHAWY pool-cap calculations count only reversal rows matching source kind, source entry ID, allocation, component, currency, and approved correction amount.
- Added two migration-fixture regressions that deliberately corrupt the reversal amount after removing immutability triggers in the disposable in-memory database. Cash net must retain the full source amount; TAHAWY pool capacity must not be released. Fixture now contains 19 cases.
- The owner TAHAWY net query was separately hardened to the same exact-linkage rule. Commits: migration `f8002a352eb6dfffef94f3acc92fb71512030169`; fixture `62de723da1f37b417605b9bd0a5738b38b7f37a5`; owner ledger query `4cf1f291886973d73b1d1d50248791b15b46fb39`.
- Static source review only. The 19-case Bun fixture, complete D1 migration chain, Worker/RPC harness, and CI have not passed runtime verification. Financial verification gate remains open.


## Source-entry identity corruption regressions — 2026-11-20

- Extended the focused SQLite migration fixture with two additional adversarial cases: a terminal cash reversal whose `source_entry_id` is altered after removing the immutability trigger in the in-memory test database, and the equivalent TAHAWY Association case.
- Expected behavior: cash net retains the full original source amount; TAHAWY pool-cap logic does not release capacity. The fixture now contains 21 authored cases. These cases have not been run under Bun.
- Test commit: `ef98e4b013c01b73405abae84a03a71fa9a8e850`.


## Gross-source versus net-balance read-path audit — 2026-11-20

- Re-inspected the commission-allocation replay/readback path and the referral-settlement preview/materialization readback. Their source-row sums are used as immutable allocation-conservation evidence; they are not presented as the current Budget Surplus net balance and must remain tied to the original allocation snapshot.
- Re-inspected the owner-only Budget Surplus ledger endpoint. It returns original cash/TAHAWY source entries and counts separately from cash net totals and BigInt-calculated TAHAWY net totals. Cash net totals come from the completed-reversal view; TAHAWY net totals include only reversal rows matching the complete correction case snapshot and an independent approver's terminal event.
- Re-inspected the net calculation helper and migrations 0257, 0259, and 0261. Cash corrections remain linked to their source entries and completed lifecycle; TAHAWY arithmetic remains decimal-text/BigInt based and fails closed for malformed amounts or negative net totals. No additional source-level defect was identified in the inspected paths.
- No code or ledger data was changed in this pass. This was a GitHub source review only; it does not establish frontend rendering correctness or runtime behavior. Bun, full SQLite/D1 migration-chain, Worker/RPC, and CI runtime verification remain outstanding.


## Owner ledger detail-window disclosure — 2026-11-20

- Updated the private owner dashboard to label the correction-case, reversal, TAHAWY source-entry, and cash source-entry detail tables as limited to the latest 500 rows, matching their server query limits.
- Clarified that cash and TAHAWY net totals above are calculated independently of these bounded detail lists and cover the underlying full ledger query, avoiding the implication that the visible detail window is the complete ledger.
- Static source update and read-back verified. No runtime UI, typecheck, or browser test was run; CI remains pending.

## Requester correction-history display boundary — 2026-11-20

- Audited `getMyBudgetSurplusCorrectionRequests`: it is requester-scoped and returns the newest 100 cases (`ORDER BY created_at DESC, id DESC LIMIT 100`). The developer page previously rendered this result without disclosing the cap.
- Added an explicit UI note that the requester history shows at most the latest 100 requests and that older records are not implied to be deleted. No query, authorization, correction state, ledger arithmetic, or financial behavior changed.
- Reconfirmed the owner ledger's four detail lists (cash entries, TAHAWY entries, correction cases, and correction reversals) each use a 500-row limit; the cash and TAHAWY net totals are separately queried/calculated without those detail-list limits. The page already labels the four capped lists.
- Status semantics remain fail-closed: requester status is `reversed` only with an exact matching reversal row and matching independent approver terminal event; owner-side `approved` without a verifiable reversal remains visibly unresolved and is not presented as completed reversal.
- UI source change is authored; browser/runtime/typecheck validation remains pending. No production database or financial state changed.

## Deeper read-path and source-boundary audit — 2026-11-20

- Re-read the complete owner ledger handler and correction-requester handler on the active branch. Owner detail queries are independently capped at 500 for cash source entries, TAHAWY source entries, correction cases, and reversal rows; the owner page labels those limits. The 20-row policy audit is separately labelled as recent audit history.
- Owner cash net values come from the completed-reversal SQL view; owner TAHAWY net values are calculated from exact decimal-text credit/reversal rows. Neither net calculation reuses the capped detail arrays.
- Requester history is strictly scoped by the authenticated actor ID, ordered newest-first with deterministic ID tie-break, and capped at 100; the UI now discloses this boundary. Status becomes `reversed` only when the terminal event actor matches the independent approver and the reversal row matches the case's source kind, source ID, allocation, component, currency, and exact correction amount. An approval without that complete evidence remains `approved`, not `reversed`.
- Rechecked the cash minor-unit storage guard: source entries are constrained to positive JavaScript-safe integer minor units, supporting the integer conversion used by the cash net view. TAHAWY remains decimal-text and avoids SQLite numeric casts in net aggregation.
- This pass found no additional code defect warranting a change. No additional code was changed; no runtime, browser, migration-chain, Worker, or D1 test was executed. CI status on the latest documentation commit must be evaluated separately and does not substitute for those runtime checks.

## Final arithmetic-path cross-check — 2026-11-20

- Re-read migration 0259's cash net view and TAHAWY Association pool-cap triggers alongside the owner API query and `calculateTahawyNetTotals`.
- Cash reversals are included only when the case, source identity, allocation, component, currency, exact amount, independent approval, and matching terminal actor all agree. The source amount is bounded by the safe-integer source guard; per-source reversal totals are constrained by the correction trigger.
- TAHAWY owner totals consume all source credits and only exact, independently approved, terminally completed reversals; `BigInt` aggregation checks canonical positive decimal text and performs the negative-net check after aggregation, independent of row order.
- Migration 0261 is present as `0261_tahawy_surplus_canonical_pool_amounts.sql`; it rejects non-canonical new source/reward amounts and blocks new writes into an affected pool containing malformed legacy rows. The earlier audit references to 0261 are therefore confirmed against the actual migration path.
- No further code defect identified in this read-only cross-check. No code or financial records changed. SQL/Bun/D1/Worker runtime execution and successful CI remain outstanding.

## Correction lifecycle and migration-order audit — 2026-11-20

- Re-read migrations 0256–0261 in numeric application order. Migration 0256 creates the correction case, approval, reversal, and event tables with foreign keys, unique case/idempotency constraints, canonical positive-decimal CHECKs, immutable source snapshots, independent approval, exact reversal linkage, and one-time lifecycle events.
- Migration 0257 initially wires cash and TAHAWY pool conservation. Migration 0258 adds INSERT OR REPLACE protection to correction evidence. Migration 0259 deliberately replaces the cash net view and both TAHAWY Association pool-cap triggers so only a fully completed reversal with exact case/source/amount linkage and the independent approver's terminal event is recognized. Migration 0260 protects original cash and TAHAWY source rows from replacement. Migration 0261 adds canonical decimal guards and fail-closed behavior for malformed legacy TAHAWY pool rows.
- The later migrations replace, rather than merely coexist with, the earlier net/pool trigger definitions where terminal-state recognition changed. No SQLite table rebuild or column rename is present in these six migrations; migration application ordering remains 0256 → 0257 → 0258 → 0259 → 0260 → 0261.
- Static lifecycle review found no additional defect. This does not prove SQLite/D1 accepts or executes the SQL; migration-chain execution and runtime concurrency/rollback tests remain pending.

## Worker RPC concurrency and rollback coverage cross-check — 2026-11-20

- Re-inspected the Budget Surplus correction section of `scripts/test-http-rpc-security.mjs` rather than relying only on the unit-test inventory.
- The disposable Worker RPC scenario explicitly checks: owner cannot submit own request; authenticated non-owner can request; exact request replay returns the same case; changed payload on the same key is denied; non-owner approval is denied; two concurrent owner approvals using different keys converge to exactly one success and one denial; exactly one approval, reversal, and terminal event remain; original cash source amount is unchanged.
- The same RPC scenario injects a reversal INSERT failure and checks that approval, reversal, and terminal evidence all roll back to zero, then retries the same approval key after removing the injected failure. It also tampers with terminal actor and reversal amount and verifies replay/status remain approved rather than falsely reversed; requester history is actor-scoped.
- This confirms the adversarial cases are present in the harness source, not that they have executed successfully. No harness, Worker, D1, Bun, or migration-chain runtime was run in this review. No production data or financial records were changed.

## TAHAWY arithmetic and pool-conservation cross-check — 2026-11-20

- Re-read the TAHAWY net calculator, its five focused unit cases, the linked-correction fixture (21 cases), and migrations 0256, 0257, 0259, 0261 plus the original TAHAWY ledger migrations.
- Confirmed by source inspection: TAHAWY amounts remain canonical positive decimal text; correction source snapshots and reversal rows are exact-linked; cumulative correction amounts are bounded with decimal-string arithmetic; completed reversals require an independent approver's matching terminal event; TAHAWY net totals use BigInt after grouping by allocation/component/currency; and Association pool-cap arithmetic avoids SQLite INTEGER/REAL conversion.
- Confirmed the TAHAWY reward ledger's financial facts are immutable, payout status transitions remain fail-closed, and migration 0261 rejects malformed new pool rows and blocks affected inserts when malformed legacy rows are present.
- No additional static defect was established in this pass. The SQL migration chain, SQLite trigger execution, BigInt unit tests, and D1 Worker behavior remain unexecuted in this environment; this is not a runtime pass or financial release approval.

## Cash ledger UI precision and display-boundary audit — 2026-11-20

- Re-read the complete owner Budget Surplus page and its server read handler. Cash source amounts and cash net amounts are selected as text (CAST(amount_minor AS TEXT)), typed as strings, and rendered directly inside code elements; no JavaScript Number, floating-point formatting, or currency decimal conversion is applied to minor-unit values.
- Confirmed the cash net table's row key includes allocation ID, bucket key, and currency, matching the net-view grouping dimensions. Cash correction and reversal details explicitly label cash values as minor units; the page warns that historical minor-unit definitions are not sufficiently versioned to justify conversion into major currency units.
- Confirmed the owner endpoint separately retrieves full-ledger grouped counts and cash net totals while the detail list remains limited to the latest 500 source rows. The UI discloses the detail limit and states that net totals are computed from the full ledger.
- The page does not silently aggregate or reformat raw cash amounts. No source-level UI precision defect was established, so no code change was warranted.
- This was static source inspection only. Browser rendering, typecheck, Bun tests, D1 execution, and Worker/RPC runtime remain unverified; no financial state or production data was changed.

## Correction approval UI lifecycle and uncertain-response reconciliation — 2026-11-20

- Re-read the owner approval handler and requester status flow. The UI already retains an approval idempotency key across uncertain network outcomes, disables duplicate in-flight submission, clears the key only after a confirmed success, and the server verifies the exact linked reversal before returning success.
- Identified a stale-state gap: a definitive rejection such as `already_approved`, or a lost response after a possible commit, previously left the owner page displaying the pre-request case status until a manual reload. This could leave an already-approved case visually actionable even though the server correctly rejects another approval.
- Updated `src/routes/developer.tsx` to best-effort reload the authoritative owner ledger after a rejection or uncertain transport error. The uncertain-outcome path retains the same idempotency key for safe replay and continues to tell the owner that the result is not yet proven; no client-side success is inferred from the refresh alone.
- Static source review confirms the change is limited to UI reconciliation and does not alter approval, reversal, source-ledger, or financial calculations. No browser/UI test harness was found in the inspected route/test inventory; typecheck, Bun tests, browser behavior, Worker/D1 runtime, and CI remain unverified.
## Requester correction-status visibility and refresh lifecycle — 2026-11-20

- Static review found that the requester history was fetched only once on page mount. A failed initial read was represented as `null`, while the UI rendered the history section only for a successful non-empty result; this silently hid read failures and provided no in-page recovery path. A successful request followed by a non-OK status read was also not surfaced clearly.
- Updated the requester panel to remain visible when status is unavailable, distinguish transport/read failures from an empty history, and provide an explicit refresh action. After a confirmed request creation, a failed or non-OK history refresh now leaves an explicit message that the request was recorded but its current status could not be read; the requester can retry the read without resubmitting the correction.
- Extended `scripts/test-http-rpc-security.mjs` to assert that a newly submitted request is immediately visible to its authenticated requester as `requested` with no reversal, while a different account sees no such request. Existing replay/payload-conflict, concurrent approval, rollback/retry, terminal-attribution, reversal-integrity, and account-scoping checks remain in place.
- Changes are source-level and test-harness additions only. The disposable Worker/D1 harness has not been executed; Bun/Wrangler availability and CI runner limitations remain unresolved. No financial data or production ledger was changed.
## Correction terminal-state semantics cross-check — 2026-11-20

- Compared requester status SQL with request idempotency replay and owner approval/replay verification. The three states are derived consistently: `requested` when no approval exists; `approved` when approval exists but a fully linked reversal plus matching terminal actor evidence is not proven; `reversed` only when the reversal matches the complete case source snapshot and a terminal event is attributed to the approver.
- Identified a requester-facing wording mismatch: the `approved` label said the reversal was still being completed, although approval and reversal are designed as one atomic batch and an `approved`-only status is a fail-closed incomplete/inconsistent state requiring ledger review, not an ordinary background step.
- Corrected the label to explicitly state that the reversal is not proven and the case requires audit. The `reversed` label now states that the linked reversal was proven.
- Static review only. No database fixture or Worker/D1 runtime was executed in this pass; no financial rows were changed.

## Bounded-context implementation progress — 2026-11-20

**Implemented code slices (not runtime-tested):**

- Identity/session foundation: `src/lib/server/identity-context.server.ts` owns the shared principal type, cookie parsing/writing, database binding access and current-user resolution.
- Request-security primitives: `src/lib/server/request-security.server.ts` owns client-IP extraction, keyed digest, password hashing and shared rate-limit persistence. Commerce and identity call the same implementations; existing limiter keys, windows, thresholds, password derivation parameters and cookie behavior were preserved in the extraction.
- Identity transport: `src/lib/api/identity.functions.ts` now owns login, logout and current-account server functions. `commerce.functions.ts` re-exports them as compatibility exports so existing route imports remain valid. Registration remains in the commerce façade for now because account creation, initial session and verified referral ancestry are one atomic cross-domain batch; moving it before extracting the referral command would blur ownership and risk breaking atomicity.
- Product/store vertical slice: `src/lib/api/product.functions.ts` now owns public product listing, merchant product creation and merchant product soft deletion. The existing commerce module re-exports these functions for compatibility. Customer-only indicative CBE display remains inside the product listing operation; merchant-listed price remains the fallback on FX failure. Restock remains in commerce until the separate inventory boundary is extracted.

**Preservation checks performed against source:**

- Existing login route still imports `getAccount` and `loginAccount` from `commerce.functions`; compatibility re-exports remain present.
- Identity endpoints and product operations no longer have local implementations in `commerce.functions.ts`.
- Product create retains merchant authorization, canonical product identity, exact currency conversion and atomic initial restock-event batch.
- Product deletion remains a merchant-owned soft delete.
- Existing rate-limit helper call sites in commerce remain routed through the extracted shared helper.
- No business policy, commission, referral weighting, historical snapshot, database schema, or hosted data was intentionally changed.

**Evidence classification:** source-level extraction and compatibility checks completed; TypeScript/Bun tests/build/Worker/D1 runtime are **NOT RUN**. This is CODED, not TESTED.

## Inventory context extraction — 2026-11-20

- Moved `restockMerchantProduct` into `src/lib/api/inventory.functions.ts`; the commerce module retains a named compatibility re-export.
- Preserved merchant-only authorization, ownership and active-product checks, safe stock arithmetic, exact idempotency-key replay matching, conditional stock update, event append, concurrent-winner resolution and failure readback.
- The operation remains one atomic D1 batch for stock mutation plus restock evidence. No inventory rows were changed.
- Source-level extraction only; no Bun, TypeScript, Worker or D1 runtime test was run.

## Route context foundation — 2026-11-20

- Moved the public stockout route-discovery read operation `listPublicStockoutRouteOptions` into `src/lib/api/route.functions.ts`; retained its legacy named export from `commerce.functions.ts`.
- Preserved the recursive route-path query, product ownership and canonical identity joins, verified-identity/year checks, open stockout episode and three-fulfilled-sale eligibility predicates, zero-inventory constraints, cycle prevention, four-hop bound and result limit.
- This slice extracts the public route read boundary only. Journey creation, hop append, referral attribution and notifications remain in the existing façade until their command and transaction boundaries are moved together.
- Source-level extraction only; runtime tests not run.

## Route command boundary extraction — 2026-11-20

- Moved `createStockoutReferral`, `startStockoutRouteJourney`, `appendStockoutRouteJourneyHop`, `listStockoutReferralCandidates`, and `listMyStockoutReferrals` into `src/lib/api/route.functions.ts`.
- Retained all five named compatibility exports through `commerce.functions.ts`, alongside the previously extracted public route-discovery read.
- Preserved merchant authorization, route idempotency/replay checks, request rate limiting, verified canonical identity and year matching, three-sale eligibility, open stockout episode checks, no-stock conditions, maximum three referrals, maximum four journey hops, cycle prevention, append-only hop/event evidence, and atomic D1 batches/guards.
- The route context now owns the stockout referral creation and traversal API surface. Order placement and financial/referral settlement remain outside this extraction.
- Source-level structure and export checks completed. No TypeScript/Bun/build/Worker/D1 runtime test was run.

## Order placement context extraction — 2026-11-20

- Moved `placeOrder` into `src/lib/api/order.functions.ts`; `commerce.functions.ts` retains the named compatibility export.
- Extracted the hexadecimal SHA-256 digest helper into the shared request-security module and updated existing commerce callers to use the same implementation.
- Preserved the order placement handler body without intentional business-logic edits, including request idempotency/replay resolution, IP and account throttling, buyer-paid commission price snapshot validation, merchant-listed price handling, stockout journey snapshot validation, and existing database batch semantics.
- This is an order API ownership extraction only. The settlement-heavy `updateOrderStatus` operation remains in the commerce orchestration module until its commission/referral/association/finance command dependencies are separated explicitly; no commission policy or settlement code was rewritten here.
- Source-level structure checks completed. No Bun/TypeScript/build/Worker/D1 runtime test was run.

## Notification context extraction — 2026-11-20

- Moved `listMyNotifications` and `markMyNotificationRead` into `src/lib/api/notification.functions.ts`.
- Retained both named compatibility exports from `commerce.functions.ts`.
- Preserved authenticated-user scoping and the existing read-state update predicate; no notification records were modified.
- Source-level extraction only; no runtime test was run.

## FX display preference boundary — 2026-11-20

- Moved `getMyDisplayCurrencyPreference` and `setMyDisplayCurrencyPreference` into `src/lib/api/fx-display.functions.ts`.
- Retained the existing commerce named exports for compatibility.
- Preserved customer-only access, supported-currency validation, private/no-store response handling, and the existing database update behavior. No exchange-rate source, commission report, order currency snapshot, or financial calculation was changed.
- Source-level extraction only; runtime tests not run.

## Merchant dashboard, product governance, FX guard and public intake — 2026-11-20

- Moved `getMerchantDashboard` into `src/lib/api/merchant-dashboard.functions.ts`, preserving its merchant-only response behavior, product/order ownership joins, bounded result sets and aggregate counts.
- Moved `reviewCanonicalProductIdentity` into `src/lib/api/product.functions.ts`, preserving the configured-admin binding gate, conditional status transition, paired append-only review event, and fail-closed atomic batch sentinel.
- Moved the disabled `createOrderReportingConversion` guard into `src/lib/api/fx-display.functions.ts`; it continues to reject FX conversion for financial reporting, consistent with FX being display-only.
- Moved `submitPublicMessage` into `src/lib/api/public-message.functions.ts`, preserving IP validation, shared rate limiting, input validation and database insertion.
- All operations retain named compatibility exports through `commerce.functions.ts`.
- No policy, financial ledger, production record or payout was changed. Source-level extraction only; runtime tests not run.

## Additional finance and TAHAWY read boundaries — 2026-11-20

- Extracted `getMyBudgetSurplusCorrectionRequests` and `getOwnerLegacyOrderCommissionSnapshotGapPreview` into `src/lib/api/budget-surplus.functions.ts`. Requester scoping, owner authorization, pagination, private no-store headers and explicit read-only financial boundary are retained.
- Extracted `getMyTahawyAggregationLedgerStatus` into `src/lib/api/tahawy.functions.ts`. Existing FX-provenance fail-closed behavior, per-currency grouping, provisional-only planning fields, and disabled issuance/settlement/trading flags are retained.
- Both APIs remain available through legacy named exports from `commerce.functions.ts`.
- No correction request was approved, no reversal was posted, and no TAHAWY balance or live-currency settlement was changed.
- Source-level extraction only; runtime tests remain NOT RUN.

## 2026-11-20 — Commission read-only API boundary

- Added `src/lib/api/commission.functions.ts` and moved the owner-only historical commission-rate restatement preview into it.
- Preserved the existing owner authorization, fulfilled-order and terminal-allocation guards, deterministic preview calculation, and fail-closed error response.
- The handler remains read-only: no allocation mutation, reserve release, collection, payout, or settlement is performed.
- The old `commerce.functions.ts` export name remains available.
- Classification: CODED / NOT TESTED.
