# SWENETR High-Impact Server Helper and Write-Closure Audit — Pass 3
Date: 2026-11-14
Branch snapshot before this pass: `6a880c034d892dfd113d223b06241b8ff699440c`
Source snapshot: `07bf0e7a29604ea9aede53ea818e654c3f648894`

## Scope

This pass follows the helper dependencies behind the high-impact contracts from Pass 2. It focuses on referral attribution/settlement, order and fulfillment recovery, FX persistence, AI human-approval evidence, and the inline stockout route command. It records actual source dependencies and SQL table families, not a claim of repository-wide database-writer closure.

## 1. Held referral settlement: complete reviewed helper chain

### Call graph

`settleMyFulfilledReferralReserve`
→ `settleHeldReferralReserve` (`referral-settlement-writer.ts`)
→ `buildExpectedSettlement`
→ `loadVerifiedReferralSettlementAttribution`
→ `loadVerifiedReferralAncestry` (`referral-ancestry-loader.ts`)
→ `buildReferralSettlementAttributionSnapshot`
→ `buildReferralSettlementPlan`
→ `distributeReferralTreePool` / `distributeTransactionReferralPool`
→ `materializeReferralTreePathContributions`
→ `buildTransactionReferralRouteRoleEvidence` / `resolveTransactionReferralTarget`
→ fixed-table bulk SQL via `buildReferralSettlementBulkInsertSql`
→ `executeD1BatchWithReadback`
→ exact settlement readback.

### Attribution preconditions and read ownership

`referral-settlement-attribution.ts` accepts only an allocation ID and derives all beneficiaries from D1. Its source query requires exactly one matching source: allocation rule version `commission-split-v2-50-20-20`, fulfilled order, one referral reserve in `reserved` / `held_for_review`, reserve amount equal to allocation referral share, and the vertical + horizontal minor-unit components summing exactly to the total referral share. It validates safe integer amounts and exact integer-string TAHAWY component values.

If route evidence exists, the resolver requires complete order-snapshot/fulfillment evidence and verified chain/hop linkage; it derives the distinct original/source merchants as horizontal beneficiaries and excludes the terminal receiving/executing merchant. It loads verified merchant registration ancestry for each distinct relevant merchant and independently verifies every ancestry beneficiary's current role is merchant. Customer ancestry is deliberately not loaded. Missing ancestry can mean no attribution; malformed/unverified ancestry or incomplete route evidence fails closed.

Observed resolver failure reasons: `invalid_input`, `source_not_settlement_eligible`, `invalid_source_facts`, `invalid_ancestry`, `unverified_ancestry`, `incomplete_route_evidence`, `invalid_route_evidence`.

### Pure planning and snapshot helpers

- `referral-settlement-plan.ts` is pure arithmetic/planning. It splits the vertical merchant-only pool across independently verified merchant chains and distributes each chain root-to-leaf with geometric weights 1:2:4:8… . It preserves separate path contributions when one beneficiary appears on multiple paths. Horizontal rewards are equal among eligible source/referring merchants; terminal executor is excluded. Customers remain excluded. Indivisible remainders/no-attribution amounts route to referral Budget Surplus.
- `referral-settlement-snapshot.ts` serializes schema-v2 attribution, preserving merchant-specific ancestry, route IDs and per-hop source/receiver role evidence. Legacy customer ancestry slots remain empty for compatibility.
- `referral-tree-path-contributions.ts` materializes path-specific, deterministic contribution identities and ordered edge/rule evidence; it rejects malformed ancestry arrays, duplicate user/edge IDs and invalid paths.
- `transaction-referral-target.ts` derives the legacy scalar target from the first outgoing hop and returns NULL for receiver-only/terminal merchants. Its role evidence records each exact source/receiver role without becoming a second reward amount.

### Write ownership and exact table families

The writer's actual destination tables are:
- `commission_referral_settlements` — settlement header and commit state.
- `commission_reserve_reclassifications` — source reserve-to-destination bridge.
- `referral_tree_rewards` and `referral_tree_reward_path_contributions` — aggregate beneficiary reward and per-path evidence.
- `transaction_referral_rewards` and `transaction_referral_reward_route_participants` — aggregate horizontal reward and route-role evidence.
- `stockout_horizontal_entitlements` — per-beneficiary/product/restock-epoch entitlement facts.
- `budget_surplus_entries` — unallocated/remainder destinations.
- `commission_referral_settlement_audit_events` — actor and terminal settlement evidence.
- It reads `commission_allocations`, `orders`, `commission_reserves`, reserve balance views, route/order snapshot evidence and ancestry tables.

Bulk insert SQL is closed over an explicit table/column allowlist in `referral-settlement-sql.ts`; dynamic table names or partial/reordered column sets are rejected. Batch phases are ordered header → reclassification → held destination → path/route evidence → audit → commit. Exact readback validates expected row sets, reserve gross/consumed/pending, source/destination conservation, attribution snapshots and audit identity.

### Concurrency/recovery detail

