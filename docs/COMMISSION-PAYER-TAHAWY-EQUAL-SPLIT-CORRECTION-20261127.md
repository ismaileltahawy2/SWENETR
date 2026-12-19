> **Owner confirmation and integration status — 2026-11-28:** The owner explicitly selected the shared-payer option: 1.25% of gross sale value is borne by the buyer and 1.25% by the seller (2.50% total). The exact equal payer amounts are represented in TAHAWY using integer arithmetic (1 currency minor unit = 100,000,000 TAHAWY; each payer receives gross minor units × 1,250,000 TAHAWY). The current PR #213 branch wires this snapshot through same-order gate activation, migration 0305 database guards, fulfillment persistence, and immutable order snapshot fields. The integer currency-minor projection deterministically assigns an indivisible minor-unit rounding remainder to the buyer (ceil/floor); this does not alter the exact equal TAHAWY payer split. The historical checkpoints below that describe this primitive as unintegrated or say the order/migration/vault boundaries still require migration are superseded by the current branch integration. Existing historical v4 buyer-paid-full-2.50% snapshots remain immutable. Final source review and exact-head verification remain pending; do not claim full acceptance or enable collection, payout, settlement, reserve release, production migration, deployment, or public release.

> **Current launch-gate amendment — 2026-11-28:** The equal 1.25% buyer / 1.25% seller TAHAWY payer split remains the current rule when the protected commission launch gate is ON. It is not written or previewed while the gate is OFF: ordinary order creation retains only commercial/currency snapshots, `commission_basis_minor` and all commission/TAHAWY snapshot fields stay NULL, and snapshotless orders cannot be fulfilled. The controlling gate contract is [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md).

# Equal commission payer split in TAHAWY — 2026-11-27

## Approved rule

The ordinary-sale commission remains 2.5% of merchant gross. Payer responsibility is exactly 1.25% buyer and 1.25% seller. Compute each payer share independently in TAHAWY precision:

- 1 currency minor unit = 100,000,000 TAHAWY.
- 1.25% of gross minor units = gross minor units × 1,250,000 TAHAWY.
- Buyer and seller TAHAWY shares are equal.
- The two shares conserve the exact 2.5% commission in TAHAWY.
- Do not round the 2.5% commission to an integer minor unit before splitting it.
- Exact payer responsibility is equal in TAHAWY. Where integer currency-minor payer fields are projected, the canonical v5 rule uses deterministic ceil/floor apportionment (buyer receives ceil, seller receives floor) so the two stored minor-unit shares conserve `commissionMinor`. This rounded minor-unit projection is not the exact payer split; the equal TAHAWY snapshot remains the precision record.
- Only a genuinely unallocatable fractional TAHAWY remainder may be represented as Budget Surplus dust.

## Integer-minor projection versus exact payer split

For gross = 1,000 currency minor units, 2.5% is 25 minor units. The canonical integer-minor projection assigns 13 minor units to the buyer and 12 to the seller because a 25-unit amount cannot be divided into equal whole-minor shares. This is the deterministic payable/net projection, not the exact economic payer split. The exact equal 1.25% / 1.25% responsibility is preserved separately in TAHAWY:

The exact TAHAWY calculation is:

- Buyer: 1,250,000,000 TAHAWY.
- Seller: 1,250,000,000 TAHAWY.
- Total: 2,500,000,000 TAHAWY.
- Budget Surplus payer-split remainder: zero.

## Code checkpoint

Added a pure precision primitive in `src/lib/commerce/commission-payer-tahawy.ts` and focused tests in `tests/commission-payer-tahawy.test.ts`.

**Not integrated yet:** the existing order snapshot, migrations 0278/0279, pending-vault schema and payload, canonical payer journal projection, customer/merchant order read models, idempotency replay, and partial-cancellation snapshots still use integer minor-unit payer fields. They must be migrated together under a new immutable payer-rule version. Historical v4 snapshots remain unchanged.

## Acceptance gates

