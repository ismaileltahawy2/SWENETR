# PDSE Referral Reward Compensation Design — 2026-11-12

## Status

**Design-only contract.** No migration, payout, refund, chargeback, reserve mutation, reward mutation, or financial writer is authorized by this document. Implementation remains blocked until the unresolved accounting and legal decisions below are approved.

## Source evidence reviewed

1. `migrations/0122_referral_reserve_reclassification_ledger.sql` creates an immutable settlement header and append-only reserve-reclassification rows. The commit guard requires complete, conserved held destinations across tree rewards, transaction rewards, and referral Budget Surplus. It does not define a post-commit reversal or payout mechanism.
2. `migrations/0143_referral_settlement_actor_audit_ledger.sql` records only the authenticated actor/action for the `preparing -> committed` transition. It is immutable and append-only; it is not a general-purpose refund or reversal ledger.
3. `src/lib/commerce/referral-settlement-writer.ts` constructs reward destinations with `status: "held"`, materializes the reserve reclassifications and audit event in one atomic batch, and verifies exact primary-session readback. It does not release funds or implement reward refund/chargeback/reversal.
4. `migrations/0179_block_unverified_referral_reward_reversals.sql` now rejects status-only insertion or transition into `cancelled`/`reversed` for both `referral_tree_rewards` and `transaction_referral_rewards`, and makes those terminal states immutable if legacy rows already have them.
5. Horizontal entitlement rows are append-only and represent consumed per-merchant / canonical-product / restock-epoch slots. Financial reversal must not delete, decrement, or reopen this history.

## Core invariants

- Original settlement, reward, path contribution, route-role evidence, reserve-reclassification, audit, and horizontal-entitlement facts remain immutable.
- A compensation is a new, append-only financial fact linked to the exact original reward and settlement. It is never represented by rewriting the original reward amount, status, attribution snapshot, beneficiary, currency, or lineage.
- Every compensation has a unique idempotency identity and is safe under duplicate provider webhooks, retries, and out-of-order delivery.
- Partial and full compensation are represented as cumulative immutable entries. The cumulative compensated amount must never exceed the original reward amount, in the original transaction currency and minor-unit precision.
- Compensation must retain the original allocation, order, reserve, settlement, reward, beneficiary, reward family (vertical tree or horizontal transaction), and rule-version lineage.
- Evidence must distinguish a customer refund, payment-provider chargeback/dispute, merchant correction, administrative correction, and duplicate/erroneous reward. These are not interchangeable event types.
- A compensation record must carry actor or provider identity, provider event/reference where applicable, evidence reference or evidence digest, event time, recorded time, reason code, and idempotency key.
- A financial compensation never restores a horizontal entitlement. Only a genuine zero-to-positive restock event creates a new restock epoch and new eligibility capacity.
- No payout or beneficiary wallet balance may be inferred from a held reward record. Payout state requires its own independently verified ledger and evidence.

## Required processing model (not yet implemented)

1. **Resolve source:** authenticate the initiating actor or provider; locate one original reward by immutable reward ID and confirm its committed settlement, allocation, order, beneficiary, currency, and amount.
2. **Verify cause:** bind the request to an authoritative refund/chargeback/dispute/correction event. A caller-supplied status or amount alone is insufficient.
3. **Idempotency:** identify the provider event or administrative request using a stable, unique key. Exact retries return the existing compensation; conflicting reuse fails closed.
4. **Bound amount:** calculate cumulative prior compensation from immutable compensation entries. Reject negative, zero, malformed, wrong-currency, or over-compensation amounts; preserve integer minor-unit arithmetic.
5. **Resolve financial destination:** determine whether the original reward is still held, has been paid, or has been partly paid using a verified payout ledger. This is currently a blocker because no payout/release writer or authoritative payout ledger was established in the reviewed source paths.
6. **Append atomically:** insert the compensation evidence and corresponding balanced accounting legs in one transaction/batch, with database guards that prove source lineage, amount limits, currency identity, and exact debit/credit conservation.
7. **Read back:** perform primary/session-consistent exact readback of every compensation and accounting leg. Ambiguous commit or unavailable readback fails closed; retry only after primary evidence proves no commit.
8. **Reconcile:** emit an immutable actor audit event and reconcile original reward, cumulative compensation, payout liability/receivable, reserve or surplus destination, and currency totals. No silent netting or direct mutation of old entries.
9. **Preserve entitlement:** do not touch `stockout_horizontal_entitlements`, restock events, route snapshots, or fulfillment evidence.

