# PDSE Financial Lineage Matrix — 2026-11-10

## Scope and evidence boundary

This is a static source-lineage audit of the financial settlement stack on the inspected PR #72 base branch, `feat/partial-reversal-on-referral-settlement-stack-20261104`, plus the PDSE route/UI inventory. It is not a production accounting certification, a complete repository-wide call-site proof, or authorization to execute financial operations.

Inspected source evidence:
- `src/lib/api/commerce.functions.ts` — blob `8466f381fe78f9db6fa9894e2f6ca11bdffe2b0c`
- `src/lib/commerce/referral-settlement-attribution.ts` — blob `615691eb97b4ca84dfd9bd10dd2d1596adb36bd8`
- `src/lib/commerce/referral-settlement-snapshot.ts` — blob `e851c2102df976112f31b7f52b1dbef81b9024dd`
- `src/lib/commerce/referral-settlement-writer.ts` — blob `c0f0619fb769d4cd849be2f91f6f51af2be5a3d7`
- `src/routes/developer.tsx` — blob `ed1f521c1cdc04cc732ac854070569385e1e105b`
- `docs/P1-REFERRAL-SETTLEMENT-DESIGN.md` — blob `eddcac4282548f044f97e782efad940d4e123296`

## 1. Source-to-consumer lineage

| Financial source / event | Writer and source fact | Ledger / projection | Read / UI consumer | Status and control |
|---|---|---|---|---|
| Order fulfillment | Merchant fulfillment handler in `commerce.functions.ts` derives commission from the order's snapshotted `commission_basis_minor`, calculates fixed components and TAHAWY allocation, inserts one `commission_allocations` row guarded by order state and uniqueness, then transitions order to fulfilled in the same D1 batch | `commission_allocations`; four `commission_component_accruals` rows keyed project, referral_tree, transaction_referral, association; referral reserve row for combined 40% | Merchant order workflow; downstream reserve settlement readers | Source writer is present on inspected branch. Exact amount/rule/currency snapshot integrity still depends on upstream order snapshot and currency precision provenance. |
| Project / component accrual | Same fulfillment batch writes exact TAHAWY component values as strings, with per-component idempotency keys and held status | `commission_component_accruals` | Owner ledger/read models; no assumption that held means paid | Atomic creation is evidenced in source. Component accrual is not itself a fiat payout. |
| Referral pool reserve | Fulfillment inserts `commission_reserves` bucket `referral` with reason `held_for_review` for referral-tree + transaction-referral share | `commission_reserves`, `commission_referral_reserve_balances` | Settlement writer and reserve-balance guards | Reserve is a source fact; do not mutate its historical status to simulate consumption. Net pending/consumed balance is authoritative for current hold. |
| Registration ancestry | Attribution loader resolves verified ancestry from persisted edges; customer registration ancestry is explicitly excluded from commission snapshot; verified merchant ancestry is retained | Immutable attribution snapshot attached to settlement | Referral settlement plan / reward writer | Verified-only and fail-closed. Registration referral code text is not treated as proof of beneficiary eligibility. |
| Horizontal route attribution | Attribution loader validates order, allocation, route snapshot, contiguous hops, matching fulfillment evidence and merchant identities; source merchants are beneficiaries; terminal executing merchant is excluded unless it sourced an earlier hop | Snapshot `transactionReferral.routeParticipants` and `beneficiaryMerchantIds`; role evidence; transaction rewards | Settlement planner/writer and audit projections | A→B→C pays source merchants A and B, not terminal C; route evidence preserves all participants. |
| Vertical merchant ancestry | Merchant ancestry snapshots are separately validated; the geometric referral-tree planner and path contribution writer materialize verified merchant path rewards | `referral_tree_rewards`, referral tree path contributions, route/role evidence | Referral settlement ledger/read models | Customer ancestry is excluded. Merchant-only path and exact pool conservation require writer-level tests. |
| Referral reserve reclassification | `referral-settlement-writer.ts` builds expected settlement rows, executes one D1 batch via `executeD1BatchWithReadback`, then checks exact readback; existing settlement retries require matching idempotency key and exact readback | `commission_referral_settlements`, reserve reclassification rows, referral rewards, Budget Surplus entries, audit event | Reserve balance view and settlement audit | Static code shows idempotent readback-verified design. SQLite adapter tests do not establish live multi-isolate Cloudflare D1 behavior. |
| Association cohort | Fulfillment calculates Association pool and eligible exact canonical-product cohort; allocation conservation query totals association rewards + association reserve + surplus against source pool | `association_pool_rewards`, Association reserve, Budget Surplus | Association ledger/read models | Separate from referral writer. Do not assume referral reserve reclassification proves Association settlement complete. Exact-product eligibility and current cohort rules remain separate gates. |
| Budget Surplus | Destination entries are written only as part of the relevant source-family reclassification path; owner read API exposes private aggregate/detail records | `budget_surplus_entries` with source allocation, bucket and reason; separate TAHAWY surplus records | `getOwnerBudgetSurplusLedger` and `src/routes/developer.tsx` | Owner page displays actual returned entries/totals. A project-share exception flag/control is not proof of a complete project-share disposition/payment writer. |
| TAHAWY | Commission component accruals and surplus records retain exact integer/string quantities; conversion/issuance remains separate from live-currency settlement | TAHAWY-specific ledgers and source references | Owner ledger and future wallet consumers | Never infer fiat backing or payout from TAHAWY quantities. Separate conversion and issuance gates remain in force. |
| Currency / minor units | Fulfillment reads currency and `commission_basis_minor` from the order snapshot; formatting/read models derive display digits | Order snapshot and allocation currency fields | API and UI monetary formatting | P0-A remains upstream: source authenticity, currency precision/minor-unit metadata and immutable order-time snapshot lineage need full proof before monetary UI/runtime automation. |