1. Add versioned TAHAWY payer fields to immutable order snapshots and database insert/update/fulfillment guards.
2. Carry exact payer TAHAWY values through pending-vault payload, idempotency digest, and canonical ledger source hashes.
3. Ensure buyer payable and seller net projections do not imply a rounded payer allocation that contradicts the TAHAWY shares.
4. Update replay, concurrency, cancellation, refund and reversal contracts without rewriting original snapshots.
5. Add populated SQLite/D1 migration tests and run the focused Bun suite plus full executable verification.
6. Keep all collection, payout, settlement, reserve release and deployment gates closed until separately approved.

No live migration, payment, collection, payout, settlement, or deployment is authorized by this document.


## Additional domain checkpoint — immutable line snapshot and partial cancellation

Added:
- `snapshotCommissionPayerTahawyOrderLine`: creates a serializable, versioned order-line snapshot carrying currency code, minor-unit precision, currency-definition version, gross minor units, total commission TAHAWY, equal buyer/seller TAHAWY shares and a zero payer-split remainder for the approved 2.5% rule.
- `reviseCommissionPayerTahawyOrderLine`: derives the remaining line and cancellation deltas without mutating the original snapshot; it reconstructs the original deterministically and checks gross, commission and each payer's exact TAHAWY conservation.
- Focused tests cover a 25-minor-unit rounded commission, immutable snapshot tampering and partial cancellation.

A dedicated GitHub Actions workflow now runs only this focused test file on changes to the primitive/test/dependency lock. This is a verification path, not a substitute for the full project suite.

**Still not wired into production order placement or persistence:** `order.functions.ts`, `commission-engine.ts`, migrations 0278/0279, pending-vault payload and columns, canonical journal rows, fulfillment guards, idempotency replay, customer/merchant read models and cancellation APIs still use the existing integer-minor v5 payer fields. The new version is not active for orders until all those boundaries are changed together. No existing v4/v5 snapshot is rewritten.


## Production-boundary audit — blockers confirmed from source

The integration cannot safely be implemented by changing only the order snapshot helper or by adding TAHAWY columns:

1. `src/lib/api/order.functions.ts` currently imports `snapshotCommissionOrderLine` from `commission-engine.ts` and persists the v5 integer-minor payer fields on new orders.
2. `migrations/0278_shared_commission_payer_split.sql` requires payer rule `commission-payer-v2-shared-125bp`, calculates buyer share with ceiling and seller share with floor, and derives buyer payable/seller net from those integer minor-unit values.
3. `migrations/0295_automatic_partial_order_cancellation.sql` repeats the same integer split logic in the append-only adjustment trigger and the pending-vault insert guard. It also requires adjustment conservation against the original integer payer fields.
4. `migrations/0279_commission_pending_vault_and_gate_independent_snapshots.sql` stores integer buyer/seller shares and enforces equality with the order snapshot and JSON payload.
5. `src/lib/commerce/commission-pending-vault-writer.ts` accepts integer payer amounts and builds the pending vault insert around the v5 schema. It does not currently persist the new equal TAHAWY payer snapshot.
6. `src/lib/commerce/commission-pending-tahawy-ledger-writer.ts` records destination entitlements in TAHAWY, but that is a separate allocation stage; it does not prove the payer split is present in the order or pending-vault source snapshot.

### Required migration/integration sequence

- Introduce a new, explicit payer-rule version; do not reinterpret `commission-payer-v2-shared-125bp` or mutate v4/v5 snapshots.
- Add canonical TEXT TAHAWY payer-share snapshot fields and their rule version to both `orders` and `commission_pending_vault`, with insert guards that recompute from immutable gross/currency snapshots and verify exact equality and conservation.
- Extend the append-only quantity-adjustment record with original, remaining and cancelled buyer/seller TAHAWY values; update the 0295-derived guard in a new forward-only migration, preserving all old adjustment rows.
- Extend the pending-vault payload schema/hash and writer, order placement/idempotency replay, fulfillment guard, cancellation API and customer/merchant read models as one versioned contract.
- Explicitly separate display/settlement minor-unit projections from exact TAHAWY payer entitlements. Never use a rounded integer projection to overwrite the exact equal payer shares, and never route a whole minor-unit remainder to Budget Surplus.
- Add migration-level tests for v4/v5 compatibility, v6 exact shares, vault source matching, partial-cancellation conservation, replay and tamper rejection before activating the new rule for any order.