## Explicitly unresolved decisions / implementation blockers

- Whether a customer refund should reverse the referral reward proportionally to the refunded sale amount, by exact component allocation, or only when the underlying commission allocation is formally adjusted.
- Treatment of partial refunds, multiple refunds, full refunds after partial refund, and chargeback reversals/wins.
- Whether a chargeback is provisional (hold/freeze) before final adjudication, and how provisional states differ from final compensation.
- Whether a reward that remains held is offset against an unpaid beneficiary liability, transferred to Budget Surplus, or handled by another approved destination.
- How to recover money already paid to a beneficiary: receivable/debt, future-earnings offset, wallet debit, or write-off; each requires explicit legal and product approval.
- Whether the project, association, tree, transaction-referral, and Budget Surplus portions of the 2.5% commission are adjusted together or independently when an order is partially refunded. Existing reserve settlement covers only the referral reserve portion.
- Which source is authoritative for payment capture, refunds, disputes, chargeback outcomes, and payout completion. No verified provider ledger/source was established in this audit.
- Who may initiate administrative corrections, dual-control requirements, evidence retention, appeal windows, and jurisdiction-specific legal treatment.
- Exact rounding and remainder policy for partial refund allocation across commission components.
- Whether and how a compensation changes order, commission allocation, or customer-facing reporting snapshots without rewriting historical snapshots.

## Acceptance criteria before implementation

- Approved accounting decision table for every cause and reward/payout state.
- Authenticated source evidence and provider-event identity contract.
- Append-only compensation ledger schema with balanced accounting legs and database-level source/amount/currency guards.
- Separate payout ledger and verified paid/unpaid state, or a documented decision that payout is out of scope.
- Idempotent writer with atomic batch, ambiguous-commit readback, conflict behavior, and concurrency tests.
- Tests for vertical and horizontal rewards, partial/full compensation, duplicate and out-of-order events, competing compensation attempts, wrong currency, over-compensation, missing payout evidence, provider dispute reversal, and exact reserve/surplus conservation.
- Explicit regression proving no compensation path mutates horizontal entitlement history or restock epoch.
- Legal/finance approval before any balance, reserve, wallet, payout, or historical financial mutation.

## Current safety posture

Migration 0179 is a fail-closed barrier, not a completed reversal feature. Reward records remain in their existing state; the compensation writer is absent; payout state is not proven. No historical financial records, live balances, production database, or external payment provider were modified or queried by this design work.


## Additional payout-state asymmetry closed — 2026-11-12

A broader full-history review corrected the initial gap assessment: migration `0066_referral_tree_foundation_and_payout_gates.sql` already installed insert/update payout guards for both `referral_tree_rewards` and `transaction_referral_rewards`, blocking `eligible`, `payable`, and `paid`. Migration `0180_referral_tree_reward_payout_disabled.sql` reused the same vertical trigger names, so its first draft would collide during lexical full-history replay. Commit `4019313` now explicitly drops and recreates those existing trigger names, preserving the fail-closed policy while making the migration replay-safe. This was a migration-collision correction, not the discovery or implementation of a previously absent payout control.

Regression coverage:
- The vertical settlement SQLite fixture attempts each of `eligible`, `payable`, and `paid`; all transitions must abort and the reward remains `held`.
- Static migration coverage asserts both insert and update guards and all three blocked states.

Commits: `b1c1e26` first draft — CircleCI reported success but did not catch the duplicate-name risk; `4019313` replay-safe correction; `a41c1b8` and `a2308df` runtime tests — CircleCI passed. Full-history schema replay regression `1327225` is pending.

This closes the schema-level status transition gap; it does not establish a payout ledger, payout writer, or prove that any external payout path exists. Those remain unverified and payout remains disabled.

