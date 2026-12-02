# SWENETR — Canonical Policy to Architecture Traceability

**Reconciled:** 2026-12-03  
**Policy authority:** [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md)  
**Integration reference:** PR #218, branch `feat/issue-217-v4-pending-promotion-20261128`  
**Status:** Architecture mapping and source-level review. This document does not imply production readiness, hosted D1 acceptance, financial activation or release approval.

> This document translates owner-approved policy into bounded-context obligations. It does not create or amend business policy. If source, migration, test, UI or historical documentation conflicts with the canonical baseline, block the affected new-write path and reconcile it; do not infer approval from implementation.

## 1. Architecture-wide enforcement rules

1. Policy selection is server-owned and versioned. A client, UI route, agent, fixture, source constant label or historical document cannot select or reinterpret a financial policy.
2. Order commercial facts are immutable snapshots: seller-accepted unit price, quantity, merchandise gross, currency and approved currency-definition/precision version. Shipping, taxes, administrative fees and platform discounts are outside the commission basis.
3. The commission source is 250bp of qualifying merchandise gross. Payer responsibility is 125bp buyer and 125bp seller. Destination allocation is a separate axis: project 50%, Association 10%, horizontal 20%, vertical 20%.
4. Horizontal and vertical pools are independent. No cross-mechanism transfer is permitted. Verified absence may be resolved only inside its own pool; incomplete or unverified evidence is held.
5. The executing buyer and seller principals are excluded from referral entitlements. Horizontal entitlement is merchant-only; buyer participation in vertical ancestry does not create horizontal entitlement.
6. TAHAWY calculations use exact integer/BigInt arithmetic and canonical decimal persistence where needed. No floating-point money arithmetic, implicit FX conversion or parallel commission journal.
7. All financial state changes are append-only, atomic and idempotent. Original order, commission and ledger facts are never rewritten by cancellation, reversal or later policy changes.
8. A CI pass, source presence or SQLite test is not hosted D1, Termux/device, production, funded settlement or payout acceptance.

## 2. Policy-to-domain mapping

| Policy area | Owning bounded context | Required command / persistence boundary | Acceptance evidence required |
|---|---|---|---|
| Order price and gross snapshot | Commerce / Orders | Authenticated order placement; immutable accepted merchandise value, quantity, currency and precision snapshot | Price/quantity immutability, retry identity, currency-version and gross conservation tests |
| 250bp commission and 125/125 payer split | Commission | One central commission engine; per-order-line calculation from accepted merchandise value; exact payer amounts | BigInt/TAHAWY conservation, payer isolation, line aggregation, no whole-minor-unit payer liability; order/customer API and buyer/merchant UI precedence for exact TAHAWY values; historical fallback remains version-bound |
| Default-closed launch gate | Commission lifecycle / Orders | Protected server setting; OFF permits ordinary order acceptance without commission snapshots; fulfillment remains blocked until same-order activation | Missing/invalid setting fail-closed; snapshotless fulfillment rejection; compare-and-set activation and replay tests |
| Project 50% / Association 10% | Commission destinations / Association | Versioned destination plan bound to immutable order and source commission; candidates are loaded from exact canonical identity, active Association membership, active non-deleted in-stock listings, and exact-product fulfilled-sales history | Exact component totals, verified identity timestamp, at least three fulfilled exact-canonical-product sales, seller exclusion, one candidate per merchant, verified absence vs unverified hold |
| Vertical 20% | Referral / Registration tree | Resolve actual verified ancestry independently on merchant and buyer sides; exclude executing principals | Root-to-leaf 1:2:4:8 weighting, two-sided 10/10 split, sole verified side may receive 20%, both absent to Budget Surplus, incomplete evidence held |
| Horizontal 20% | Referral / Merchant routing | Order-bound stockout/reroute path; exact canonical product; merchant-only participants | Three prior exact-product qualifying sales, route integrity, executing merchant excluded, no buyer entitlement, no-path amount to Budget Surplus |
| Budget Surplus | Financial ledger / Budget control | Separate append-only disposition with component, reason, source, amount, policy version and evidence; linked correction request and independent owner approval/reversal commands | Atomic/idempotent posting and correction; requester ≠ approver; exact source snapshot and cumulative reversal caps; cash-minor and TAHAWY domains never mix; original source immutable; funded posting remains a separate gate |
| TAHAWY precision | Money arithmetic / Currency registry | Currency-bound TAHAWY source amount; BigInt calculation; canonical decimal persistence | Precision/version binding, no cross-currency addition, no REAL/Number arithmetic, exact remainder behavior |
| Partial cancellation / reversal | Orders / Inventory / Commission | Customer and merchant use distinct authenticated controls; customer partial cancel is immediate without merchant approval; merchant acts only on merchant-owned order. Pre-fulfillment adjustment is append-only and idempotent. One atomic D1 batch inserts adjustment/evidence, restores stock and appends the actor-bound event | Exact remaining-quantity bound with at least one unit left; authenticated actor/order binding; same-key replay without second stock restore; original order/price/quantity/commission/TAHAWY snapshots unchanged; exact TAHAWY payer delta and per-side conservation; no existing pending vault or posted allocation; failed writes roll back through sentinels |
| Agent authority | Agent control plane | Read-only query or explicit domain command; immutable approval/effect evidence; least privilege | Authorization predicate coverage, lease/dispatch/workload/grant/policy guards, audit append-only behavior |
| FX display | Product display / Currency data | Indicative CBE USD-EGP display conversion only; never mutates order currency or commission source | Freshness/source disclosure, no FX influence on financial writes |

