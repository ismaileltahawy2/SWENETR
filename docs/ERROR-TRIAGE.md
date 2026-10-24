# SWENETR — Error Triage and Cleanup Register

**Updated:** 2026-10-24  
**Working branch:** `fix/commission-reserve-terminal-states`  
**Reviewed head before this register:** `00d1f523f2f3157eb77e653daacf1c623f20db8e`

This is the single current index for error triage. It supplements (does not replace) the cumulative execution register, master plan, migration history, or regression tests.

## Status rules

- **OPEN** — reproducible defect or required acceptance work not yet verified.
- **FIX COMMITTED / CI UNCONFIRMED** — code/test change exists, but the latest relevant validation has not passed.
- **VERIFIED CLOSED** — regression test and a successful relevant run or equivalent direct evidence confirm the fix.
- **HISTORICAL / DUPLICATE** — retained only as historical evidence; do not keep it in active work queues.
- Never delete regression tests, migrations, financial/security decisions, or audit evidence just to reduce file count. Remove duplicate trackers/configurations only after verifying the canonical replacement.

## Current blockers, in execution order

| ID | Priority | Item | Evidence / next action | Status |
|---|---|---|---|---|
| TRIAGE-001 | P0 | Historical CircleCI failure on prior head | Prior head `00d1f523` reported failure (run 435); updated head `f91d67e` reported `ci/circleci: verify = success`. The old run's exact assertion remains inaccessible from the unauthenticated page. The newest documentation-only head `db374c7` has a pending check at the time of this edit. Keep the historical cause unclassified until the latest run finishes or logs are available. No speculative code change. | OPEN — historical cause unknown |
| TRIAGE-002 | P0 | Real Worker/RPC integration coverage is incomplete | `docs/LOCAL-D1-TEST-HARNESS.md` explicitly says the local migration smoke test does not invoke order handlers. Implement isolated Worker/D1 RPC tests for CSRF, auth/session, stock/order transitions, concurrency and rollback. | OPEN |
| TRIAGE-003 | P0 | Open pull requests/branches are fragmented | Many draft PRs overlap in order, ledger, security, association, and CI work. Inventory dependency/base/head/checks before closing or deleting any branch. Do not merge as part of cleanup. | OPEN |
| TRIAGE-004 | P0 | Repository status documents contradict each other | `docs/REPOSITORY-STATUS.md` and `docs/COMPREHENSIVE-AUDIT-2026-10-18.md` contain older validation claims that predate the current CircleCI branch and newer migration/test layers. Preserve them as dated historical evidence; add current links/status rather than silently rewriting history. | OPEN |
| TRIAGE-005 | P1 | Migration numbering collision at prefix `0024` | Both `0024_currency_conversion_canonical_identity.sql` and `0024_gold_reference_conversion_rule_version.sql` are distinct migration files. The successful CircleCI run #454 executes the local D1 migration smoke test, which applies the migration set twice and lists the ledger, confirming current fresh-schema execution and idempotency. Keep the filename collision documented; do not rename either file without checking existing D1 ledgers and planning a compatibility-safe history change. | OPEN — naming/history cleanup deferred |
| TRIAGE-006 | P1 | Duplicate CircleCI configuration | Removed redundant root `circleci/config.yml` in commit `60bc034`. Canonical `.circleci/config.yml` remains and includes local D1 smoke validation. | VERIFIED CLOSED — cleanup only |
| TRIAGE-007 | P1 | Historical reported validation error `value must be <=` | The master execution register still lists it without a current reproducible request/field. Search current validation code/tests and reproduce before marking closed or changing validation. | OPEN |
| TRIAGE-008 | P1 | Security and commerce acceptance gates remain | Server-side owner authorization, login/IP rate limits, order snapshot integrity, idempotent stock restoration, ledger conservation, and payout/legal gates remain separate acceptance tasks. A passing unit suite alone does not close them. | OPEN |
| TRIAGE-009 | P1 | Public source archive exposure concern in old audit | The 2026-10-18 audit says an uploaded source archive URL appeared publicly reachable and provider purge was not verified. Treat this as unresolved until provider-side evidence proves otherwise; do not infer deletion from repository changes. | OPEN |
| TRIAGE-010 | P0 | Included-price accounting requires Worker/D1 end-to-end acceptance | Implemented exact integer pricing in `src/lib/commerce/included-price.ts`, including quantity snapshots: `commission_basis_minor` records base × quantity while `unit_price_minor` and `total_minor` record customer-payable amounts. Migration `0028_included_price_commission_basis.sql` backfills historical orders to their prior totals, keeps legacy inserts compatible, and changes allocation/immutability guards. `placeOrder` stores the separate values; fulfillment calculates and writes commission from the stored basis; storefront and merchant inventory display the included total 1% commission, and merchant input is explicitly labeled base price. Tests cover 500 EGP → 505 EGP, quantity and overflow/rounding, legacy insert behavior, 50/40/10 conservation, rejection of payable-total-as-basis, immutable allocation basis, and a SQLite transaction contract that creates a quantity-3 order (151,500 payable / 150,000 commission basis), allocates 1,500 commission (750/600/150), and fulfills only with the matching allocation. A populated pre-migration SQLite fixture also verifies historical order totals remain unchanged. The adaptation guard now checks accepted merchant ownership, matching commission basis, and duplicate prevention without whitespace-sensitive matching. CircleCI passed on commit `d104fc3d4465ba6ec2e94cd50273cc22d28cb8c2`. Remaining acceptance: exercise actual Cloudflare Worker/D1 order handlers against the local D1 emulator and verify migration against a real populated pre-migration D1 database before closing. | OPEN — CI passes; real Worker/D1 acceptance pending |