No production integration or migration was applied in this checkpoint. The correct next implementation is a coordinated new snapshot version and forward-only schema/guard migration, not a local replacement of the current integer split formula.

## Implementation update — order and pending-vault source snapshots

The following integration code has now been added on the PR branch, pending exact-head execution:

- New forward-only migration `0296_exact_tahawy_payer_order_snapshots.sql` adds nullable exact payer TAHAWY fields, version, canonical JSON snapshot and SHA-256 to `orders`. New idempotent order inserts require the v3 equal-split snapshot; existing rows are not backfilled. Snapshot fields are immutable after insertion.
- `src/lib/api/order.functions.ts` now builds the exact TAHAWY snapshot from the merchant gross line before the inventory/order batch, persists the dedicated fields, and verifies the JSON/hash on newly created, prior-idempotent and concurrent-replay paths. The existing v5 integer-minor fields remain compatibility/display projections and are not the authoritative exact payer amounts.
- The same migration adds separate payer-snapshot fields to `commission_pending_vault`; these are deliberately distinct from the vault's existing destination-allocation `commission_tahawy` amount.
- `src/lib/commerce/commission-pending-vault-writer.ts` now writes and validates those payer fields. `src/lib/api/order-fulfillment.functions.ts` revalidates the order snapshot, includes it in the hashed vault payload, persists it to the vault and checks it on fulfilled-order replay.
- A temporary fail-closed guard blocks fulfillment of a v3 payer-snapshot order after any partial quantity cancellation until the append-only adjustment rows carry the exact TAHAWY original/remaining/delta amounts. This avoids silently using the legacy integer-minor cancellation path.

### Remaining integration blockers

- Partial-cancellation API and `order_quantity_adjustments` schema/guards still need exact TAHAWY original, previous-remaining, current-remaining and cancelled deltas. The temporary fulfillment guard must remain until this is completed and tested.
- The canonical commission journal, payer read models, reversals/refunds and any amount display/settlement projection still need an explicit v3 source contract. No rounded integer-minor field may replace the exact payer shares.
- The focused tests now include source-contract checks for order creation, migration immutability, pending-vault matching and fulfillment replay. Exact-head Termux execution and a full typecheck/migration test remain pending.

This is code integration in the repository branch, not production activation. No migration was applied to a live database; no collection, payout, settlement, reserve release or deployment occurred.
## Implementation update 2 — append-only cancellation and effective vault amounts

The initial temporary fulfillment block has been removed after wiring exact payer deltas through the append-only quantity-adjustment path:

- Forward-only migration `0297_exact_tahawy_partial_cancellation.sql` adds original, previous-remaining, current-remaining, per-adjustment cancelled and cumulative cancelled TAHAWY payer fields to `order_quantity_adjustments`. Existing rows remain unchanged. The new insert guard ties each v3 adjustment to the immutable order snapshot and the previous adjustment's remaining snapshot.
- `src/lib/api/order-partial-cancellation.functions.ts` reconstructs the immutable original TAHAWY payer snapshot, derives the previous and next remaining snapshots, calculates the exact buyer/seller cancellation delta in BigInt, checks conservation, hashes the expanded evidence and inserts all 16 payer fields in the same atomic batch as the existing inventory and order-event changes.
- `src/lib/api/order-fulfillment.functions.ts` now reconstructs and verifies every append-only payer adjustment in sequence. It derives the effective remaining payer snapshot without changing the original order snapshot, includes original and effective snapshots in the vault payload, and validates both on fulfilled-order replay.
- The pending vault now stores the original payer snapshot separately from the effective remaining payer snapshot. Its guard matches the original snapshot to the order, checks the effective snapshot against the remaining gross/currency envelope, and requires the effective payer total to equal the destination commission total.
- The focused suite now contains source-contract checks for order placement/replay, migration immutability, pending-vault original/effective snapshots, partial-cancellation deltas and fulfillment replay.