## 2. Confirmed invariants

1. Commission allocation is created once per order under an accepted-order guard and unique order allocation; fulfillment is conditional on that allocation.
2. Commission components are split into four exact TAHAWY accruals and held; a held accrual is not a payout.
3. The combined referral share is held in a source reserve pending independently verified attribution.
4. Horizontal route beneficiaries derive from source/original merchants, not the terminal executor by default.
5. Customer registration ancestry is not commission attribution; verified merchant ancestry is the vertical path.
6. Referral settlement retries are idempotency-key checked and exact-readback verified.
7. The referral source reserve can remain historically `reserved` after full reclassification; the net balance view (gross, consumed, pending) is the balance control. Do not rewrite source status.
8. Association pool conservation is separate and must be reconciled independently.
9. Owner Budget Surplus UI is a read surface; visible controls/flags must not be mistaken for complete disposition or payout flows.
10. Existing test evidence described in the referral design is primarily SQLite-backed D1 adapter evidence, not live distributed Cloudflare D1 verification.

## 3. Open lineage gaps — ordered

### P0-A — currency source and immutable precision provenance
- Inventory every writer that creates or changes currency definitions and every order/product snapshot consumer.
- Prove that order creation snapshots amount, currency code, minor-unit precision and relevant definition/version; subsequent product/currency edits must not rewrite historical orders.
- Prove all commission, reserve, reversal, read-model and display paths consume the same immutable snapshot and never infer precision from a mutable registry or current formatter.
- Block money-moving or money-presenting automation until this lineage is closed.

### P0-B — source-family writer completeness
- Complete repository-wide writer/call-site inventory for project, referral-tree, transaction-referral, Association and Budget Surplus destinations.
- For each family, enumerate source event → allocation → reserve → reclassification → destination rows → reversal rows → read model → API → UI → tests.
- Verify no path can create a destination row without a source allocation and no source amount can be consumed twice.
- Keep Association reclassification distinct from referral reclassification.

