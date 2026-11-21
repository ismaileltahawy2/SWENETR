> **Owner clarification (2026-11-21):** No real sales or completed transactions have occurred. The 2.5% policy is prospective from public launch and applies to the first transaction. Historical 1% references/fixtures/version compatibility are software-history artifacts, not evidence of customer transactions. No retrospective buyer liability, project liability, or ledger adjustment is in scope. This clarification supersedes any implication in this audit that populated real historical 1% transactions exist.

# Commission Policy Version Compatibility and Retroactive Boundary

Date: 2026-11-14
Scope: source-backed review of active fulfillment allocation, commission helpers, migrations 0151/0171 and selected policy/migration regression tests.

## 1. Active production path

The inspected fulfillment handler in `src/lib/api/commerce.functions.ts` imports only:
- `calculateCurrentCommissionFee`
- `calculateFixedCommissionComponents`
- `calculateCurrentCommissionTahawy`
- `splitCommissionTahawy`

It calculates the fee from the immutable order `commission_basis_minor`, then writes allocation facts with the current rate basis/version and current split version in the fulfillment D1 batch. The legacy helper `calculateCommissionAllocation` and historical `calculateCommissionTahawy` are not called by this fulfillment handler.

Current policy arithmetic is 250 basis points of eligible gross sale value, with commission components 50/20/20/10. TAHAWY uses the same 2.5% rate represented at its internal precision and the same four-way component split. Merchant listed price remains separate from the commission calculation; this audit does not change buyer-charge/payment behavior.

## 2. Database admission and historical preservation

Migration 0151 adds immutable rate basis/version snapshots and checks that the commission amount matches the selected versioned gross-sale rate. It intentionally allows 100bp/v1 or 250bp/v2 at that stage, and its old 100bp/v1 column defaults remain present.

Migration 0171 adds the current-policy admission trigger. New allocation inserts must use 250bp, `commission-rate-v2-250bp`, and `commission-split-v2-50-20-20-10`; omitted defaults and explicit legacy/mixed-version inserts are rejected. The trigger is insert-time admission; it does not rewrite or relabel populated historical rows.

The focused `tests/commission-allocation-current-policy-admission.test.ts` explicitly proves:
- a 1%/v1 row inserted before the strict admission migration survives unchanged;
- a current 250bp/v2 allocation is accepted;
- omitted/legacy/mixed rate or split versions are rejected;
- invalid arithmetic and replacement-style legacy admission are rejected.

This is a compatibility boundary, not evidence that new production fulfillment still charges 1%.

## 3. Historical helper and test interpretation

`src/lib/commerce/commission-allocation.ts` retains exported deprecated 1% and 50/40/10 arithmetic for historical compatibility. `src/lib/commerce/commission-tahawy.ts` similarly retains a deprecated 1% TAHAWY helper. They must not be used for new allocations.

`tests/commission-allocation.test.ts` intentionally exercises the historical helper and separately tests current 2.5% / 50-20-20-10 behavior. `tests/commission-tahawy.test.ts` likewise distinguishes historical calculation from the current rate.

`tests/commission-basis-invariants.test.ts` deliberately excludes migration 0171 while testing the earlier 0151 versioned-rate migration and its legacy default behavior. It is a migration-0151 compatibility fixture, not a test of the final all-migrations admission policy. The current strict admission behavior is covered separately by `commission-allocation-current-policy-admission.test.ts`.

The selected current-policy integration fixtures in `commission-reserve-terminal-states.test.ts`, `association-tahawy-pool-guard.test.ts` and `referral-settlement-writer-sqlite.test.ts` apply the full migration set and supply explicit current 250bp/v2 snapshots. Their component columns preserve the aggregate referral pool while splitting it into the tree and transaction-referral components.

## 4. Meaning of “retroactive” — two separate scopes

The source establishes two different meanings that must not be conflated:

**Policy/documentation retroactivity:** all current project specifications, pending work, new calculations and unimplemented procedures must consistently use 2.5% and 50/20/20/10. The inspected production fulfillment path and strict new-allocation admission are aligned with this current policy.

**Historical persisted-transaction adjustment:** existing 100bp/v1 allocation rows are explicitly preserved by migration design. No reviewed source authorizes silently rewriting their fee, allocation, rewards, reserves, TAHAWY entries or recipient balances. The existing `retroactive-commission-readonly.ts` is a read-only difference-analysis helper and does not authorize a ledger mutation. Any financial adjustment to already persisted historical transactions requires a separately specified and approved reconciliation/compensation protocol, including who bears the difference, source/recipient allocation, currency-release provenance, idempotency, append-only evidence, conservation, and payout/collection restrictions.

Therefore, the current evidence supports retroactive application to project policy and work products, but does not support automatic mutation of historical financial facts. This document does not assume that historic buyers can be charged, merchants/referrers debited, reserves released, or balances clawed back.

## 5. Architecture invariants

1. All new fulfillment allocations use the current 250bp gross-sale rate and 50/20/20/10 split.
2. Historical rate and split versions remain immutable facts.
3. Deprecated arithmetic helpers remain historical-only until repository-wide caller and test compatibility review justifies removal.
4. No migration may relabel a historical allocation as v2 without a separately approved financial adjustment model.
5. Read-only retroactive analysis is not a settlement or compensation command.
6. Rate version, split version and TAHAWY rule version remain distinct versioned facts.
7. New execution or reconciliation writers must preserve currency precision and release provenance; current release-lineage gaps remain separate blockers.

## 6. Evidence limits and status

This is a focused source review of the active fulfillment call site, helper modules, migrations 0151/0171 and selected tests. It is not a complete repository-wide call graph for deprecated helper symbols, a complete scan of all test fixtures, a production D1 data audit, or proof that CI has passed. No runtime, schema, migration, order, allocation or ledger data was changed. No tests were run in this session.