## Recent code changes — not yet eligible for “verified closed”

These commits show recent fixes or regression coverage in the current branch. The latest recorded CircleCI run #454 for commit `41df146` is **success**, including typecheck, automated tests, local D1 migration smoke test, and build. This verifies that commit's suite, but does not close unrelated integration/security acceptance work.

- `6ab12a6` — runtime conversion-purpose validation.
- `880447c`, `338bed0`, `abb663a`, `887202d` — explicit gold timestamp timezone-offset parsing and regex/capture corrections.
- `4647029`, `adda734`, `2f3b2ce` — FX amount lower/upper boundary regression coverage.
- `00d1f52` — equivalent negative timezone-offset regression coverage.

## Cleanup decisions

1. Keep `.circleci/config.yml`; it is the active configuration path.
2. Remove only the redundant root `circleci/config.yml` after recording its drift here.
3. Do not delete migrations, source tests, or old audit reports. They are evidence, not temporary error notes.
4. Consolidate future task status here and link to this file from the master execution register; do not create another per-error markdown file.
5. A task leaves the active queue only after its fix is evidenced. Keep the short closure note (test + commit + run) in this register, and retain deeper historical context in the existing dated audit/register.

## Closure log

- **TRIAGE-006 — duplicate CircleCI config:** deleted root `circleci/config.yml` in commit `60bc034e2504204681879af4aca67c298b5289e6`; retained canonical `.circleci/config.yml`. This closes the duplicate-config cleanup only, not any application defect.
- No application defect is marked closed by this cleanup. The earlier failed run's exact cause remains unknown despite the newer green status.

## 2026-10-24 follow-up — timestamp validation fix verified

- CircleCI run [#451](https://circleci.com/gh/ismaileltahawy2/SWENETR/451) identified a failing regression in `tests/gold-reference-conversion.test.ts`: `-00:00` was accepted despite the invalid-offset guard.
- Root cause: `assertEffectiveTimestamp` destructured the timestamp regex match with an extra skipped capture slot, so `zone` and `zoneSign` received the wrong capture groups and the negative-zero offset check did not match.
- Fix: commit [`19faa89`](https://github.com/ismaileltahawy2/SWENETR/commit/19faa89c742827849647263cea5265d33cd1c46a) aligns destructuring with the regex capture groups.
- Verification: commit [`41df146`](https://github.com/ismaileltahawy2/SWENETR/commit/41df146f6cca73991b67c35c8a4815106fca6621) passed CircleCI run [#454](https://circleci.com/gh/ismaileltahawy2/SWENETR/454). The suite includes invalid `-00:00` for source and target timestamps, `+05:60`, offsets beyond ±14:00, and equivalent valid offsets. Mark this timestamp-validation defect **VERIFIED CLOSED** for that commit.
- Conversion-identity changes `e6c5341` and `3f22229` were present in the tested branch head; run #454 is the relevant current full-suite result. Do not infer that unrelated open Worker/RPC, security, payout, or legal acceptance items are closed.
- Migration numbering: the two `0024` files are both discovered and applied successfully by the local D1 smoke test on run #454, including a second no-op application. Their shared numeric prefix remains a naming/history concern, not a demonstrated migration execution failure. Avoid renaming existing migration files without a ledger-aware plan.