### P0-C — reversal and terminal-state parity
- Trace partial/full reversal writers against every source-family destination and reserve balance view.
- Prove idempotency, bounded cumulative reversal, immutable source facts, rollback/readback, audit evidence and no negative net pending balance.
- Do not infer reversal completeness from referral-only writer tests.

### P1 — read model and UI parity
- For every monetary read API, identify its authoritative tables, joins, filters, role/tenant checks and state semantics.
- Add explicit states: held, pending verification, reclassified, reversed, unavailable, and not payable. Do not label any as paid without an external payment proof record.
- Ensure dashboard totals reconcile to ledger-level sums, with currency grouping and exact minor-unit formatting.
- Owner-only surfaces must remain server-authorized; merchant/customer surfaces must expose only their own permitted projections.

### P1 — operational verification
- Keep SQLite adapter tests distinct from live D1 concurrency/fault-injection evidence.
- Require exact-head CI for every source change; CI success verifies that commit only.
- Add end-to-end reconciliation fixtures covering allocation, four component accruals, reserve, verified attribution, destination, reversal, readback and API projection.

## 4. Safe parallel work packages

| Package | Domain | Can proceed now? | Dependency / boundary |
|---|---|---|---|
| FIN-LINEAGE-01 currency writer/snapshot inventory | Architecture / finance | Yes, read-only | P0-A; no writes |
| FIN-LINEAGE-02 referral writer/reversal call-site inventory | Finance / QA | Yes, read-only | Preserve current writer; no payout |
| FIN-LINEAGE-03 Association source/destination inventory | Finance | Yes, read-only | Separate source family; no settlement changes |
| FIN-LINEAGE-04 read API and role/tenant map | API / security | Yes, read-only | No API/UI behavior changes |
| FIN-LINEAGE-05 ledger-to-dashboard reconciliation tests design | QA / UX | Planning only | Frozen DTO and currency contract required before implementation |
| FIN-LINEAGE-06 financial UI state mapping | Design / UX | Yes, review only | Do not change UI or CSS until surface contract freeze |

## 5. Explicit non-claims

- This matrix is not proof that every repository writer has been found.
- It does not claim all Association or project-share entitlement paths are implemented.
- It does not authorize payout, reserve release, live-currency conversion, TAHAWY issuance, production migrations, financial writer changes, merge or deployment.
- No financial rule or owner policy is changed by this document.

## 6. Next audit action

Continue with a repository-wide call-site and migration inventory for each source family, beginning with P0-A currency precision provenance, then referral partial/full reversal parity, then the independent Association and project-share paths. Update this matrix only with exact file/commit evidence and keep tested versus static-only findings separate.

## 7. P0-A currency precision provenance — focused source-chain confirmation

A follow-up comparison against the existing P0-A evidence documents on the inspected PR #72 branch narrows the upstream blocker:

- Product creation currently writes EGP and derives `price_minor` with a literal two-digit exponent. This is an application constant, not a persisted versioned currency definition.
- Order creation snapshots integer price, quantity-derived totals, commission basis and currency under stock/price compare-and-swap, but does not snapshot `currency_minor_digits` or a currency-definition release ID.
- The order immutability guard therefore protects the commercial values that exist, but cannot protect missing precision provenance.
- Fulfillment copies currency and commission basis into `commission_allocations`, but no source-time precision/release tuple is present there.
- Minor-unit descendants (referral reserve, referral/transaction rewards, Association rewards, reclassification and Budget Surplus) consequently cannot inherit a source-time precision release from the allocation.
- FX conversion records preserve source/target minor digits and immutable rate-snapshot identity, but not the source/target currency-definition release IDs. Existing FX settlement rejection must remain in both application and database layers.
- TAHAWY aggregation currently groups by currency code + minor digits; it cannot distinguish two immutable definition releases with the same code/exponent.
- Partial-reversal validation can compare a supplied release ID to the original earning's release ID, but the helper does not authenticate registry membership and the production reversal writer/persistence path is not established by that helper.

This confirms P0-A is a cross-layer provenance gap, not merely a missing field on a TAHAWY aggregation claim.