### Remaining blockers

- Canonical payer journal source rows, customer/merchant read models, refunds/reversals and display/settlement projection boundaries still require the v3 exact TAHAWY contract. The integer-minor v5 fields remain legacy compatibility projections and must not become the authoritative payer entitlement.
- The new migrations have not been applied to a live database. Exact-head focused tests, TypeScript typecheck, full Bun suite and populated SQLite/D1 migration acceptance are queued or pending; no success is claimed until their outputs are inspected.
- The PR remains Draft/open/unmerged. No collection, payout, settlement, reserve release, migration against live D1 or deployment was performed.
## Implementation update 3 — canonical journal and buyer/merchant read models

The payer snapshot now reaches the existing canonical commission journal and both transaction-principal read models:

- Migration 0296 creates exact TAHAWY commission-hold, buyer-payer and seller-payer memo entries in the existing `commission_ledger_entries` table. It replaces the prior vault-capture trigger so v3 orders do not create rounded integer-minor buyer/seller payer entitlement rows; legacy rules retain their historical currency-minor journal entries. No parallel payer ledger is created.
- The existing owner commission-ledger audit read model already exposes `unit_domain` and `amount_tahawy`, so it can display these exact canonical entries without a separate journal reader.
- `src/lib/api/customer-orders.functions.ts` now returns exact remaining buyer/seller payer amounts from the immutable order snapshot or latest verified adjustment row, suppresses v3 integer-minor payer projections, and derives buyer payable / seller net in TAHAWY using BigInt.
- `src/lib/api/merchant-dashboard.functions.ts` now returns exact remaining seller commission and seller net for v3 orders while hiding rounded minor-unit payer projections. Both customer account and merchant dashboard render the exact amounts using the immutable currency precision plus TAHAWY's eight additional decimal places.
- Added tests for exact TAHAWY formatting, customer and merchant read-model boundaries, and canonical journal capture/suppression of rounded v3 payer rows.

### Remaining blockers

- Reversal/refund and post-fulfillment correction pathways still need an explicit v3 TAHAWY journal reversal contract before any such workflow is enabled. No cash collection, payout, reserve release or settlement is implemented by these payer memo entries.
- Exact-head focused tests, TypeScript typecheck, full Bun suite and populated SQLite/D1 migration acceptance remain pending. Migration 0296/0297 have not been applied to any live database.
- The PR remains Draft/open/unmerged. No merge, deployment or public activation occurred.

## Implementation update 4 — read-model validation and expanded verification

- Customer and merchant read-model projections now validate canonical unsigned decimal TAHAWY strings before calling BigInt. They fail closed instead of allowing malformed persisted text to throw through the request handler.
- Both projections independently check equal buyer/seller shares, total commission conservation, and that the seller share does not exceed the remaining gross before deriving payer payable/net values.
- Added `tests/commission-payer-tahawy-integration.test.ts` to cover migration 0296/0297 contracts, immutable order snapshots, pending-vault mirroring, canonical journal capture, cancellation integration, order placement and vault writer contracts.
- Expanded `.github/workflows/commission-payer-tahawy-focused.yml` to include payer helper, integration contract, exact TAHAWY formatter, customer history, and merchant dashboard tests, and to trigger on the affected production source and migration paths.
- Latest branch head: `6581032643f7d68a2c984a432c40c3aee912a9c3`.
- GitHub push runs 45927283296 and 45927283281 failed within seconds; GitHub returned no job step summaries and the job-log download returned BlobNotFound. The cause is unknown. Do not treat this as a test assertion failure or as evidence that the code passed.
- Termux tasks #178, #179, and #180 are pinned to the latest exact head for isolated payer tests, typecheck, and the full Bun suite respectively. They remain pending runner execution.

### Outstanding integrity and release gates

