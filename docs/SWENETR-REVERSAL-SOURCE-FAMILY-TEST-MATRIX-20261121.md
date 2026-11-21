# SWENETR — Reversal Source-Family Test Matrix

**Date:** 2026-11-21  
**Status:** Test-evidence map; no reversal writer or financial operation authorized  
**Branch:** `docs/execution-control-index-20261120`

## Purpose

Map each approved source-family reversal boundary to the current production guard, existing test evidence, and the remaining acceptance gap. A test prototype is not production capability. The owner-approved authorization policy and referral-reserve exception-liability destination are policy decisions only; neither overrides the source-family gates.

## Source-family matrix

| Source family | Production boundary | Existing evidence | Remaining gap |
|---|---|---|---|
| Commission reserve (minor units) | Reserve source facts and reclassification are immutable; first transition to reversed is blocked by migration 0029 until reviewed reconciliation exists | `tests/commission-reserve-terminal-states.test.ts` checks reserve terminal-state protection; `tests/commission-reserve-partial-reversal-sqlite-prototype.test.ts` exercises cumulative cap, consumed/pending reclassification, idempotency conflict, source context, REPLACE protection and rollback in synthetic tables | No production compensation table/API/writer; source-time currency release provenance, authenticated requester/approver/executor, owner-approved segregated liability destination, exact first-primary readback and hosted D1 concurrency |
| Referral Tree minor-unit reward | Migration 0160 blocks first cancelled/reversed transition; 0179 blocks status-only insert/update; path contributions remain append-only | `tests/commission-reserve-terminal-states.test.ts` exercises held-source 0160 transitions and terminal immutability; migration-tail fixtures preserve historical facts | No aggregate-plus-path-child compensation protocol, reserve/destination conservation, or production writer |
| Referral Tree TAHAWY claim | Migrations 0072/0079 preserve exact claim/reversal matching; this reverses a claim-choice record, not the underlying reward | `tests/tahawy-aggregation-book.test.ts`, `tests/tahawy-currency-context-reversals.test.ts`, `tests/migration-historical-backfill.test.ts`; `tests/tahawy-partial-compensation-legacy-bridge.test.ts` is test-only bridge SQL | No production partial-claim table/writer; source reward terminal transition remains separately blocked by 0160; missing trusted source-time currency-definition release |
| Transaction Referral reward | Migrations 0156/0179 block terminal insertion and first cancelled/reversed transition; route-role children are immutable evidence, not independent monetary shares | `tests/commission-reserve-terminal-states.test.ts` checks terminal-state immutability and current trigger installation; settlement tests verify forward route-role attribution | No aggregate reward + route-role child + reserve/destination compensation contract; do not infer per-hop monetary amounts |
| Association minor-unit reward | Migration 0039 keeps terminal reversal blocked until reviewed reconciliation | `tests/commission-reserve-terminal-states.test.ts` checks direct terminal insert and first update rejection, pool conservation and reserve interaction | Must be compensated with the exact paired TAHAWY projection, pool ceiling, eligibility and destination in one atomic contract |
| Association TAHAWY reward | Migration 0157 blocks first reversed transition until paired controls; migrations 0156/0227 block direct reversed insert | Full-chain trigger assertions in `tests/commission-reserve-terminal-states.test.ts`; legacy claim bridge test is test-only | No paired minor-unit + TAHAWY compensation writer, source-claim/eligibility reconciliation or atomic readback |
| TAHAWY component accrual | Migrations 0156/0227 block direct reversed insert and first transition to reversed; accrual is a dependent projection | `tests/commission-reserve-terminal-states.test.ts` exercises direct insert and first update rejection; current migration-tail test asserts 0227 guard installation | No source entitlement/destination pairing or accrual-to-TAHAWY-surplus compensation protocol; never reverse an accrual independently |
| TAHAWY aggregation book | Append-only claim/reversal pair; exact full reversal is distinct from partial compensation and source reward reversal | `tests/tahawy-aggregation-book.test.ts`, `tests/tahawy-currency-context-reversals.test.ts`, `tests/tahawy-partial-compensation-legacy-bridge.test.ts` | Partial bridge remains synthetic; no production source-scoped partial table, actor approval or cross-context settlement |
| Budget Surplus (minor-unit and TAHAWY) | Immutable destination ledgers; not a generic earning/source to reverse | `tests/budget-surplus-ledger.test.ts`, `tests/budget-surplus-access.test.ts`, TAHAWY source-lineage tests | Source-specific linked correction and destination reconciliation; denominations must remain separate |
| Project share | Owner-reserved share; no automated reallocation | Owner policy and project-share exception tests | Any disposition requires the explicit owner authority already defined; no automatic reallocation through a generic reversal |