### Required rollout order (no implementation authorized by this audit)

1. Approve and document the authoritative currency-definition source, immutable release identity, lifecycle/suspension semantics and permitted currency scope.
2. Add nullable source-time precision/release snapshots to products and orders; require them for new records while leaving historical unknown rows nullable and fail-closed.
3. Extend product/order immutability and order compare-and-swap to cover the exact currency/digits/release tuple.
4. Copy the tuple into commission allocations and include it in immutable allocation facts.
5. Propagate/validate the tuple through all minor-unit descendants, FX legs and TAHAWY aggregation context; do not resolve it independently in child writers.
6. Extend exact retry, ambiguous-write readback and reversal equality to compare the full tuple.
7. Only then consider precision-dependent reversal implementation; preserve FX settlement rejection and all existing reserve/terminal-state guards.

Existing focused evidence documents:
- `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` (in-progress writer inventory).
- `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md` (design contract, not implemented).
- `docs/CURRENCY-PRECISION-PRODUCT-ORDER-ALLOCATION-TRACE.md` (bounded product → order → allocation trace).
- `docs/CURRENCY-RELEASE-PROVENANCE-IMPLEMENTATION-GAP.md` (FX and TAHAWY release-identity gap).
- `docs/CURRENCY-PRECISION-RETRY-REPLAY-REVERSAL-AUDIT.md` (retry/readback/reversal boundary).

**Status:** source/doc comparison only. No currency registry, schema, writer, migration, conversion, reversal, settlement, payout or UI behavior was changed. Existing historical rows must not be backfilled with assumed EGP/2 or invented release IDs.

## 8. Follow-up correction and exact source evidence — 2026-11-10

A targeted source re-read adds two important precision points and corrects an older progress-note conclusion.

### 8.1 Product and order currency snapshot

- `createProduct` in `src/lib/api/commerce.functions.ts` currently writes literal currency `EGP` and converts the entered major amount using `majorToMinorUnits(data.price, 2)`. Its validator also checks with literal precision `2`. This is an EGP-specific hard-coded product writer, not a general currency-definition registry.
- `placeOrder` reads the product's `price_minor` and `currency`, then atomically snapshots unit price, total, commission basis and currency into `orders` under the product price/currency compare-and-swap. It does not persist a source-time minor-digit value or immutable currency-definition release ID.
- `getCurrencyMinorDigits` resolves precision from the current runtime's `Intl.supportedValuesOf('currency')` and `Intl.NumberFormat(...).resolvedOptions()`. It fails closed if runtime metadata is unavailable, but runtime metadata is not an immutable, versioned source-time release and cannot reconstruct a historical product/order definition.
- Thus the issue is not simply that every path assumes two digits: the product writer is explicitly EGP/2, while conversion paths can resolve precision from current runtime metadata. Neither mechanism supplies a common immutable currency-definition release snapshot across the order and all descendant ledgers.

### 8.2 Referral beneficiary writer — correction to historical note

The older 2026-10-27 daily progress note said no beneficiary-level referral reward writes had been found in the fulfillment API file. That statement was limited to the fulfillment handler and should not be read as a repository-wide absence. The later source branch contains a dedicated `src/lib/commerce/referral-settlement-writer.ts` that constructs and persists `referral_tree_rewards`, path contributions, `transaction_referral_rewards`, route-role evidence, referral Budget Surplus entries and reserve reclassifications in a readback-verified settlement batch. This establishes a dedicated referral settlement writer on the inspected branch. It does not establish that Association, project share or other families use that writer, nor that rewards have been paid out.

### 8.3 Exact evidence references