- The app-level partial-cancellation service calculates and checks exact TAHAWY conservation before writing, while migration 0297 independently checks field completeness, canonical decimal representation, snapshot linkage, and equal buyer/seller amounts. Further database-level arithmetic conservation checks remain a hardening item; do not treat application checks as a replacement for database acceptance.
- Reversal/refund and post-fulfillment correction pathways still need an explicit v3 TAHAWY journal reversal contract.
- No populated SQLite/D1 migration acceptance has been recorded. Migrations 0296/0297 remain unapplied to any live database.
- PR #169 remains Draft/open/unmerged. No collection, payout, settlement, reserve release, or deployment is authorized or performed.


## Implementation update 5 — SQLite exact-arithmetic guards

- Added forward-only migration `0298_exact_tahawy_database_arithmetic_guards.sql`.
- New v3 order inserts are now checked in SQLite against the exact formula `gross_minor × 1,250,000` for each payer. The total must equal twice the equal payer share and the payer-split Budget Surplus remainder must be zero.
- Pending-vault effective payer values are checked independently for equality and exact total conservation.
- Each persisted partial-cancellation snapshot (original, previous remaining, new remaining, per-adjustment cancelled, cumulative cancelled) is checked so its total equals the sum of the two equal payer shares.
- Monetary TAHAWY strings are processed digit-by-digit using recursive SQLite CTEs. The migration deliberately avoids CAST of TAHAWY amounts to INTEGER or REAL, so large exact amounts are not rounded or overflowed by SQLite numeric coercion.
- Added `tests/commission-payer-tahawy-sqlite.test.ts`, which executes migration 0298 against in-memory SQLite tables and attempts valid and deliberately tampered inserts, including a gross amount at the JavaScript safe-integer boundary.
- Updated the focused GitHub Actions workflow to run the new SQLite test and trigger on migration 0298 changes.

**Verification remains pending:** these files have been committed but have not yet been executed by Termux or GitHub Actions. This is executable migration-0298 trigger coverage against a minimal SQLite schema; it is not yet a full replay of migrations 0296–0298 against a populated D1-compatible production schema. Migration 0298 has not been applied to any live database.


## Implementation update 6 — sequential cancellation conservation

- Added forward-only migration `0299_exact_tahawy_cancellation_conservation.sql`.
- The new database trigger checks, using decimal-string digit arithmetic only, that each adjustment's previous remaining buyer share equals the new remaining share plus that adjustment's cancelled delta.
- It also checks that the immutable original buyer share equals the new remaining share plus cumulative cancelled share, and that cumulative cancelled share equals the prior adjustment's cumulative amount plus the current delta.
- The trigger relies on migration 0297's exact prior-sequence linkage and migration 0298's equality/total checks; it does not cast TAHAWY monetary strings to SQLite INTEGER or REAL.
- Extended the in-memory SQLite test to execute migrations 0298 and 0299 together and exercise a two-adjustment sequence plus tampered delta, cumulative, and previous-balance cases. This remains a focused trigger test using a minimal schema, not a full replay of 0295–0299 against the complete application schema or a populated D1 database.
- Added 0299 to the focused GitHub Actions path filters and migration contract test.
- **Verification pending:** no claim is made that the updated SQLite test, TypeScript check, or full suite has passed. The migrations remain unapplied to any live database. PR #169 remains Draft/open/unmerged; no deployment or financial activation occurred.


## Verification defect correction — migration 0279 parser failure

- The Termux full-suite result for commit `2ec3beb969d7408658842b4c44b3e8e5801ea78f` exposed a SQLite parser failure while applying migration 0279: `near "BEGIN": syntax error`.
- Inspection isolated a missing closing parenthesis in the `trg_orders_buyer_commission_snapshot_insert_guard` WHEN expression. Corrected the expression terminator in migration 0279 so fresh test databases can parse and install the trigger.
- This is a syntax-only correction to the migration source; it does not alter commission policy, stored values, or existing rows. The migration has not been applied to a live database in this project.
- The complete Bun suite must be rerun at the corrected exact head to establish whether this resolves the reported failure and reveal any subsequent blockers. No test pass is claimed yet.