The vertical payout guard runtime fixture was expanded to test INSERT as well as UPDATE for each of the three blocked states (`eligible`, `payable`, and `paid`). The expanded test commit `a2308df` is pending CircleCI at this update.


### Correction to payout-gate gap assessment — 2026-11-12

Migration 0066 already contained the vertical insert/update payout gates. The earlier statement that the vertical reward family lacked an equivalent gate was incorrect because the initial review did not inspect the full earlier migration history. Migration 0180 is now documented as a replay-safe replacement of the existing trigger definitions, not a new policy capability. The new schema regression applies the entire sorted migration history and asserts exactly one final trigger for each vertical payout gate.

## Existing reversal primitives and remaining boundaries — 2026-11-12

The repository already contains `src/lib/commerce/partial-ledger-reversal.ts` and `tests/partial-ledger-reversal.test.ts`. This is a pure BigInt validation helper for canonical decimal amounts, source currency/precision/release identity, and cumulative partial/full reversal caps. Its own contract explicitly says it does not persist, authorize, or settle reversals; no production writer is supplied by this helper.

There is also an isolated SQLite prototype in `tests/partial-ledger-reversal-sqlite-prototype.test.ts`. It demonstrates source-scoped idempotency, immutable partial reversal facts, cumulative cap enforcement, and separation from legacy full-reversal evidence, but it uses prototype-only tables and triggers. It is not an integrated commerce/referral compensation ledger and does not prove provider evidence or payout recovery.

Existing migrations `0079_tahawy_source_reversal_requires_compensation.sql` and `0157_association_tahawy_reversal_requires_paired_controls.sql` protect claimed TAHAWY aggregation and paired Association projections. These are source-specific controls; they do not supply a general referral reward refund/chargeback writer. Migration `0179` remains stricter for referral rewards and blocks status-only terminal transitions.

The full-history replay test in `tests/schema.test.ts` now checks the final payout gates across referral tree, transaction referral, commission allocation, and Association reward families, including unique trigger names. Migration correction `4019313` and replay test `1327225` passed CircleCI; expanded payout-family inventory test `917f6c0` is pending at this update.


### Full-history verification results — 2026-11-12

The replay-safe migration correction and full-history tests are now green:
- `4019313` — migration 0180 drops/recreates the payout triggers already installed by 0066; CircleCI passed.
- `1327225` — full sorted migration replay confirms the final vertical payout trigger definitions and unique trigger names; CircleCI passed.
- `917f6c0` — full-history payout gate inventory across vertical, horizontal, commission allocation, and Association reward families; CircleCI passed.
- `0013c97` — separate full-history inventory confirms all six referral reward compensation guards are present exactly once; CircleCI passed.
- `46f2195` and `59ed7f5` — compensation and historical payout-gap documentation corrections; CircleCI passed.

The initial combined 18-trigger inventory test in commit `d8121fb` failed. It was split into two focused full-history tests in `0013c97`, which passed. The failed test is not counted as verification evidence.


## Production call-path boundary — 2026-11-12

The production API does import and invoke `settleHeldReferralReserve` from the fulfillment flow and exposes `settleMyFulfilledReferralReserve`. The endpoint accepts only an allocation ID, authenticates the current merchant, uses the first-primary D1 session, and lets the writer re-derive amounts, beneficiaries, route facts, currency, snapshots, and destinations. Its success message explicitly describes reclassification into held destinations **without payout**. Fulfillment returns a pending-settlement response if this held-destination transition cannot be proven. This confirms the reserve-to-held-destination path is integrated; it does not establish a beneficiary payout or refund/chargeback path.

A targeted scan of `src/lib/api/commerce.functions.ts` found no payout, withdrawal, disbursement, or wallet-transfer implementation. The reviewed API's only "transfer" mention is an explicit limitation statement. This is source-path evidence, not proof that no external provider or unreviewed module exists.


## Reserve lifecycle and destination-state audit — 2026-11-12

The production referral settlement writer has a narrow, verified lifecycle:

1. It derives the referral allocation from the fulfilled order, first-primary database reads, verified ancestry/route evidence, and the fixed allocation.
2. It creates one `commission_referral_settlements` header in `preparing`.
3. It appends reserve reclassification rows, beneficiary reward rows, route/path evidence, horizontal entitlements, and any referral Budget Surplus rows.
4. It transitions the settlement header to `committed` and appends the corresponding audit event in the same D1 batch.
5. Exact readback checks every expected row, the committed header and audit, the reserve balance, and conservation:
   - reserve gross equals the allocation referral share;
   - consumed equals gross;
   - pending equals zero;
   - beneficiary rewards plus referral Budget Surplus equal the referral share;
   - vertical path contributions equal their aggregate tree reward.
6. Both vertical and horizontal beneficiary reward records are created with status `held`. The reserve's consumed amount represents reclassification into held destinations, not beneficiary payment. The writer does not set a reward to `eligible`, `payable`, or `paid`, and the database guards reject those states.

The status distinction is important: `commission_referral_settlements.status='committed'` means the reserve-to-destination accounting batch was committed and read back. It does **not** mean the beneficiary was paid. A committed destination can remain held indefinitely until a separate payout workflow exists.

### Existing financial-state barriers

Full migration history already includes:
- commission reserve release and reversal guards (migrations 0051 and 0029);
- commission allocation and Association reward payout guards (0053, strengthened by 0058);
- vertical and horizontal referral payout guards (0066);
- TAHAWY source reversal compensation requirement (0079);
- Association TAHAWY paired-projection reversal barrier (0157);
- referral reward cancellation/reversal guards (0179);
- replay-safe refresh of the existing vertical payout gates (0180).

A new full-history SQLite schema test in commit `81cdb3f` asserts that the reserve release/reversal and TAHAWY paired-reversal triggers survive replay exactly once. CircleCI was pending when this note was written. This test does not authorize or exercise any live financial mutation.

### Remaining payout/compensation blockers

No verified beneficiary payout writer, provider payout receipt ledger, external transfer reconciliation, or referral reward compensation writer has been established by the reviewed production API path. Reserve reclassification is implemented; payout and reward reversal are not. Keep payout/reversal blocked. The separate partial-ledger helper and SQLite prototype remain validation/design evidence only, not production writers.


### External payout evidence inventory

The retroactive descendant-family registry includes the logical name `external_payment_liability_evidence`, but the current migration history has no matching `CREATE TABLE` definition. Targeted source search also did not establish provider payout IDs, payment-provider references, payout-batch IDs, or bank-transfer references. Therefore this family is an inventory placeholder/unverified source, not a populated or queryable payout ledger. It cannot support a claim that a reward was transferred, received, refunded, or charged back.

Before payout design can become implementation, identify the actual provider/bank source of truth (or approve an internal manual-transfer evidence workflow), then specify immutable provider event identity, beneficiary identity, currency/minor precision, amount, settlement batch, event state, timestamps, idempotency, evidence retention, reconciliation, and dispute/return handling. No such provider integration or manual transfer workflow is assumed by this design.


### Adjacent FNF wallet API is not a SWENETR payout path

The repository-wide package audit found `packages/fnf/src/profile` exposes a workspace billing wallet with subscription, purchased-credit and on-demand-credit balances. Its types and documentation identify these as FNF backend credit-cents, with display normalization for service usage. It is a distinct product/service-credit abstraction and has no established linkage to SWENETR orders, commission allocations, referral rewards, TAHAWY, merchant/customer cash wallets, or external payout rails. It must not be reused or cited as a SWENETR payout implementation.


## Read-model and user-visible reward-state audit — 2026-11-12

The reviewed commerce API does not expose a beneficiary-facing cash/payout balance for referral rewards. The reward-specific source reads found in `commerce.functions.ts` are used by the TAHAWY aggregation-choice workflow:

- `getMyTahawyAggregationLedgerStatus` is account-scoped and read-only. It returns per-currency-context planning totals, labels the calculation `planningOnly`, forces `choiceThresholdReached=false`, and returns `issuanceEnabled=false`, `liveCurrencySettlementEnabled=false`, and `marketTradingEnabled=false`.
- `recordMyTahawyAggregationChoice` accepts only a source entitlement type and ID, route choice, and idempotency key. It derives beneficiary, source amount, currency, precision and order state from first-primary D1. It accepts only an exact beneficiary-owned source whose order is fulfilled and whose reward status is still `held`. It rejects `direct_live_currency` before recording any choice. The recorded `swenetr_threshold` choice is a source-claim bookkeeping event only; it does not change the reward status, create a cash wallet credit, issue SWENETR, or settle live currency.
- The SQLite integration coverage verifies held source state, exact beneficiary/amount/currency, fulfilled-order requirement, and rejection of non-held/terminal/eligible sources. It also asserts payout status transitions remain blocked.

The route UI inventory shows the developer wallets/integrations panel is explicitly marked not enabled and says no transfers are made from that interface. The owner Budget Surplus view labels its data as private ledger facts and says spending/settlement is not permitted until verification and reconciliation. Merchant dashboard copy states commission is buyer-paid separately, while storefront copy explicitly says no electronic payment is collected now.

Conclusion: the reviewed UI/read model does not represent a held referral reward or planned TAHAWY accumulation as spendable cash. This is a scoped source and test review, not a complete browser accessibility/e2e acceptance; all payout paths remain disabled.


### Merchant and owner reporting boundary

The merchant dashboard server read model returns owned products, order rows and gross fulfilled-sales statistics; it does not query or expose referral reward amounts, reserve balances, or a spendable commission total. The owner dashboard's wallet/integration entry is a disabled placeholder and explicitly states that it does not make transfers. Its Budget Surplus surface is a protected ledger-inspection view, not a withdrawal or payout control. No dedicated commission/reward export or download route was found in the current route/API inventory. This is a source-scope result; it does not replace a full browser/e2e review.


### Remaining commerce API money-adjacent writer classification

The full list of 27 exported server functions in `commerce.functions.ts` was classified for this audit. Financially relevant handlers are:

- `updateOrderStatus`: order lifecycle; on fulfillment, writes the commission allocation/accruals and held reserves/rewards, then attempts referral reserve reclassification. Cancellation is restricted to pre-fulfillment states and restores inventory; it is not a reward-refund writer.
- `settleMyFulfilledReferralReserve`: authenticated merchant-triggered, allocation-ID-only invocation of the held-reserve settlement writer. It re-derives the financial facts server-side and does not pay beneficiaries.
- `getOwnerBudgetSurplusLedger`: owner-only ledger inspection.
- `updateOwnerProjectShareException`: owner-only policy metadata/audit setting; the stored flag is not itself a transfer, conversion, or payout.
- `getMyTahawyAggregationLedgerStatus` / `recordMyTahawyAggregationChoice`: read-only planning status and immutable source-choice bookkeeping; issuance and live-currency settlement are hard-disabled.
- `createOrderReportingConversion`: persists an FX **reporting** conversion for a fulfilled order using a saved rate snapshot and minor-unit arithmetic. The writer is called with `purpose: "reporting"`; its failure message explicitly states that no financial settlement is performed. It is not a bank conversion, customer cash transfer, or commission payout.

Other server functions cover account/session, products, orders, stockout routes, notifications, public messages/stats and identity review. No additional commission/reward release, withdrawal, beneficiary payout, or general refund/chargeback writer was found among the 27 exports. The example server function is read-only. This classifies the current app server-function surface, not external integrations or untracked production configuration.


### FX reporting writer is structurally separated from settlement

The shared `persistCurrencyConversion` writer accepts only `reporting` or `comparison` purposes at the TypeScript boundary and rejects `settlement` before database access. The database schema independently blocks `purpose='settlement'` for both ordinary currency conversions and gold-reference conversions until a separately reviewed settlement workflow exists. Existing tests cover the writer rejection, SQL-level settlement rejection, immutable rate/amount snapshots and idempotent retries. Thus `createOrderReportingConversion` is a presentation/reporting calculation only; it cannot be used as a live FX payment or transfer path.