- `src/lib/api/commerce.functions.ts` — blob `8466f381fe78f9db6fa9894e2f6ca11bdffe2b0c`: createProduct literal EGP/2; placeOrder product price/currency snapshot; fulfillment and Association allocation/reconciliation.
- `src/lib/commerce/currency-minor-units.ts` — blob `42ec5715cf92456f025e692be7e586b21b328f0e`: runtime Intl precision resolution, fail-closed on unavailable metadata.
- `src/lib/commerce/referral-settlement-writer.ts` — blob `c0f0619fb769d4cd849be2f91f6f51af2be5a3d7`: dedicated referral beneficiary settlement writer and destination construction.
- `docs/DAILY-PROGRESS-REPORT.md` — blob `acb214d7c08806599f9161ae5958b55bf38f4154`: historical limited-scope note requiring the correction above.

**Updated finding:** P0-A requires one approved immutable currency-definition release contract, applied to both the EGP-specific product entry path and runtime-derived conversion paths. The referral beneficiary writer exists; remaining questions are full family coverage, reconciliation/reversal parity and payout authorization.

## 9. Read-model and currency-registry cross-reference — 2026-11-10

The deeper existing P0-A documents contain additional source evidence that should be treated as part of this matrix rather than repeated as an implementation task:

- `docs/CURRENCY-PRECISION-REGISTRY-PLAN.md` records the owner-approved listing lifecycle: verified existing listings remain on their pinned release unless explicitly suspended; unknown legacy listings remain readable but cannot create precision-dependent orders. The SIX candidate artifact is suitable as an internal parser/schema fixture only; source-use/legal and final release approval remain open.
- The same registry plan records runtime precision call sites for reporting conversions, shared conversion persistence, and TAHAWY claim creation. They currently use runtime Intl precision; no immutable currency-definition release identity is inherited from the original order/earning.
- `docs/CURRENCY-PRECISION-READ-MODEL-PRESENTATION-AUDIT.md` records that storefront/dashboard formatters divide by 100 and fix two fraction digits; merchant sales KPI aggregates `total_minor` into one scalar without grouping by currency; Budget Surplus and TAHAWY aggregation DTOs omit full release identity. These are latent multi-currency activation blockers while current product creation remains EGP-only, not proof that current EGP-only totals already mix currencies.
- Required monetary DTO identity remains the complete tuple `(currency, currency_minor_digits, currency_definition_release_id)`; aggregate totals must partition by the full tuple. Unknown legacy tuples must remain explicitly unknown and excluded from precision-dependent totals, not silently rendered as EGP.
- `docs/CURRENCY-PRECISION-MIGRATION-CONTRACT.md` records the canonical proposed names `currency_definition_releases`, `currency_definitions`, `currency_definition_release_events`, and `currency_definition_release_id`. Older illustrative names are historical examples, not a second schema proposal. The persisted legacy-unknown enum name must be selected once before migration; no duplicate statuses.

**Disposition:** this audit confirms architecture and UI/read-model contracts are already documented in the source branch; they remain design evidence, not implementation. Do not duplicate schema proposals or create a second temporary DTO contract. Freeze one canonical contract after source/legal release governance and owner review.


## 4. Expanded TAHAWY source-family inventory — fulfillment writer and destination coverage

The fulfillment writer and migrations 0063–0069, 0071–0072 were traced together. This section distinguishes a source accrual from a beneficiary destination or completed disposition.