- Expanded the focused workflow and Termux `payer-tahawy-focused` allowlist to include `tests/tahawy-aggregation-book.test.ts`, the existing SQLite migration application regression that encountered 0279. The workflow now also watches migration 0279. This ensures the parser defect is exercised in the focused task rather than only in the full suite.


## TypeScript compiler defect follow-up — 2026-11-27

A Termux typecheck on the earlier exact head `d0db107edc1b7deff164e9e85b418ee2bd5342ad` returned exit code 2. The reported defects were in fulfillment evidence narrowing, the V4 evidence row type, destination-plan return typing, registration-tree version compatibility, TAHAWY referral allocator naming, V4 referral line discriminant typing, and the account TAHAWY status fallback.

Corrective source changes were committed:
- `1624ddc5426eadfba9ac854d3f5ebc22771ae0a9`: narrow the persisted route path digest input, explicitly require the V1 registration-tree policy before V4 pending-plan persistence, use the exported destination planner return type, and include the selected source fulfillment evidence digest in the row type.
- `5cb8d207c5905aef4824783e30e51b096d3e4382`: call the imported exact TAHAWY registration-referral adapter rather than the nonexistent minor-unit function.
- `b38f14df847eac48ede8eb343580817196d7aaea`: narrow V4 referral mechanism lines to the vertical/horizontal subset before canonical comparison.
- `1bd2b461e62fe520591449bd9b951901264d1b0d`: align the account page's TAHAWY failure fallback with its declared status union.

The fixes are source changes only. A fresh Termux typecheck, focused TAHAWY/SQLite suite, and full Bun suite have been queued against exact head `1bd2b461e62fe520591449bd9b951901264d1b0d` in Issues #183, #178, and #182 respectively. **No verification result is claimed until the runner posts the exact-head outputs.**


## Decimal-width conservation correction — 2026-11-27

A further static review of migration 0299 found that its digit-wise decimal addition indexed both operands from the left. That is incorrect when the operands have different string lengths (for example, `9 + 91`); the existing equal-width test examples did not expose it.

Corrected all three recursive addition equations to align operands from the least-significant (rightmost) digit, padding the shorter operand on the left. Added a SQLite regression case with unequal digit widths (`9 + 91 = 100`) while retaining the sequential cancellation and tamper cases.

Commits:
- `ccbca2abfd05c8efaae398d55c168f13f01cb3ec` — right-aligned decimal addition in migration 0299.
- `7de9c459e091a47d9f6ecc0a2c400228a1e4a679` — unequal-width SQLite regression.

The focused migration test and full Bun suite must execute against the resulting exact head before this correction is considered verified. No live migration was applied.


## Pending-vault gross binding — 2026-11-27

A further database-boundary audit found that migration 0298 verified the pending vault's effective buyer/seller equality and total conservation, but did not independently prove that the effective payer share equals 1.25% of the vault's remaining `gross_minor`. Application code derives the snapshot from the order/cancellation chain, but the SQL guard must enforce the same invariant.

Migration 0298 now verifies the exact decimal-text equation `effective buyer TAHAWY = gross_minor × 1,250,000` before accepting a v3 pending-vault row. The SQLite fixture now includes `gross_minor` and tests both a valid gross/share pair and a mismatched gross.

Commits:
- `5c3b2112fb8a13a5f6db6975e7bdce0967aaa5b9` — pending-vault gross-to-payer formula guard.
- `6f5c0bc06af56f1f45466431be4f19b3622d5fcd` — SQLite regression for the pending-vault gross binding.

The exact-head focused SQLite test, typecheck, and full Bun suite remain pending. This is a source-level guard addition; no live migration has been applied.


The source-contract integration suite was also extended to assert the 0298 order/vault gross arithmetic guards and the 0299 right-aligned decimal-conservation equations. The executable SQLite regression remains the primary behavior check; the source assertions prevent accidental removal of the SQL contract.