## 3. Current source routing and implementation classification

The following identifies the reviewed PR #218 source layout. “Source present” is not synonymous with end-to-end acceptance.

- **Orders:** `src/lib/api/order.functions.ts` owns order placement, order snapshots and the default-closed gate boundary. `src/lib/api/order-fulfillment.functions.ts` owns fulfillment-side validation and the pending evidence boundary.
- **Partial cancellation command:** `src/lib/api/order-partial-cancellation.functions.ts` scopes the order query using the authenticated `currentUser()` role and matching customer/merchant foreign key; rejects actors outside those roles and orders outside `pending|accepted`; binds replay to the same actor, role, order, quantity and reason. The original order snapshot and its hash are retained; each adjustment stores its own canonical evidence/hash and exact TAHAWY payer deltas. A single D1 batch inserts the adjustment, restores stock, appends the actor-bound `partially_cancelled` event and uses NOT-NULL sentinel statements to force rollback on any failed conditional write. The current gate-closed shape is zero basis sentinel + V1 tree/distribution; the known pre-0316 legacy shape is NULL basis + NULL tree/distribution. Mixed NULL-basis/V1 state is rejected by source validation so the API does not attempt a batch that migration 0316 would reject. The separate full-cancellation command remains separate. `tests/partial-order-cancellation.test.ts` now pins both sentinel shapes and the exact TAHAWY snapshot/delta invariants; it is a source-contract test, not runtime D1 acceptance.
- **Commission engine:** `src/lib/commerce/commission-engine.ts` is the central commission calculation boundary. `snapshotCommissionOrderPayers` derives the immutable exact TAHAWY snapshot from the same accepted line gross; the canonical rate is 2,500,000 TAHAWY per gross minor unit, with equal 1,250,000 TAHAWY payer shares. `order.functions.ts::orderPayerResponseFields` suppresses whole-minor payer/payable/net projections when this exact snapshot is present and returns TAHAWY amounts; `customer-orders.functions.ts::withExactPayerPayables` independently validates equal shares and derives exact TAHAWY payable/net. The buyer preview in `src/routes/index.tsx` prefers exact TAHAWY values, and `src/routes/dashboard.tsx` shows exact seller TAHAWY commission/net with a historical-label fallback only when those snapshots are absent. Whole-minor compatibility fields are not authoritative payer liabilities or entitlement inputs. Preserve historical version-specific reads. No parallel commission calculation path should be introduced.
- **Referral planning and pending persistence:** `src/lib/commerce/referral-v4-settlement-plan.ts` is the current independent-pool planner. `src/lib/commerce/commission-pending-referral-v4-writer.ts` builds both currency-minor and exact-TAHAWY pending persistence plans (`buildPendingReferralV4CurrencyPersistencePlan` / `buildPendingReferralV4TahawyPersistencePlan`). `order-fulfillment.functions.ts` derives both from the same immutable pending-vault source pools, binds them to the same canonical referral evidence JSON/SHA-256, appends both statement sets to the same D1 `db.batch` as the vault, order fulfillment, V2 destination snapshot and TAHAWY plan, and requires both V4 commit-marker statements to report changes before returning success. Migration `0308_referral_v4_pending_tahawy_plans.sql` defines the TAHAWY plan/line/commit persistence guards; `tests/referral-v4-tahawy-pending-persistence.sqlite.test.ts` exercises populated SQLite commit gating, exact large decimal-text amounts, immutability and rollback on mismatch. The exact V3 evidence-rule identifier `referral-channel-v3-sole-available-mechanism-transfer` is retained as an immutable evidence-schema/provenance marker only; `referral-v3-order-evidence.ts` explicitly states that it grants no V3 cross-mechanism transfer permission. The V4 planner allocates the vertical and horizontal pools independently. The populated-SQLite test covers missing-commit rollback across both unit domains, matching evidence digests, duplicate replay in each domain, exact large TAHAWY decimal text, immutability and source-pool mismatch. This establishes source integration and authored SQLite regression coverage, not a current exact-head test pass, hosted D1 acceptance, funded posting or promotion. V2/V3 transfer helpers/readers remain historical compatibility and replay-only; they must not be selected for new-policy allocations.
- **Launch-gate storage semantics:** `migrations/0316_closed_commission_gate_uses_zero_basis_sentinel.sql` is the forward correction for closed-gate order inserts. `commission_basis_minor=0` is a storage sentinel only. It is not gross, commission basis, commission amount or entitlement; the other commission and payer snapshots remain absent.
- **Budget Surplus:** `src/lib/api/budget-surplus.functions.ts` separates correction request from owner approval. `requestMyBudgetSurplusCorrection` accepts only an authenticated non-owner, snapshots the exact cash-minor or TAHAWY source identity/amount, checks canonical positive amount and source cap, and writes only an append-only request/event. `approveOwnerBudgetSurplusCorrection` requires owner authority, a distinct requester, explicit confirmation, revalidation of the exact original source and one atomic approval + linked reversal + terminal-event batch with persisted read-back. `getMyBudgetSurplusCorrectionRequests` and `getOwnerBudgetSurplusLedger` are read-only. `src/routes/developer.tsx` exposes the request/review interface. These operations do not edit the original source, move cash, promote pending entitlements or pay out funds; source-level presence and focused tests do not imply runtime/hosted D1 acceptance.
- **Agent approval D1 guard decomposition:** `migrations/0326_split_agent_approval_owner_authority_guards.sql` replaces the oversized 0195 BEFORE INSERT authorization guard with six narrower guards. The test setup applies 0326 after 0325 and asserts the six trigger names, critical predicates, absence of the oversized trigger and preservation of the AFTER INSERT decision-transition trigger. The source-level predicate audit found each original authorization predicate represented. Hosted D1 execution remains unverified.
- **Architecture governance:** `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` is the controlling dependency-ordered execution queue. Historical architecture inventory files are not active priority authority.