| Component | Immutable allocation / accrual source | Destination evidence found | Confirmed gap / boundary |
|---|---|---|---|
| Project share (50%) | `commission_allocations.project_share_tahawy` and held `commission_component_accruals(component_key='project')` | No project-beneficiary TAHAWY destination or project-share TAHAWY disposition writer was identified in the bounded migration and fulfillment trace. Owner project-share exception setting is a policy control, not proof of an allocation/payment destination. | Preserve the component accrual. Owner must define whether this is retained directly in the project ledger, assigned to a project account, or otherwise dispositioned; do not manufacture a destination. |
| Referral tree (20%) | `commission_allocations.referral_tree_share_tahawy` and held component accrual | `referral_tree_rewards.amount_tahawy` exists; pure planner `buildReferralTreeTahawyPlan` computes merchant-only distribution and surplus/remainder | Production referral settlement writer was not shown invoking the TAHAWY planner or atomically writing its outputs. Minor-unit writer success does not prove TAHAWY destination conservation. |
| Transaction referral (20%) | `commission_allocations.transaction_referral_share_tahawy` and held component accrual | Minor-unit `transaction_referral_rewards` and route-role evidence exist. No TAHAWY beneficiary amount/destination table or dedicated writer was identified. | Beneficiary cohort, terminal executor exclusion, route-less case, remainder/held destination, reversal pairing and aggregation eligibility require a product/owner contract. |
| Association (10%) | `commission_allocations.association_share_tahawy` and held component accrual | `association_reward_tahawy` plus `budget_surplus_tahawy_entries` for the floor remainder; both have source identity and pool guards | Fulfillment/recovery does not yet prove exact downstream TAHAWY sum equality across reward rows + Association surplus + explicit held residual. |
| Agency / other future commission family | No agency component key in the four-component allocation/accrual schema; the accrual table permits only project, referral_tree, transaction_referral and association | No agency TAHAWY destination or agency component writer identified in this bounded migration inventory | Do not imply agency is included in the 50/20/20/10 split. If agency is a future subsystem, it needs an explicit owner-approved allocation/rule version and source-family contract before implementation. |

### Fulfillment writer invariant actually established

The current fulfillment SQL checks that exactly four component-accrual rows exist and that each component row matches its corresponding immutable allocation TAHAWY amount. It separately verifies the minor-unit referral and Association conservation equations. The inspected guard does **not** establish exact TAHAWY destination equality for referral-tree, transaction-referral, or Association, nor a final project-share disposition. Four matching source accrual rows are source completeness, not downstream destination completeness.

The Association remainder writer is conditional on the expected number of Association TAHAWY reward rows; when no eligible Association beneficiary exists, the parent component can remain held. This is not proof of a complete all-state Association projection equation. The same caution applies to any source family whose downstream writer has not been shown.

### Required owner decisions, only where a destination is genuinely undefined

1. **Project share TAHAWY:** confirm its authoritative retained destination/accounting representation and any future owner withdrawal or conversion boundary. Until confirmed, keep it as an immutable held source accrual with no inferred payout.
2. **Transaction-referral TAHAWY:** confirm beneficiary eligibility and destination/remainder semantics before adding a table or writer. Existing minor-unit route rewards are not a sufficient proxy.
3. **Agency:** confirm whether agency is in scope as a distinct commission component at all. Do not add a fifth component or reallocate existing weights by inference.

**Disposition:** this is a source/schema/writer inventory only. No allocation, reward, reserve, surplus, entitlement, payout, reversal, policy, migration or runtime code was changed.


## 5. Owner ledger read-surface cross-check

A focused inspection of `getOwnerBudgetSurplusLedger` and `src/routes/developer.tsx` narrows the project-share UI finding:

- The owner page reads and displays `budget_surplus_entries` and `budget_surplus_tahawy_entries`; it does not read `commission_component_accruals` or present the held project-share TAHAWY source accrual as a project balance in the inspected implementation.
- The page also reads `owner_policy_settings.project_share_exception` and its audit events. That control is an audited policy toggle, not a project-share ledger, destination account, withdrawal, or payment.
- The owner read API uses `currentUser()` and then obtains the database separately; it does not explicitly pin the owner identity check and ledger reads to the same `first-primary` session. This repeats the session-consistency gap already recorded in the API-to-writer inventory; no claim is made that the endpoint is exploitable, only that the required same-session proof is absent.
- The API returns the most recent 500 rows and aggregate counts; its current bounded projection is not an exhaustive accounting reconciliation interface.

**Next control:** before treating the developer page as an authoritative project financial cockpit, pin authentication, owner binding, policy/audit reads and ledger reads to one first-primary session; add an explicit read model for source accruals and their downstream destinations with exact decimal-string reconciliation. Keep this read-only until the shared UI contract and P0-A are frozen.


## 6. Direct order-sale and agency family boundary — focused source trace (2026-11-10)