## CircleCI verification gate restored — 2026-11-27

The prior `.circleci/config.yml` explicitly replaced the full Bun test suite with a JSON skip marker and no-op commands for local D1 migration, interrupted-migration rollback, and D1 backup/restore. On the selected Cloudflare/ledger branches it built the Worker but explicitly skipped Worker runtime tests. These steps were not evidence of passing tests.

Restored executable verification steps:
- `bun run test` — full Bun test suite.
- `bun run test:d1:local` — full local Wrangler D1 migration application, idempotent re-application, migration-ledger parity, foreign-key checks, schema and trigger-body assertions.
- `bun run test:d1:interrupted` — disposable local D1 interrupted-migration rollback and corrected forward retry.
- `bun run test:d1:backup-restore` — isolated local D1 export/import restoration, exact text-value preservation, schema object/trigger preservation, and integrity checks.
- On every branch, without a branch skip: `bun run build:cloudflare`, `bun run check:server-transport`, `bun run test:http-rpc-security`, and `bun run test:currency-precision-runtime`.

The D1 rehearsal scripts are pinned to Wrangler local mode, use synthetic test database names/placeholder IDs and temporary persistence, and reject remote/preview flags. No production D1 database is targeted by these CI steps.

CircleCI will report an actual failing command as failed; there is no success marker for a skipped suite. The CI config has been committed, but this change itself does not prove the jobs passed. The PR must remain unverified for these gates until CircleCI executes the new head and reports successful results.


The verification steps use CircleCI `when: always` after dependency installation so a preceding lint/typecheck/test failure does not silently prevent the remaining independent test groups from executing. The Worker suite is now unconditional; the former branch filter and its green diagnostic-only skip artifact were removed. The production build remains a separate final gate.

## Exact-head D1 migration acceptance — 2026-11-27

The local D1 migration smoke harness previously verified the replayed schema through migration 0269, while the new exact payer persistence and cancellation guards were introduced in migrations 0296–0299. The harness now inspects the effective local D1 schema after full migration replay and asserts:

- All exact payer snapshot columns on `orders` and `commission_pending_vault`.
- All original, remaining, adjustment-delta, and cumulative payer fields on `order_quantity_adjustments`.
- The effective trigger family from migrations 0296–0299.
- Order-to-pending-vault snapshot binding, including exact snapshot digest and zero Budget Surplus payer remainder.
- Exact `gross_minor × 1,250,000` arithmetic, equal buyer/seller shares, and total conservation.
- Sequential partial-cancellation arithmetic and decimal-string conservation.
- Legacy currency-minor payer journal rows remain excluded for v3 TAHAWY payer snapshots while exact payer memo rows use the existing canonical commission journal.

These assertions run only against the test-only local Wrangler D1 database configured with the all-zero local placeholder ID. They do not apply migrations to remote, preview, or production D1.

Exact commit: `716d003318df678b6304074ae2761ae55957e540`.

GitHub reports `ci/circleci: verify = success` for this exact commit. The CircleCI status is visible, but its individual job-step logs were not independently accessible in the connected view. The focused Termux payer/SQLite suite, full Bun suite, and TypeScript check remain separate exact-head verification tasks; no success is assumed until their runner results are published.


## Exact-head integration and verification result — 2026-11-27

This section supersedes earlier checkpoint statements in this document that described the TAHAWY payer split as not yet integrated or its focused tests as unexecuted.

On exact branch head `76e6eecceb1507714ac61c179de111f51593ebeb`, the implementation now includes:
- New order creation and idempotent/concurrent replay verification of the immutable exact TAHAWY payer snapshot.
- Forward-only migrations 0296–0299 for order and pending-vault payer snapshots, canonical journal memo projections, append-only partial-cancellation deltas, exact gross-to-payer arithmetic and sequential decimal-string conservation.
- Pending-vault original/effective payer snapshots and fulfillment/replay validation.
- Customer order history and merchant dashboard exact payer read models; rounded v3 integer-minor payer projections are suppressed.
- Existing canonical `commission_ledger_entries` is reused for TAHAWY memo entitlements; no parallel payer ledger is created.

