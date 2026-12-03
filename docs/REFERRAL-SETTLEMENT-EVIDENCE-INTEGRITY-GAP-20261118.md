> **DATED V2 EVIDENCE AUDIT — NOT CURRENT POLICY AUTHORITY (2026-11-27).** This file records V2/V3 evidence-integrity findings. New-policy referral allocation uses independent V4 pools and the current canonical policy at [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). Keep this audit for implementation lineage and replay constraints only.

# SWENETR — Referral Settlement Evidence Integrity Gap
**Review date:** 2026-11-18  
**Reviewed branch:** `fix/commission-reserve-terminal-states`  
**Reviewed HEAD:** `77fef15c0d514c3cd1bf976271a703e4d55c6ff4`  
**Classification:** SOURCE-OBSERVED / IMPLEMENTATION GATE / NOT TESTED

## Finding

The active V2 settlement preview reconstructs vertical merchant/customer ancestry from the current `referral_tree_edges` rows when the owner requests a preview, materialization, replay, or audit. In `loadReferralSettlementPreviewEvidence`, the V2 branch calls `loadVerifiedReferralV3RoleAncestry` for both transaction principals. The loader checks the current edge status, immutable role-at-creation fields, current account roles, path completeness, duplicates and cycles, but it does not load an order-bound V2 ancestry snapshot captured at fulfillment.

The existing immutable table `commission_referral_v3_evidence_snapshots` is not a V2 substitute: migration 0166 explicitly scopes it to the V3 policy version and requires a V3 enrollment. V2 preview does not read that table. The horizontal route is different: its journey/path digest and fulfillment-time eligibility decisions are persisted and revalidated by the horizontal evidence loader.

## Why this matters

A referral edge's parent/child identities, rule version, creation timestamp and role-at-creation snapshots are protected, but the inspected migrations do not make the `referral_tree_edges.status` field immutable while it is `held` or `verified`. Migrations 0087 and 0088 make only already-`reversed` and already-`rejected` statuses terminal. The V2 role loader accepts only current `verified` edges.

Consequently, an edge that was `held` at order fulfillment and is reviewed to `verified` before the first V2 settlement preview can enter the newly reconstructed beneficiary path. The preview has no fulfillment-time V2 snapshot against which to reject that change. This is a potential time-of-check/time-of-use attribution drift; it is not evidence that a production row has been altered or that a payout occurred.

The current replay/read-back verifier does compare a rebuilt materialization with persisted destinations, so a change after an initial settlement should be detected as a mismatch. That protection does not solve the first-settlement case: the first materialization can be built from a later graph state.

## Existing protections confirmed

- Order and allocation distribution-policy versions are compared and migration 0247 protects their immutable relationship.
- V2 dispatch uses separate merchant-role and customer-role ancestry loaders; legacy V1 continues to use its historical customer-only loader.
- Role-at-creation values are required for new edges and are immutable under migration 0165. Current role mismatch fails closed.
- The role-bound loader rejects non-verified, duplicate, malformed, cyclic, incomplete and over-budget ancestry.
- Horizontal route evidence is tied to the fulfilled order/allocation and immutable journey snapshot; eligibility decisions are persisted and append-only.
- Settlement replay and owner audit rebuild and compare the complete expected destination materialization before aggregate reserve reconciliation.

## Required architecture correction

1. Add a general immutable, order/allocation-bound vertical ancestry evidence snapshot for the existing V2 lifecycle, captured in the same atomic fulfillment write-set that transitions the order to `fulfilled`. It must contain both merchant and customer paths, including authoritative absence, edge IDs, beneficiary IDs, role-at-creation facts, rule versions, canonical evidence material and a digest.
2. Bind that snapshot to the exact order, allocation, executing merchant, customer, tree-weighting rule version and distribution-policy version with database constraints/triggers. Do not reuse the V3-only table or label a V2 record as V3.
3. Make V2 preview, first materialization, committed replay and owner audit consume and verify that persisted snapshot. They must not reconstruct a new recipient path from current referral edges.
4. Preserve fail-closed semantics: an absent snapshot, unverified ancestry, incomplete path, digest mismatch, principal overlap or policy mismatch blocks V2 materialization. Do not infer or backfill a historical fulfillment-time snapshot from today's graph.
5. Keep V1 historical replay byte-stable and separate. Do not rewrite historical order/allocation versions, financial rows, reserve balances or prior destination records.
6. Add populated SQLite/D1 tests for held-at-fulfillment then verified-before-preview, edge/status mutation after materialization, role changes, verified absence, duplicate/cyclic edges, both vertical paths and the full API preview → materialize → replay → owner-audit lifecycle.