### Direct sale is the order-fulfillment source, not a separate commission component

The inspected production path in `src/lib/api/commerce.functions.ts` creates one `commission_allocations` row for an accepted order, transitions that order to `fulfilled`, writes the four `commission_component_accruals` rows and creates the minor-unit referral/Association reserve and reward projections in the same fulfillment batch. The allocation is order-keyed and snapshots the existing four-part 50/20/20/10 rule. The bounded source trace found no separate `direct_sale` component key, direct-sale beneficiary ledger, or independent direct-sale commission writer. Therefore, "direct sale" is currently the ordinary merchant order/fulfillment origin of the shared commission allocation, not a fifth component and not a separately evidenced entitlement family.

### Agency is not represented in the active commission model

Migration `0064_fixed_commission_components_and_referral_ledgers.sql` defines the two referral minor-unit destination ledgers and the four-part allocation snapshot. The inspected component-accrual and TAHAWY allocation code recognizes only `project`, `referral_tree`, `transaction_referral`, and `association`. No agency component key, agency beneficiary ledger, or agency writer was found in the bounded source/migration/test trace. This does not prove that no agency concept exists elsewhere in the product; it establishes that agency is not an evidenced component of the current commission writer.

### Fulfillment/recovery reconciliation boundary

The fulfillment guard and its recovery readback verify:
- exact four component-accrual row count and equality of each component source accrual to its allocation TAHAWY amount;
- minor-unit referral reserve + tree rewards + transaction-referral rewards + referral Budget Surplus equals the aggregate referral share;
- minor-unit Association rewards + Association reserve + Association Budget Surplus equals the Association pool.

They do **not** prove TAHAWY destination equality for the four components. Association reward/remainder rows are written during fulfillment, but the final guard/readback only checks the TAHAWY source accrual row against the allocation; it does not reconcile Association TAHAWY rewards + Association TAHAWY surplus + explicit held residual to the Association TAHAWY allocation. Referral-tree TAHAWY remains a planner without production-writer integration; transaction-referral TAHAWY has no beneficiary destination; project share remains a held source accrual without an identified final destination.

### Classification

| Family | Current evidenced origin/writer | Financial classification |
|---|---|---|
| Direct order sale | Accepted order → fulfillment allocation | Existing order commission source; not a separate component |
| Project | Four-component allocation + held project accrual | Source accrual only; no final destination/disposition writer established |
| Referral tree | Dedicated minor-unit settlement writer; separate pure TAHAWY planner | Minor-unit destination exists; TAHAWY production destination unproven |
| Transaction referral | Dedicated minor-unit settlement writer and route-role evidence | Minor-unit destination exists; TAHAWY beneficiary destination absent in bounded trace |
| Association | Fulfillment minor-unit and TAHAWY reward/surplus writers | Minor-unit conservation guarded; TAHAWY exact downstream equality not established |
| Agency | No active component/writer found in bounded trace | Future/undefined; do not add weight or fifth component by inference |

**Next action:** keep the current four-component policy unchanged. Do not create a direct-sale fifth component or an agency component. First freeze the missing TAHAWY destination/held-residual contracts and P0-A currency provenance; then implement only the owner-approved reconciliation/readback work. No financial runtime code, schema, policy, entitlement or ledger changed in this audit.


## 2026-11-10 — Fulfillment readback predicate parity audit

A line-by-line comparison of the production accepted-order fulfillment guard, the already-fulfilled replay branch, and the commit-then-throw recovery readback in `src/lib/api/commerce.functions.ts` confirms that all three boundaries currently enforce a common subset:

- the fulfilled order and its order-linked allocation are present;
- the commission allocation event is present at the relevant boundary;
- exactly four component accrual rows exist, with each of the four named component keys matching its immutable allocation TAHAWY source amount;
- referral minor-unit reserve balance + tree rewards + transaction rewards + referral Budget Surplus equals the allocation referral minor-unit share;
- Association minor-unit rewards + Association reserve + Association Budget Surplus equals the allocation Association minor-unit pool;
- required stockout route intent/fulfillment evidence is present and tied to the allocation/snapshot.

