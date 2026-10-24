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
| TRIAGE-001 | P0 | Latest CircleCI run for head `00d1f523` fails | Combined GitHub status points to CircleCI run 435. The failing test and first assertion are not available from the status endpoint. Retrieve the exact failing step/log before changing behavior. | OPEN |
| TRIAGE-002 | P0 | Real Worker/RPC integration coverage is incomplete | `docs/LOCAL-D1-TEST-HARNESS.md` explicitly says the local migration smoke test does not invoke order handlers. Implement isolated Worker/D1 RPC tests for CSRF, auth/session, stock/order transitions, concurrency and rollback. | OPEN |
| TRIAGE-003 | P0 | Open pull requests/branches are fragmented | Many draft PRs overlap in order, ledger, security, association, and CI work. Inventory dependency/base/head/checks before closing or deleting any branch. Do not merge as part of cleanup. | OPEN |
| TRIAGE-004 | P0 | Repository status documents contradict each other | `docs/REPOSITORY-STATUS.md` and `docs/COMPREHENSIVE-AUDIT-2026-10-18.md` contain older validation claims that predate the current CircleCI branch and newer migration/test layers. Preserve them as dated historical evidence; add current links/status rather than silently rewriting history. | OPEN |
| TRIAGE-005 | P1 | Migration numbering collision at prefix `0024` | Both `0024_currency_conversion_canonical_identity.sql` and `0024_gold_reference_conversion_rule_version.sql` exist, followed by `0025`–`0027`. Review Wrangler migration discovery and ledger semantics; if renumbering is needed, do it as one tested migration-history change and update all references. Do not rename a migration casually. | OPEN |
| TRIAGE-006 | P1 | Duplicate CircleCI configuration | `.circleci/config.yml` is the canonical CircleCI config path and includes local D1 smoke validation. Root `circleci/config.yml` is a stale divergent copy missing that step and has an older, narrower Cloudflare-build condition. Remove the redundant root copy only; keep the canonical file. | CLEANUP CANDIDATE |
| TRIAGE-007 | P1 | Historical reported validation error `value must be <=` | The master execution register still lists it without a current reproducible request/field. Search current validation code/tests and reproduce before marking closed or changing validation. | OPEN |
| TRIAGE-008 | P1 | Security and commerce acceptance gates remain | Server-side owner authorization, login/IP rate limits, order snapshot integrity, idempotent stock restoration, ledger conservation, and payout/legal gates remain separate acceptance tasks. A passing unit suite alone does not close them. | OPEN |
| TRIAGE-009 | P1 | Public source archive exposure concern in old audit | The 2026-10-18 audit says an uploaded source archive URL appeared publicly reachable and provider purge was not verified. Treat this as unresolved until provider-side evidence proves otherwise; do not infer deletion from repository changes. | OPEN |

## Recent code changes — not yet eligible for “verified closed”

These commits show recent fixes or regression coverage in the current branch. Because the latest CircleCI combined status is **failure**, do not mark these verified closed until the relevant tests pass on a current commit.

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

- **TRIAGE-006 — duplicate CircleCI config:** deleted root \`circleci/config.yml\` in commit \`60bc034e2504204681879af4aca67c298b5289e6\`; retained canonical \`.circleci/config.yml\`; branch status reported \`ci/circleci: verify = success\` at \`f91d67e60f01e8d5c718ffb65499451864330c1b\`.
- No application defect is marked closed by this cleanup. The earlier failed run's exact cause remains unknown despite the newer green status.