## 4. Commission gate state machine

| State | Order creation / merchant acceptance | Commission snapshot | Fulfillment | Permitted transition |
|---|---|---|---|---|
| Gate OFF | Allowed under ordinary commercial guards | Absent; zero basis sentinel only where required by storage guards | Blocked | Owner-authorized gate opening may activate the same accepted order |
| Gate ON for new order | Allowed | Current versioned 250bp / 125bp+125bp snapshots | Only after all normal order and commission evidence guards pass | Normal guarded lifecycle |
| Existing accepted order, gate later opens | No replacement order required | Same-order compare-and-set activation; preserve commercial facts | Only after activation and exact validation | One-way snapshot-required 0→1 |
| Missing/invalid/unavailable protected setting | Ordinary order behavior remains fail-closed for commission | No commission snapshot | Snapshotless fulfillment blocked | No implicit enablement |

The gate controls preview/snapshot creation and is not a settlement switch. Pending evidence, funded journal posting, reserve release, settlement/reversal and payout are separate authorization and acceptance boundaries.

## 5. Cross-domain invariants

- **Source conservation:** buyer payer amount + seller payer amount = total commission source in exact TAHAWY precision.
- **Destination conservation:** project + Association + horizontal + vertical dispositions = the same commission source, with held amounts and Budget Surplus explicitly represented; no duplicate debit or credit.
- **Independent referral pools:** horizontal absence never increases vertical; vertical absence never increases horizontal. Incomplete evidence is held, not treated as absence.
- **Identity:** exact canonical product and actual order-bound route/ancestry evidence are required. Similarity, referral code, attempt count or timestamp proximity cannot replace identity.
- **Principal exclusion:** executing buyer/seller cannot be paid a referral entitlement from their own transaction.
- **Snapshot immutability:** price, quantity, currency, policy and original commission facts remain unchanged after cancellation, refund, reversal or later policy change.
- **Budget Surplus correction:** never edit/delete the original surplus source. A correction request snapshots source kind/ID, allocation, component, currency and original amount; a distinct owner approves it. Approval, source-linked reversal and terminal event are atomic/idempotent/append-only. Only a terminal `reversed` event by the recorded approver with the exact linked reversal counts toward netting; cumulative reversals cannot exceed the original source, and cash/TAHAWY remain separate.
- **Atomic cancellation:** remaining quantity, inventory, commission effect and append-only cancellation evidence commit together and are idempotent.
- **No parallel journal:** V4 rows are evidence projections bound to existing canonical journal source rows. Do not write a second economic journal entitlement for the same source.