The same three boundaries do **not** verify any of the four TAHAWY downstream destination equations. In particular, Association TAHAWY reward + Association TAHAWY surplus is written during fulfillment, but the fulfillment sentinel, recovery readback and already-fulfilled replay predicate do not sum those destination rows or compare them with `association_share_tahawy`. The source component row check proves only that the immutable Association accrual exists. The other three components likewise remain source-only at these boundaries.

This establishes a precise coverage classification:

| Readback boundary | Four TAHAWY source accruals | Minor-unit referral + Association conservation | TAHAWY destination conservation |
|---|---:|---:|---:|
| Fulfillment batch sentinel | Yes | Yes | No |
| Commit-then-throw recovery readback | Yes | Yes | No |
| Already-fulfilled replay validation | Yes | Yes | No |

**Required closure:** after the destination/held-residual contracts and P0-A provenance are frozen, use one allocation-scoped readback predicate (or mechanically equivalent shared query contract) for all three boundaries. It must validate exact decimal-string equations for each approved destination, preserve explicit unresolved/held states for project share and transaction referral, and fail closed on duplicate, missing, wrong-allocation, wrong-component or malformed rows. Do not silently change the existing production predicates before the contracts are approved.

**Evidence boundary:** static inspection of the three production SQL predicates only. No query, writer, migration, test or financial state changed; no local or hosted D1 execution is claimed.


## 2026-11-10 — Referral Tree TAHAWY writer-to-claim parity audit

The current-head trace sharpens the referral-tree TAHAWY gap: migration 0071 adds `referral_tree_rewards.amount_tahawy` with default `'0'` and immutable-update protection, but the production referral settlement writer's expected rows, fixed bulk INSERT allowlist, INSERT column list, exact readback SELECT and readback comparison keys all omit that field. Consequently, rows produced by this writer path retain the zero default, and the aggregation-choice API's positive-decimal source guard rejects them as TAHAWY claims. The pure `buildReferralTreeTahawyPlan` computes beneficiary shares, fractional remainder and unearned amount but is not invoked by this writer and has no corresponding persisted TAHAWY surplus/held destination in this settlement path.

This does not invalidate the existing minor-unit referral settlement: that writer persists and readback-verifies its minor-unit rewards, route evidence, reserve reclassifications and minor-unit surplus. It does mean that minor-unit settlement success must not be presented as Referral Tree TAHAWY entitlement settlement or claimability. Required equation: `SUM(referral_tree_rewards.amount_tahawy) + SUM(referral TAHAWY surplus) + explicit held residual = commission_allocations.referral_tree_share_tahawy`.

Implementation remains blocked on the owner-approved TAHAWY destination/held-residual contract and P0-A currency provenance. No schema, writer, API, claim, payout or financial state was changed; no tests were executed.


## 2026-11-10 — Transaction Referral TAHAWY remains a held source component

The immutable allocation/component-accrual layer includes `transaction_referral_share_tahawy`, but the inspected settlement writer and destination schema do not produce per-merchant transaction-referral TAHAWY entitlements. Existing transaction-referral reward and route-participant rows represent minor-unit allocations only. The generic TAHAWY surplus table's component-key allowance is not a writer or a disposition policy. The aggregation claim book/API currently accepts only Association and Referral Tree source types, so transaction-referral TAHAWY is not claimable through the approved route. Keep its source accrual held; do not infer horizontal recipient eligibility or a terminal executor. The owner must decide cohort, route-role exclusions, no-route/no-beneficiary treatment, apportionment/remainder, claim and reversal semantics before implementation.

Required eventual source/destination equation: `transaction-referral beneficiary TAHAWY + transaction-referral TAHAWY surplus + explicit held residual = allocation.transaction_referral_share_tahawy`. Until then, minor-unit settlement success is not evidence of TAHAWY destination settlement.