## Current migration guard regression

Added to `tests/commission-reserve-terminal-states.test.ts`:

- `0157 and 0179 install source-family-specific reversal transition guards`: asserts Association paired-projection guard and Referral Tree/Transaction Referral direct-insert, first-transition and terminal-immutability trigger definitions.
- `0227 installs explicit fail-closed Association and component reversal guards`: asserts the three 0227 trigger names and their SQL predicates/messages after the complete numbered migration chain.

The test-source change is committed at `8d7917e1e4c22abd981091acf4130afbaf582156`; CircleCI `ci/circleci: verify` reports **success** for exact code SHA `8d7917e1e4c22abd981091acf4130afbaf582156` at 2026-11-21T04:03:30Z: https://app.circleci.com/workflow/a82c4ab8-3a96-4d4c-bd67-e23707a4c46b/job/313c9078-f326-4d85-85c6-dbad78977536.

## Ordered technical sequence

1. **R0 — Source provenance:** close immutable currency-definition release lineage for every source amount; legacy rows without trusted release evidence remain readable but ineligible for precision-dependent automated compensation.
2. **R1 — Authorization:** map requester, approver, executor and independent auditor to each source family; derive identities server-side and bind the exact source owner/beneficiary and action capability.
3. **R2 — Source-specific accounting:** define net prior consumption, pending reclassification, paired projections, immutable child evidence, cumulative cap and the precise destination for every family.
4. **R3 — Persistence:** only after R0–R2 are evidenced, design separate typed source-family compensation records with enforceable source references, append-only audit and mutual exclusion against legacy full-reversal paths.
5. **R4 — Runtime verification:** prove same-key exact replay, changed-payload conflict, concurrent cap, every batch rollback boundary, post-commit lost-ack recovery, exact primary-session readback and source/destination conservation through the actual Worker and isolated D1.
6. **R5 — Activation:** independent finance/legal review, hosted D1 evidence and explicit owner authorization before any source status transition, liability disposition, refund, payout, reserve release or money movement.

## Explicit non-actions

No production reversal table, migration, API, writer, financial status transition, reserve release, payout, refund, TAHAWY issuance, project-share reallocation, merge or deployment is authorized by this matrix. Existing guards 0029, 0072, 0079, 0156, 0157, 0160, 0179 and 0227 remain intact. The 2.5% commission policy is unaffected by this source-family review.

## Additional 0179 runtime guard regression — 2026-11-21

Added a focused SQLite test that removes only the overlapping 0156 Transaction Referral terminal guards in the disposable migrated database, then verifies migration 0179 independently rejects both direct `reversed` insertion and the first `held → reversed` transition. The held fixture remains unchanged and the rejected insert leaves no row. Exact code/test SHA `3a04ef65f5fe55ad8af4a5e46fbaab78973e6496` passed CircleCI `ci/circleci: verify` at 2026-11-21T04:07:12Z: https://app.circleci.com/workflow/87bdc606-4c90-4241-b07c-60aa087e8bd6/job/6c81d927-1fad-4741-90da-b5d41bb7a52c.

This closes the Transaction Referral 0179 direct-insert/first-transition regression gap only. It does not authorize compensation or remove the aggregate + route-role + reserve destination gates.