## 6. Historical compatibility boundaries

The following are not current new-write rules: 1% commission; buyer-pays-full-2.50%; 13/12 integer-minor payer approximation; 4:2:1 registration weighting; customer horizontal referral; V2/V3 cross-mechanism transfer; old 50/40/10 destination allocation; and any unapproved TAHAWY-to-SWENETR/FX conversion.

Preserve old migrations, policy identifiers, order snapshots, allocations and ledger rows. Historical readers may interpret a record only under its recorded immutable version. Do not edit history to make it appear current.

## 7. Dependency-ordered work and gates

1. **P0 — Resolve #202/#218 divergence:** reconcile all shared code/migration/test conflicts; preserve #218 as the reviewed implementation winner where the overlap audit supports it; reconcile #202-only policy documents into this canonical source rather than copying stale status snapshots.
2. **P0 — Verify commission gate:** test closed-gate order insert, zero sentinel, snapshot absence, fulfillment rejection and same-order activation against the current migration chain.
3. **P0 — Verify D1 guard migration 0326:** execute the full migration chain in a D1-compatible environment; retain all authorization predicates and trigger transition behavior.
4. **P0 — Financial conservation:** prove the 250bp source, 125/125 payer split and 50/10/20/20 destinations independently and together using exact arithmetic.
5. **P0 — Referral isolation and pending persistence:** prove independent horizontal/vertical evidence, verified-absence vs held semantics, principal exclusion and historical replay isolation; verify currency-minor and exact TAHAWY V4 plans share one evidence snapshot and commit atomically with the vault. Then separately prove canonical-journal promotion, funded Budget Surplus posting, reserve release, settlement/reversal and exactly-once recovery; none is implied by pending-plan persistence.
6. **P0 — Cancellation/reversal integrity:** prove role limits, atomic stock/quantity/commission updates, append-only compensation and idempotent concurrency.
7. **P1 — Domain/agent/UI parity:** map every visible amount/control and every agent capability to one authorized command/query and canonical policy rule.
8. **P1 — Full verification:** exact-head CI, Termux full suite, local D1 migration/rollback/restore, hosted D1 and required Worker/browser journeys must be recorded independently.
9. **P2 — Release acceptance:** legal/accounting/security/accessibility review, full authenticated E2E and explicit owner release authorization.

## 8. Exact integration checkpoint — 2026-12-03

- PR #218 code/test-bearing predecessor `bc72cc129c33a625cdc000933c9d8aa93b5628f8` passed CircleCI at its exact head. The subsequent documentation commit `7288a1676115a196e51c174e400c15faf2d9d17b` also reports `ci/circleci: verify = SUCCESS`; GitHub Actions pull_request runs for that exact SHA: none recorded.
- **V4 pending persistence source reconciliation:** the current #218 order-fulfillment path now includes both currency-minor and exact TAHAWY V4 pending-plan writer statement sets in the same atomic batch as fulfillment/vault evidence. Both plans are bound to the same canonical V4 evidence JSON/digest, and success requires both commit markers. Migration 0308 and the populated-SQLite regression test provide the schema/fixture surface. These are source and authored-test findings only; current exact-head test result and hosted D1 acceptance remain distinct.
- PR #218 remains open/Draft and unmerged. PR #202 remains a separate divergent path with a failed exact-head CircleCI result at the last recorded check. Do not merge or rebase until the divergence and dependent gates are reconciled.
- Termux Issue #215 has no runner result; no device exit code 0 is claimed.
- D1-compatible hosted execution of migration 0326 and full populated-D1 acceptance are not established by CircleCI status alone.
- No production migration, commission-gate activation, collection, funded posting, reserve release, settlement, payout, deployment or public release is authorized or claimed.

## 9. Acceptance criteria

- Every canonical policy clause maps to one owning context, one server-side command/query, one persisted snapshot/evidence requirement, tests and affected UI/agent journeys.
- No active new-write path uses superseded rate, payer split, tree weighting, customer horizontal referral or cross-mechanism transfer.
- Every historical behavior is version-gated and replay-only.
- Commission source, payer shares and destination dispositions conserve exactly without floating-point arithmetic or duplicate journal entries.
- Unverified evidence remains held; verified absence is handled only within its own component.
- Source presence, unit tests, CircleCI, Termux, local D1, hosted D1, Worker/browser, funded settlement and production acceptance are separate evidence levels.