## Scope and non-actions

No source code, migration, order, allocation, reward, settlement, reserve, balance, payout, feature flag or production setting was changed in this review. No test suite or D1 operation was run. V3 remains disabled and is not proposed for activation. This is an evidence-integrity gate for the existing V2 lifecycle, not approval to change commission percentages or historical policy.

## Additional fulfillment-preflight mismatch

The same trace found a second, directly related mismatch in `loadOrderReferralChannelAvailability`: it maps the pre-fulfillment journey state `order_pending` to an order status of `pending`, then passes that value to `loadVerifiedReferralV3RoleAncestry`. The caller invokes this helper while `updateOrderStatus` is fulfilling an order whose persisted order status is `accepted`; the helper's own role-loader query requires an exact order-status match. Therefore the V2 role-bound ancestry preflight is returned as unverified at that point, even when the role-bound edges themselves are valid. The stockout journey session status `order_pending` must not be confused with the order status `accepted`.

The preflight query mismatch has been corrected: `loadOrderReferralChannelAvailability` now maps `order_pending` to the actual order status `accepted`. The API source-contract regression in `tests/commerce-security.test.ts` asserts that mapping and both role-loader calls. Commits: `14407ab` and `cc361e1`.

The immutable snapshot requirement remains open. The query correction must not be treated as a substitute for capturing both validated vertical paths in the same fulfillment batch, or as permission for settlement to rebuild a later recipient set.


## Implementation update — 2026-11-18

The V2 vertical snapshot correction is now coded on the working branch:

- Migration 0248 creates a dedicated `commission_referral_v2_vertical_evidence_snapshots` table. It is separate from the V3-only evidence table, binds the snapshot to the exact fulfilled order/allocation, merchant/customer principals, tree rule and V2 distribution policy, and rejects update/delete.
- `referral-v2-vertical-evidence.ts` builds a canonical, SHA-256-bound insert plan from the two accepted-order role preflights and loads/verifies that exact snapshot later.
- The standard V2 fulfillment branch appends the snapshot insert and a role-ancestry batch recheck to the same D1 batch as the order fulfillment transition.
- V2 settlement preview now reads the persisted snapshot and fails closed if it is absent, duplicated, incorrectly bound, non-canonical or has a digest mismatch. It no longer rebuilds the V2 recipient paths from live referral edges.
- V1 remains on its historical customer-only loader. The opt-in V3 flow and its separate table were not changed or enabled.

Implementation commits: `b3e3e51`, `ef5d597`, `1a6d60d`, `511dc33`, `3b93ea5`, `6163bff`, `4039958`, `e32c1b0`.

**Not yet proven:** no local Bun tests, migration execution against populated SQLite/D1, or authenticated API end-to-end lifecycle test has run. The critical race regression (edge held at fulfillment, verified later) and post-materialization mutation must still be tested on a populated database. CI must pass on the exact final HEAD before acceptance.

**Historical safety:** no snapshot is synthesized for old fulfilled V2 orders from current graph state. Such rows have no fulfillment-time snapshot and are intentionally rejected by the new V2 preview until a separately approved evidence-resolution path exists. No historical financial or order data was modified.


### Follow-up validation hardening

The snapshot is now captured for every standard V2 fulfillment, including zero-rounded referral pools. Both capture and load validate unique edge/beneficiary IDs, continuous root-to-leaf edge linkage, role-at-creation facts and exact equality between every edge's rule version and the order's tree-weighting rule. The migration also checks the serialized edge role/rule facts. The separately enrolled V3 preview branch remains separate.