**Termux evidence:** Issue #199 completed against the exact SHA above with exit code 0. The command ran seven focused test files: 64 passed, 0 failed, 60,325 assertions, 82.96 seconds. Coverage included migrations 0296–0299 contracts, SQLite exact payer and cancellation guards, payer helper arithmetic, order/vault integration, customer and merchant read models, formatting, and TAHAWY aggregation-book ownership/reversal guards. This is a focused suite, not a substitute for the full project suite or TypeScript typecheck.

**CircleCI evidence:** GitHub's `ci/circleci: verify` combined status is success on the same exact SHA. The branch's CircleCI verify job defines the full Bun suite, local D1 migration smoke test, interrupted-migration rollback rehearsal, backup/restore rehearsal, Worker build, transport and HTTP RPC security checks, currency runtime tests, and production build. The connected view exposes the combined job status, not independently inspectable step logs.

**Additional scope clarification:** migration 0285 and `buildCommissionReferralV4PendingPlan` now stage the currency-minor V4 independent vertical/horizontal referral evidence plan inside the same atomic fulfillment batch. This is pending, unfunded evidence persistence only. It is not a live Budget Surplus posting or settlement/promotion mechanism. The separate TAHAWY destination plan remains in the TAHAWY unit domain and must not be mixed with currency-minor V4 rows.

**Still not accepted:** no populated remote/production D1 migration replay, production deployment, collection, payout, reserve release, or funded settlement has occurred. The PR remains Draft/open/unmerged. GitHub still reports `mergeable_state=dirty`; although the current compare reports the PR head 1,059 commits ahead and zero behind its recorded base, that dirty state remains unresolved and must be diagnosed before any merge. No merge was performed.


## Base-branch reconciliation — 2026-11-27

PR #169 has now been reconciled with the then-current base commit `21422404523b546a14fd7cf67ca74ce307b8e59e`, whose merge base with the PR was `41e9bbf724538f7891b7072d016fdf7145cf004c`.

Resolution decisions:
- Retained the base branch's `0277_immutable_order_merchant_gross_snapshot.sql` guard, including its narrowly scoped one-time initialization for legacy rows only when `commission_snapshot_required=0`, `commission_basis_minor=0`, the immutable gross facts remain unchanged, and no commission allocation exists. Added an executable SQLite regression for allowed initialization, rejection after initialization, and rejection when an allocation already exists; the local D1 smoke script now asserts the SQL guard contract.
- Retained the PR's newer `0278_shared_commission_payer_split.sql` and exact v3 payer implementation in migrations 0296–0299. The base branch's separate `0278_tahawy_order_payer_snapshot.sql` was not carried forward: it adds overlapping columns and a v2 EGP-only trigger that conflicts with the integrated v3 snapshot contract. Its old helper and migration tests were removed as superseded; the historical 2026-11-26 specification is retained with an explicit superseded notice.
- For the seven overlapping files, retained the PR implementation where its v5/v3 currency-registry, exact payer, pending-vault and D1 contracts supersede the older base-branch buyer-paid/v2 assumptions. The merchant-gross migration and its regression were the exception above, where the newer base-side legacy initialization rule was preserved and tested.
- Carried forward the non-overlapping base changes, including agent authorization/dispatch safeguards, branch-verification workflow, gross-basis/reserve/Budget Surplus regressions, and the relevant policy/architecture documentation.
- Restored the PR's existing `commission-tahawy.test.ts` rather than the base-side v2 payer-helper additions; v3 payer arithmetic is covered by `commission-payer-tahawy.test.ts` and the integrated exact-payer suites.

This reconciliation is a source-tree merge only. It does not itself establish runtime success. The merged exact head must pass the complete CircleCI workflow and fresh Termux typecheck/full-suite verification. No production D1 migration, collection, payout, reserve release, funded settlement, or deployment is authorized or performed.