The writer makes at most two attribution/build attempts. If a concurrent allocation consumes the last horizontal entitlement slot, it rebuilds once only after a confirmed rollback with no settlement header; the now-ineligible amount can be directed to the existing no-attribution surplus path. It does not retry after an ambiguous commit. A persisted header with mismatched idempotency or incomplete readback is a conflict/unverified result. The writer never releases a reserve, promotes a reward to payable/paid, pays a beneficiary or moves live currency.

## 2. Fulfillment and order placement recovery

### Order placement

The pure `order-placement-idempotency.ts` helper compares the stored immutable request identity against product/customer/request fields and route ID; it intentionally does not compare mutable current product price. A replay is complete only if merchant identity and valid currency precision exist, exactly one creation event is present, and either no route snapshot exists for a non-routed order or the complete route snapshot exists for a routed order. The API's D1 batch owns stock decrement, order creation, event creation and route snapshot creation together.

### Fulfillment

`fulfillment-batch-recovery.ts` is a pure orchestration helper with four outcomes: `batch`, `recovered`, `unverified`, `unavailable`. When a batch acknowledgement is lost, it reads back the full committed fulfillment aggregate. It may then retry only the separate held referral settlement. If readback is absent/incomplete or unavailable, it fails closed; it never interprets an exception as proof of rollback.

The fulfillment command itself remains inline in `commerce.functions.ts`. Its write family includes `commission_allocations`, exactly four `commission_component_accruals`, referral/Association reserves and rewards, TAHAWY accruals, `orders`, `order_events`, and routed-order fulfillment evidence. Its exact conservation checks are described in Pass 2 and the existing core command/write matrix. A full standalone extracted fulfillment writer does not yet exist.

## 3. Reporting FX conversion

`createOrderReportingConversion` derives source amount/currency/precision from the merchant-owned fulfilled order and rate data from an existing immutable exchange-rate snapshot. `currency-conversion-writer.ts` reads an existing row by the unique identity (purpose, reference type/id, rate snapshot), validates exact payload equality, inserts immutable conversion evidence and reads back the generated ID. On insert conflict it reads the winner and accepts only an exact immutable match. The handler pins `purpose=reporting`; writer validation and migration 0052 reject settlement purpose. The write family is `currency_conversions`; inputs read from `orders`, `exchange_rate_snapshots`, and the currency minor-unit registry helper. This is valuation evidence only.

## 4. AI human approval evidence

### Call graph

`approveAiTask`
→ load persisted `ai_task_runs` envelope
→ validate strict `aiTaskEnvelopeSchema`
→ verify persisted `ai_action_manifests` scope/digest/policy
→ `recordTaskHumanApproval`
→ validate manifest via `validateAiActionManifest`
→ `evaluateTaskBoundHumanApproval`
→ `evaluateHumanApproval`
→ insert one immutable `ai_human_approval_records` row.

The approval record is bound to task, tenant, requester, authenticated admin approver, one resource, action digest, policy version and bounded time window. Task/approval evidence schemas are strict and reject unknown properties; requesters cannot approve their own task. The task-bound helper is a pure preflight and does not consume or persist evidence; the ledger helper performs the one-time insert. Migration 0185 and 0188–0191 plus task-state/result migrations guard consumption and task lifecycle. This is a human evidence write only; no command dispatcher is invoked. The action digest explicitly is not a digest of executable payload and source comments state that no business dispatcher currently exists.

## 5. Stockout route creation: inline write closure (bounded)

The inspected `createStockoutReferral` handler performs its own route command writes rather than delegating to a standalone route writer. It reads the original and receiving listings, canonical identity, fulfilled-sale counts, current restock epoch, existing route chain/hops and merchant identities. The route/notification command writes and/or updates these table families:
- `stockout_route_chains`, `stockout_route_hops`, `stockout_referral_routes`, `stockout_route_legacy_hop_links`;
- `user_notifications`;
- final-attempt origin listing pause/soft-delete state in `products`.

The route discovery read model `stockout-route-queries.ts` is separate and read-only; it does not create routes or reserve stock. The route creation handler uses idempotency and exact notification/chain/status readback. Checked-in migration families 0108–0117, 0120, 0123–0129, 0146–0147, 0173–0175 and 0202 encode route/notification, verified identity, real-sale, restock epoch and entitlement controls.

**Boundary warning:** this pass did not enumerate every individual SQL statement and trigger for the entire route family, nor did it prove every migration's production application. It is not a complete route writer proof.

## 6. Remaining write-closure gaps

1. The complete SQL/trigger closure for fulfillment and stockout route commands is still open; direct handler statements and selected migration families are mapped, but not every downstream trigger/table effect.
2. Referral attribution depends on the ancestry loader and multiple route evidence schemas; complete migration-by-migration and trigger parity tests have not been executed.
3. Repository-wide discovery of all writers to the settlement destination tables remains open; this audit covers the writer's observed inserts and readback, not all source files.
4. Test files that locate handler source text must be migrated with any future extraction. No behavior-equivalence tests were run in this pass.
5. Production D1 migration state, live data, and hosted transaction semantics remain unknown.
6. No handler extraction is approved by this audit. Preserve the existing composition root until caller closure, transport parity, same-session identity, test migration and exact-head build gates are closed.

No runtime source, database schema, migration, financial policy, ledger, payout, deployment, merge or public publication was changed or authorized by this document.