A minimal SQLite/JSON1 fixture accepted the migration's table/trigger structure, a valid authoritative-absence insert, and update/delete rejection. This is only a focused SQL fixture check, not application migration execution against the full project schema.

Additional hardening commits: `011cb90`, `7d90b64`, `92135cc`, `282b091`, `590074d`, `ca457c1`, `f948d4f`, `53deb6d`, `326ebf8`.

Remaining validation gate: run the Bun tests, apply migration 0248 to the project's populated SQLite/D1 test schema, and exercise held-at-fulfillment → verified-after-fulfillment plus post-materialization graph mutation through the authenticated API preview/materialize/replay/audit lifecycle. No successful test or CI result is claimed.


### Rule-version namespace correction

The edge-creation provenance field `referral_tree_edges.rule_version` is distinct from the order's `referral_tree_rule_version`, which selects the weighting algorithm. The snapshot preserves and validates the edge provenance list against its edge facts, while binding the weighting rule separately in its header and row. An initial equality check between these distinct namespaces was removed after reviewing migration 0066 and the weighting module. No historical edge or order rule was changed.

Correction commits: `fcebb19`, `caeee43`, `cd9f40f`, `97f766f`, `02dc076`.


A full-chain Bun SQLite migration test has also been added. It applies the ordered project migrations, verifies the V2 snapshot table and insert/update/delete guards, and asserts that migration 0248 leaves the new table empty. It is authored but not yet executed. Commits: `5d248a0`, `902d3b7`, `02f203e`, `8655eee`, `b833c9a`.


The V2 snapshot validator also rejects cyclic identity chains, not merely malformed individual edges. A regression test covers a cycle with otherwise valid edge facts. Commits: `33f0d22`, `74e0643`, `f7eb19f`, `ea6e3df`. The test remains unexecuted.


### Exact-HEAD CI gate

At reviewed HEAD `a264c875dd72d4cd27b2c073ab2b9e41a2039c44`, CircleCI verify reports failure. The connected status endpoint does not expose the failing step or job log; GitHub Actions and GitHub check-runs provide no alternative run details. The cause is unknown and is not assigned to migration 0248 or the new tests without evidence. Bun is not installed in the current execution environment. The code remains unaccepted until the CircleCI failure is inspected or an exact-HEAD run passes.


## Exact-head verification update — 2026-11-21

The earlier exact-head failure/pending statements above are historical checkpoints and are superseded for repository test execution by the later active-branch code/test head:

- Exact code/test head: `507fc63f6e55cbdcd3cbac9e4feed1d060493452`.
- CircleCI `ci/circleci: verify = success`: https://app.circleci.com/workflow/97ac66a6-f769-46e4-b0f5-8d1286f61bdc/job/bacaaf2d-e15f-4abe-b23e-3540a8a805b3
- The exact head contains migration `0248_referral_v2_vertical_fulfillment_evidence.sql` and `tests/referral-v2-vertical-evidence.test.ts`. The full `bun run test` suite includes the 20 V2 vertical evidence tests, including full-chain migration 0248 application, append-only guards, digest binding, role/path checks, verified-absence semantics, cycle rejection, and replay binding.
- The same verify job runs the local Wrangler D1 migration smoke suite. This is local emulator evidence only; it is not hosted D1 or production database acceptance.
- The HTTP-RPC harness at that head exercises the opt-in V3 fulfillment/settlement branch and stockout journey path, but does not contain the dedicated V2 vertical-snapshot API lifecycle. Therefore the authenticated V2 fulfillment → owner preview → materialize → replay → audit lifecycle remains a separate integration test gate.
- Hosted D1 concurrent-writer/isolation, post-materialization graph mutation through the authenticated V2 API, and deployed Worker configuration remain unverified. V3 remains opt-in and non-live; no reserve release, payout, collection, or production deployment is authorized.

**Updated status:** MIGRATION / UNIT-LEVEL EVIDENCE TESTS CI-VERIFIED; AUTHENTICATED V2 API LIFECYCLE AND HOSTED D1 ACCEPTANCE STILL OPEN.
