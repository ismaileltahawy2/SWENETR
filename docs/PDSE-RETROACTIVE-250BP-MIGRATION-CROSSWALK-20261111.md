# PDSE Retroactive 250bp Migration Crosswalk — 2026-11-11

## Scope

This is a repository-level migration review for the read-only retroactive commission population scanner. It records only facts directly confirmed in the checked-in migration files and the SQLite integration fixture. It is not a production database scan, a statement of paid/unpaid balances, or authorization to create compensating entries.

Reviewed branch: `docs/parallel-development-engine-20261110`.

## Confirmed migration facts

### Budget Surplus — migrations 0063, 0081, 0104, 0121

- Migration 0063 creates `budget_surplus_entries` with allocation FK, bucket (`referral`, `association`, `other`), positive minor-unit amount, currency, reason, unique idempotency key, and creation timestamp.
- Insert-time currency must match the originating commission allocation. Reason/bucket combinations are constrained.
- The original 0063 uniqueness rule is `UNIQUE(allocation_id, bucket_key)`. Migration 0121 rebuilds the table and changes this to `UNIQUE(allocation_id, bucket_key, reason)`; the scanner must therefore retain every reason-specific row, not assume one row per bucket.
- Migration 0121's allowed reasons include referral attribution absence, referral minor-unit remainder, Association no-eligible-merchants, Association fractional remainder, and unclaimed commission share.
- Updates and deletes are blocked; correction must use reviewed compensating entries. This makes original rows immutable evidence.
- Migration 0081 rejects non-integer, non-positive, or JavaScript-unsafe minor-unit amounts on insert.
- Migration 0104 replaces the referral surplus cap so that referral tree rewards, transaction referral rewards, referral reserves, existing referral surplus and the new surplus entry all count against the same allocation referral share.
- Association caps account for Association pool rewards, Association reserves and Association surplus. These are distinct destination families and must be read independently before conservation can be asserted.

### Association TAHAWY — migration 0069

- `association_reward_tahawy` stores decimal-string TAHAWY amounts, allocation/order/merchant/product identity, currency, rule version, eligibility snapshot, status and creation timestamp.
- Its unique key is `(allocation_id, merchant_id)`.
- Insert-time guards require matching v2 allocation facts and verified same-canonical-product Association eligibility.
- Entitlement facts are immutable and rows cannot be deleted.
- Transitions/inserts to `eligible`, `payable` or `paid` are explicitly blocked pending full reconciliation. The scanner must not interpret a held row as a paid entitlement.

### TAHAWY aggregation book — migration 0072

- `tahawy_aggregation_book_entries` is append-only and stores claims and reversals, not currency payouts or issuance.
- Allowed source entitlement types are exactly `association_reward_tahawy` and `referral_tree_reward`. Transaction-referral rewards are not a supported source type in this migration.
- A source entitlement can be claimed once; a claim can have one reversal. A reversal must exactly match the original claim's account, route, entitlement, amount, currency, precision, FX snapshot fields and policy version.
- Amounts are decimal strings. Source minor-unit amount is a separate optional decimal string; do not combine it arithmetically with TAHAWY.
- The migration explicitly supplies no payout, minting, market, conversion or Budget Surplus movement behavior.

### Referral settlement evidence — writer and SQLite integration fixture

- `tests/referral-settlement-writer-sqlite.test.ts` applies every numbered SQL migration in lexical order to an in-memory SQLite database before inserting fixtures. This confirms that the settlement tests exercise the migration chain rather than a hand-built partial schema.
- The fixture inserts a held referral reserve for a fulfilled order, then verifies settlement output using `commission_referral_settlements`, `commission_reserve_reclassifications`, `commission_referral_settlement_audit_events`, `commission_referral_reserve_balances`, `referral_tree_rewards`, `referral_tree_reward_path_contributions`, `transaction_referral_rewards`, `transaction_referral_reward_route_participants` and `budget_surplus_entries`.
- Tests cover same-allocation concurrent attempts, idempotent retry, lost acknowledgement after commit, rollback when the final audit insert fails, and rollback when reward insertion fails.
- The reserve's original row remains `reserved`; consumption is represented by balance/reclassification/settlement evidence. A scanner must not rewrite reserve status to imply that the original reserve row was consumed.
- A committed referral settlement is evidence of internal ledger reclassification and readback consistency. It is not proof of an external bank/payment-provider payout.

## Scanner requirements derived from this review

1. Read all Budget Surplus entries by allocation and preserve row identity, bucket, reason, amount, currency, idempotency key and timestamp. Never collapse multiple reasons into one row.
2. Read Association minor-unit pool rewards, Association reserves and Association surplus independently; reconcile their combined use against the allocation's Association pool.
3. Read Association TAHAWY entitlements and TAHAWY aggregation claims/reversals in separate amount domains. Never convert or add TAHAWY to fiat minor units.
4. Read reserve rows, reserve balance projections, every reclassification, settlement header and audit event as separate evidence families. Treat missing audit or incomplete readback as unresolved.
5. Read tree rewards and their path contributions; read transaction rewards and route-role participants. Verify exact parent/child identity and conservation, not just aggregate sums.
6. Do not treat internal settlement status, a `paid`-looking field, or TAHAWY aggregation choice as proof of an external payment. External provider capture, refunds, chargebacks, withdrawals and bank payout evidence remain separate unresolved source families until their complete schema and lineage are identified.
7. Preserve all original immutable 1% allocation facts. Any future 2.5% delta remains a separate read-only diagnostic until legal, accounting, beneficiary, refund and payout reconciliation gates are independently satisfied.

