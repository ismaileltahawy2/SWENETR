# PDSE Referral Settlement Exact Readback Identity Audit — 2026-11-11

## 1. Scope

Static inspection of the PR #72 financial branch head `ecf899708af53f78ceb8d01b1d982aa6977102fe`, focused on whether `exactReadback` proves complete persisted row identity and cardinality after an ambiguous D1 batch acknowledgement.

Files inspected:
- `src/lib/commerce/referral-settlement-writer.ts`
- `src/lib/commerce/d1-batch-readback.ts`
- `migrations/0122_referral_reserve_reclassification_ledger.sql`
- `migrations/0143_referral_settlement_actor_audit_ledger.sql`
- `migrations/0163_referral_settlement_ledger_no_replace.sql`
- related attribution/snapshot/planner source and the current migration guards.

## 2. Positive finding: readback is row-exact, not aggregate-only

The writer rebuilds the expected settlement from persisted, verified attribution and the fulfilled order. It derives deterministic identities for the settlement, rewards, path contributions, route-role rows, surplus entries, reclassifications and audit event.

After an ambiguous batch rejection, `executeD1BatchWithReadback` invokes the supplied readback. The writer's `exactReadback` then:

1. Reads the settlement header by allocation and checks deterministic settlement ID, allocation/order/reserve identity, idempotency key, currency, exact serialized attribution snapshot, committed state and canonical timestamp presence.
2. Reads **all** reserve reclassification rows for that settlement and compares the full sorted row set against expected IDs, component, destination kind and destination ID, amount, currency and idempotency key.
3. Reads all Tree reward rows and all Transaction Referral reward rows for the allocation, comparing complete expected row sets including beneficiary, amount, currency, rule version, attribution snapshots and held status.
4. Reads all Tree path contributions and route-role evidence for the settlement, comparing full identity, lineage, participant roles, snapshots, amount and idempotency fields.
5. Reads all referral Budget Surplus rows for the allocation and compares the exact expected set, including reason and amount.
6. Reads the actor audit event and compares its deterministic ID, settlement/allocation/order, actor, action, transition, idempotency key and timestamp equality with the committed header.
7. Verifies the referral reserve remains reserved, gross equals the allocation referral share, consumed equals the full share and pending equals zero.
8. Verifies aggregate referral destinations equal the full referral share and Tree path contribution totals equal Tree reward totals.

The row-set comparator sorts by ID and compares the selected complete field projections. Because each actual query is scoped to the allocation or settlement and is not limited to a sample, an unexpected extra row or missing expected row causes a mismatch.

## 3. Database uniqueness and append-only corroboration

- Migration 0122 makes settlement allocation/order/reserve/idempotency identities unique, makes reclassification IDs and idempotency keys unique, and uniquely binds each destination/component pair.
- Migration 0143 makes the audit event settlement ID and idempotency key unique and binds the event to the exact preparing settlement.
- Migration 0163 adds explicit no-REPLACE guards to settlement headers and reserve reclassifications, preventing conflict-replacement semantics from silently replacing those append-only identities.
- Reward/path/route-role evidence is compared against deterministic expected rows in readback; this audit did not establish a complete no-REPLACE trigger inventory for every child evidence table.

## 4. Bounded gaps — do not overstate this as complete financial reconciliation

The current exact readback is strong for the **minor-unit referral settlement writer's own destination families**. It does not prove the following:

- TAHAWY referral Tree destinations or a TAHAWY-specific held residual equation.
- A distinct Transaction Referral TAHAWY beneficiary/surplus destination model.
- Project-share TAHAWY destination or agency/future component destinations.
- Hosted Cloudflare D1 behavior; the available lost-ack integration evidence is disposable local D1.
- A populated beneficiary/path/route-role fixture combined with commit-then-lost-ack injection.
- Full no-REPLACE coverage for every path-contribution and route-role child table (requires a complete migration-level inventory and targeted tests).