## Explicitly unresolved

- The base DDL/complete column-and-trigger lineage for reserves, referral rewards, route participants, settlement/reclassification and Association minor-unit rewards has not yet been exhaustively crosswalked in this review.
- The exact production query scope for refund, return, dispute, chargeback, provider capture, payout and withdrawal families is not yet established.
- Historical currency-definition release/precision provenance remains P0-A and cannot be inferred from a current currency code.
- No production D1 query, adapter, financial write, payout, refund or balance mutation was performed.

## Next gate

Complete the base-table and later-trigger migration crosswalk plus a negative inventory of payment/liability families. Only then build an injected read-only adapter with one consistent snapshot boundary, independent keyset pagination for every family, orphan detection, duplicate detection and descendant completeness proofs. Keep it disconnected from write APIs.


## Writer-owned row shapes confirmed from the fixed bulk-insert contract

The settlement SQL helper uses a closed server-owned table/column contract. The following exact fields are emitted by the writer and should be retained in the read-only crosswalk. These are writer insert columns, not a substitute for full DDL or proof that every historical producer used the same shape.

- `referral_tree_rewards`: `id`, `allocation_id`, `order_id`, `beneficiary_user_id`, `child_user_id`, `depth_from_root`, `amount_minor`, `currency`, `rule_version`, `ancestry_snapshot`, `attribution_evidence`, `status`.
- `referral_tree_reward_path_contributions`: `id`, `settlement_id`, `allocation_id`, `order_id`, `aggregate_reward_id`, `beneficiary_user_id`, `path_kind`, `subject_merchant_id`, `subject_path_key`, `child_user_id`, `depth_from_root`, `weight_numerator`, `amount_minor`, `currency`, `rule_version`, `ordered_edge_ids_json`, `ordered_rule_versions_json`, `path_snapshot_json`, `path_identity`, `idempotency_key`.
- `transaction_referral_rewards`: `id`, `allocation_id`, `order_id`, `beneficiary_merchant_id`, `referred_to_merchant_id`, `amount_minor`, `currency`, `rule_version`, `eligibility_snapshot`, `status`.
- `transaction_referral_reward_route_participants`: `id`, `reward_id`, `settlement_id`, `allocation_id`, `order_id`, `beneficiary_merchant_id`, `order_snapshot_id`, `chain_id`, `fulfillment_evidence_id`, `hop_id`, `sequence_no`, `participant_role`, `source_merchant_id`, `receiving_merchant_id`, `rule_version`, `evidence_snapshot_json`, `path_identity`, `idempotency_key`.
- `commission_reserve_reclassifications`: `id`, `settlement_id`, `allocation_id`, `reserve_id`, `component_key`, `destination_kind`, `destination_id`, `amount_minor`, `currency`, `idempotency_key`.
- `budget_surplus_entries`: `id`, `allocation_id`, `bucket_key`, `amount_minor`, `currency`, `reason`, `idempotency_key`.

The attribution snapshot is schema version 2. Its legacy customer-ancestry slot is required to remain empty; merchant registration ancestry is recorded separately. Transaction referral evidence distinguishes receiving merchants from horizontal beneficiaries, and the terminal executor is excluded from the beneficiary cohort unless it independently sourced an earlier hop. This distinction must be preserved when validating old reward rows.

The writer's current readback compares the exact expected row sets for tree rewards, tree paths, transaction rewards, route-role evidence, surplus entries and reserve reclassifications, plus settlement header and audit evidence. A scanner should report each family independently and must not interpret a successful internal readback as payment-provider settlement.


## Negative payment/payout inventory — current repository policy boundary

The current `docs/SWENETR-MASTER-PLAN.md` explicitly states that card/mobile-wallet payment collection, escrow, payouts and real commission settlement are not implemented. It separately keeps payment, commission, shipping and external integrations inactive until verified, and requires reconciliation, legal/accounting, security and owner-approval gates before real-money movement.

This is a confirmed product/repository status boundary, not proof that no unrelated historical data table exists. The code-search review for chargeback, refund-ledger, payout/withdrawal, payment-intent and provider-capture terms did not identify a verified external payment-provider ledger or complete payout schema. Therefore:
- Do not interpret internal `committed` referral settlements or held/eligible/payable status labels as cash movement.
- Treat provider capture, payment collection, bank payout, withdrawal, refund, return, dispute and chargeback evidence as not yet source-mapped.
- The read-only scanner may report these source families as `not_integrated_or_not_verified`; it must not synthesize zero amounts or assume every order is unpaid/paid solely from order status.
- No payment-provider or payout integration should be added as part of this scan task.