The audit-event query uses `LIMIT 1`, but migration 0143 enforces `UNIQUE(settlement_id)`; therefore the single-row read is protected by the schema's cardinality constraint. The settlement header is likewise unique by allocation and ID.

## 5. Disposition

No defect was found in the inspected minor-unit exact-row-set comparison itself. The implementation does more than aggregate reconciliation: it reconstructs expected persisted rows and checks their exact identities and selected immutable fields. This is a positive static finding, not a runtime test result.

Next verification should target the outstanding boundaries in section 4, prioritizing a populated merchant ancestry + populated A/B route-role commit-then-lost-ack Worker/local-D1 fixture, followed by a hosted-D1 test when a permitted environment is available.

## 6. Evidence boundary

Static source and migration inspection only. No tests were executed. No financial-branch code, test, schema, migration, policy, ledger, reserve, entitlement, payout, UI or production data was changed. No CI rerun, merge or deployment was initiated.

### Addendum — completed child-ledger no-REPLACE cross-check

The previously listed child-table no-REPLACE inventory gap has now been narrowed by inspecting migrations 0161, 0162, 0164 and 0166:

- `0161_referral_tree_path_contributions_no_replace.sql` protects Tree path contribution IDs, path identities, idempotency keys and allocation/beneficiary/path-subject identity.
- `0162_transaction_referral_route_participants_no_replace.sql` protects route-role IDs, path identities, idempotency keys and reward/snapshot/hop/role identity.
- `0164_financial_ledgers_no_replace.sql` protects referral Tree rewards, Transaction Referral rewards, referral settlement audit events, Budget Surplus entries, reserves and allocations.
- `0166_referral_and_stockout_evidence_no_replace.sql` protects referral ancestry and stockout route evidence used to rebuild attribution.

Together with 0122, 0143 and 0163, the inspected migration chain includes explicit no-REPLACE guards for all six row families compared by the writer's exact readback: reclassifications, Tree rewards, Tree path contributions, Transaction Referral rewards, route-role rows and referral Budget Surplus, as well as settlement header and audit identities.

The earlier bounded-gap bullet claiming that this audit had not established child-table no-REPLACE coverage is superseded by this addendum. The remaining evidence gaps are TAHAWY destination reconciliation, hosted D1 verification and a populated beneficiary/path/route-role lost-ack integration fixture. This is migration-source inspection, not proof that every trigger has been executed in a test.

### Addendum — migration guard existence versus explicit test coverage

A focused scan of the referral/route migration tests shows that guard existence and guard execution coverage are not identical:

- Migration 0161 Tree path no-REPLACE is explicitly exercised in `tests/referral-tree-path-contributions-migration.test.ts` with `PRAGMA recursive_triggers=OFF`.
- Migration 0163 settlement-header and reserve-reclassification no-REPLACE is explicitly exercised in that same test file.
- Migration 0164 Tree reward and settlement-audit no-REPLACE are explicitly exercised in that test file; allocation/reserve/Budget Surplus no-REPLACE are exercised in `tests/budget-surplus-ledger.test.ts`.
- Migration 0166 referral ancestry and stockout source evidence no-REPLACE is explicitly exercised in `tests/stockout-referral-routes-migration.test.ts`.
- I found no explicit `INSERT OR REPLACE` / `recursive_triggers=OFF` test for migration 0162's `transaction_referral_reward_route_participants` guard in the inspected route-role, attribution-SQLite, or writer-SQLite test files.
- I found no explicit such test for migration 0164's `transaction_referral_rewards` no-REPLACE guard in the inspected referral-settlement migration, writer-SQLite, or route-role tests.

Thus, the production migration guards exist for both missing cases, and exact readback would detect a replaced/missing row on subsequent reconciliation, but the guard-specific regression tests for these two child ledgers were not found in the bounded test inventory. Add focused migration tests that disable recursive triggers and attempt replacement by primary key and by each protected alternate identity; assert the original rows remain byte-for-byte unchanged and foreign-key checks remain clean. No production changes are indicated by this finding.
