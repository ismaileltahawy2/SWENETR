# PDSE Financial Writer and Authorization Map

Date: 2026-11-10  
Source branch inspected: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Disposition: static source and migration audit; documentation only

## 1. Scope and safety boundary

This map traces the currently evidenced financial write boundaries from authenticated request through source validation, writer, ledger projections and readback. It does not authorize financial runtime changes, migrations, reversal, reserve release, payout, deployment or merge. SQLite tests and source inspection do not establish hosted Cloudflare D1 concurrency or production authorization behavior.

## 2. Writer and actor map

| Operation / source family | API entry and actor gate | Writer / source authority | Persistence and verification | Current limitation |
|---|---|---|---|---|
| Fulfillment and commission allocation | `updateOrderStatus`; authenticated session loaded from `first-primary`; merchant role required; order is selected and updated only where `merchant_id=actor.id` and state is accepted | Fulfillment handler derives gross basis, 2.5% commission, 50/20/20/10 minor-unit allocation and exact TAHAWY split server-side | Allocation, order state, order event, four held component accruals, reserve and Association rows are assembled in one D1 batch; recovery/readback checks order, allocation, component count/amounts, route evidence and conservation | The source-time currency definition release tuple is absent; exact-head hosted D1 proof remains separate |
| Referral Tree and Transaction Referral settlement | `settleMyFulfilledReferralReserve` requires authenticated merchant; `settleHeldReferralReserve` independently requires actor ID and merchant role | Dedicated `referral-settlement-writer.ts`; verifies fulfilled order belongs to actor, reserve/allocation currency and amount, merchant ancestry, eligible merchants, route participants and attribution snapshot | Stable allocation-derived settlement identity; one D1 batch; exact readback of settlement, tree rewards/paths, transaction rewards/route roles, surplus, reserve reclassification, audit and conservation | Writes held destinations, not payouts. No general owner reversal writer. Source-time precision release still absent |
| Association minor-unit rewards | Created inside authenticated merchant fulfillment handler; candidates require verified canonical identity, active membership, other merchant, exact canonical product and at least three fulfilled sales | Fulfillment handler computes eligible equal-share distribution and inserts reward/reserve/surplus projections | Database context guards re-check order, allocation, currency, product owner/canonical identity, active membership, verified identity, seller exclusion and three-sale eligibility; fulfillment batch conservation readback includes Association pool | No paired production partial-reversal writer. Minor-unit and TAHAWY projections must not be changed independently |
| Association TAHAWY rewards | Same authenticated fulfillment path; exact TAHAWY shares derived server-side | Fulfillment handler inserts `association_reward_tahawy`; floor division leaves fractional remainder in separate TAHAWY Budget Surplus | Migration 0157 blocks first transition to reversed without paired controls; 0158 validates exact context; 0165 prevents REPLACE collision | Existing guards are fail-closed controls, not a reversal implementation |
| Commission component TAHAWY accruals | Created during authenticated fulfillment; no beneficiary-supplied amount | Four immutable components: project, referral_tree, transaction_referral, association | Fulfillment batch and replay readback require exactly four rows and exact match to allocation component amounts; migration 0165 adds no-REPLACE protection | These are dependent accrual projections, not independently reversible or payable entitlements. No component-specific paired compensation writer is evidenced |
| TAHAWY aggregation claim | `recordMyTahawyAggregationChoice`; authenticated account; source row must belong to actor, be held, and be attached to fulfilled order | Handler derives source amount/currency/beneficiary from source entitlement; client cannot provide monetary amount | Append-only claim entry, source-scoped idempotency; direct live-currency option explicitly rejected; response keeps issuance and live settlement disabled | Runtime Intl digits are recorded without immutable source currency-definition release ID; no cash settlement or SWENETR issuance |
| Owner Budget Surplus read | `getOwnerBudgetSurplusLedger`; owner identity checked through configured owner ID and `canReadBudgetSurplus` | Read-only projection over minor-unit and TAHAWY surplus ledgers | Returns entries, currency/bucket totals, TAHAWY exact text amounts and project-share policy audit | Read model omits currency precision/release identity; no payout/write path in this handler |
| Owner project-share exception metadata | `updateOwnerProjectShareException`; configured owner identity, explicit confirmation phrase, reason, UUID idempotency key and rate limit | Owner policy metadata writer only | Audit event + versioned policy update batch; replay equality and post-write readback | This is policy metadata, not a project-share ledger transfer or financial reallocation |

## 3. Security observations

1. The referral settlement helper checks merchant role and verifies the order's merchant ID equals the authenticated actor ID. The public API retry endpoint also resolves the session on a first-primary session before invoking it.
2. Fulfillment is merchant-scoped at both the initial order read and conditional state transition. The financial basis and component amounts are server-derived; no client-supplied commission or beneficiary amount is accepted.
3. Owner Budget Surplus access and project-share policy changes use the configured owner ID, not a caller-supplied role string. The project-share endpoint has explicit confirmation, idempotency, rate limiting and audit/readback.
4. TAHAWY claim creation is beneficiary-scoped and does not enable live-currency settlement or issuance.
5. The pure partial-reversal validator is not an authorized writer. Its release ID is an equality token only; it does not authenticate registry membership, resolve an actor, read authoritative rows, persist compensation or settle funds.

## 4. Database guardrails are not writer capabilities

- Migration 0157 blocks unpaired Association TAHAWY reversal.
- Migration 0158 guards Association eligibility context at insert.
- Migrations 0164 and 0165 block `INSERT OR REPLACE` identity collisions for financial ledgers, including Association and component accruals.
- These controls prevent invalid or destructive state transitions. They do not create a supported reversal endpoint, prove actor authorization at the API boundary, or provide a paired compensation model.

## 5. Required closure sequence

1. Freeze one source-time currency tuple: `(currency, currency_minor_digits, currency_definition_release_id)`; resolve legal/source governance and legacy-unknown representation first.
2. Specify family-specific compensation contracts for Association minor + TAHAWY, Referral Tree aggregate + path contributions + reserve reclassification, Transaction Referral route roles + reserve, and component accrual projections.
3. Bind each compensation writer to server-resolved source rows, authenticated actor/capability, explicit reason/evidence, owner-approved policy version, and the segregated referral settlement/exception liability destination where applicable.
4. Enforce append-only identity, exact idempotency/replay, changed-payload conflict, commit-acknowledgement-loss recovery, atomic source/destination readback and direct-SQL bypass protection.
5. Prove complete ordered migrations and effective triggers; then run Worker/D1 authorization, first-primary and multi-isolate concurrency tests on an exact head.
6. Keep payout, reserve release, production activation, merge and deployment disabled until separate approval gates close.

## 6. Evidence references

- `src/lib/api/commerce.functions.ts` — blob `8466f381fe78f9db6fa9894e2f6ca11bdffe2b0c`: authenticated fulfillment, component accruals, Association writes, owner read/policy handlers, TAHAWY claim, referral retry endpoint.
- `src/lib/commerce/referral-settlement-writer.ts` — blob `c0f0619fb769d4cd849be2f91f6f51af2be5a3d7`: actor checks, merchant ownership, attribution construction, D1 batch and exact readback.
- `src/lib/commerce/commission-tahawy.ts` — blob `a06407c08f54293d41d3a674ce2ef33e8dc6a62e`: exact BigInt TAHAWY split and conservation.
- `src/lib/commerce/partial-ledger-reversal.ts` — blob `80c2bbbaeb4fd45c051e53552856af83a4bf0fa1`: pure validator only; no persistence/authorization.
- `migrations/0157_association_tahawy_reversal_requires_paired_controls.sql` — blob `8d9117f9e373a8facaff66c9439d5e07825e3b50`.
- `migrations/0158_association_seller_exclusion_guards.sql` — blob `1b6d428c62f9e21ea5b41dc9a68cd61598009efb`.
- `migrations/0164_financial_ledgers_no_replace.sql` — blob `58b0ad922e9f73f1682b778bb5c1528faf8e4a81`.
- `migrations/0165_tahawy_component_and_surplus_no_replace.sql` — blob `525bf4ce3428f369b7d571278601b1689449b1e1`.

**Test status:** this document records static source/migration inspection. No local test command or hosted D1 test was run in this pass. Exact-head CI must be checked independently.

## 7. Follow-up security gap — owner session consistency

The owner Budget Surplus read and project-share policy metadata handlers currently call `currentUser()` without passing an explicitly pinned `first-primary` session; the project-share metadata writer then obtains its database separately through `requireDb()`. This differs from fulfillment, referral-reserve retry and TAHAWY claim paths, which resolve the authenticated actor on the same first-primary session used for the protected operation.

This is not evidence of an authorization bypass: both owner handlers still compare the authenticated actor ID against the configured owner ID through `canReadBudgetSurplus`, and the project-share writer has explicit confirmation, idempotency, rate limiting, audit and readback. It is a session-consistency/revocation-freshness gap that should be resolved before relying on the owner policy endpoint as a high-assurance control plane.

**Required follow-up:** use one first-primary database session for owner session resolution, owner identity verification, idempotency/audit/policy reads and the policy metadata batch/readback; add a regression test asserting that ordering. This is a future gated implementation item, not changed in this documentation/test-only pass.

## 8. Migration guard coverage — exact table scope

A direct read of migrations 0157, 0158, 0164 and 0165 narrows what can safely be claimed about the database controls:

- **0157** installs one fail-closed `BEFORE UPDATE OF status` trigger on `association_reward_tahawy`. It rejects the first transition to `reversed` unless paired minor-unit and TAHAWY reconciliation controls exist. It does not implement those controls.
- **0158** installs insert-time Association context guards for `association_pool_rewards` and `association_reward_tahawy`, checking fulfilled order/allocation/currency, active membership, seller exclusion, matching owned active product and verified canonical identity. These are eligibility/context checks, not reversal controls.
- **0164** installs no-REPLACE identity guards for exactly these nine tables: `commission_allocations`, `association_pool_rewards`, `commission_reserves`, `budget_surplus_entries`, `association_reward_tahawy`, `tahawy_aggregation_book_entries`, `commission_referral_settlement_audit_events`, `referral_tree_rewards`, and `transaction_referral_rewards`.
- **0165** adds no-REPLACE identity guards for exactly `commission_component_accruals` and `budget_surplus_tahawy_entries`.

The correct statement is therefore **11 specifically guarded no-REPLACE tables**, not blanket protection for every financial or settlement table. This count is only the scope of migrations 0164/0165; other tables may have separate constraints/triggers, and their protection must be audited independently before claiming append-only or replacement resistance.

The repository's migration-history reconciliation records 174 numbered migration files at PR #72 head `e7168abd3dbaf31fc835d72bf26492814c2fa8f6`, with lexical application in the schema harness. It explicitly does not claim a hosted D1 migration run. Do not infer D1 parity or live trigger behavior from this source inspection.

**Next audit item:** enumerate every table written by the referral settlement writer and every source/destination table in reversal proposals; map each to its actual UNIQUE/FK/UPDATE/DELETE/no-REPLACE protections and migration/test evidence. Unmapped tables remain unverified, not automatically unsafe.

## 9. Referral settlement writer table footprint — completed table classification

Static SQL inventory of `src/lib/commerce/referral-settlement-writer.ts` identifies 12 referenced objects. The initial classification treated `commission_referral_reserve_balances` as a table and missed the dedicated no-REPLACE migrations 0161–0163. Exact migration inspection corrects that classification:

| Object | Actual object / protection evidence | Result |
|---|---|---|
| `commission_referral_settlements` | Table; migration 0163 no-REPLACE trigger. | Covered |
| `commission_reserve_reclassifications` | Table; migration 0163 no-REPLACE trigger. | Covered |
| `commission_referral_reserve_balances` | **View**, not a writable base table; derives gross/consumed/pending from `commission_reserves` and reclassification rows. | No independent row identity to REPLACE |
| `referral_tree_reward_path_contributions` | Table; migration 0148 defines FK/UNIQUE identities, immutable UPDATE and no-DELETE triggers; migration 0161 adds no-REPLACE identity guard. | Covered |
| `transaction_referral_reward_route_participants` | Table; migration 0150 defines FK/UNIQUE identities, immutable UPDATE and no-DELETE triggers; migration 0162 adds no-REPLACE identity guard. | Covered |

The five objects previously labelled unverified are therefore resolved: four are underlying append-only tables with explicit no-REPLACE guards (0161–0163), and the fifth is a read-only derived view, not an independently persisted ledger. This corrects the prior preliminary note; do not continue carrying those five as unresolved.

The full writer footprint also includes source/evidence tables `commission_allocations`, `orders`, `commission_reserves`; reward projections `referral_tree_rewards`, `transaction_referral_rewards`; and destination/audit tables `budget_surplus_entries`, `commission_referral_settlement_audit_events`. Their no-REPLACE protection is scoped in 0164/0165 as previously enumerated. The exact table guards do not by themselves prove semantic correctness, authorization, D1 multi-isolate concurrency, or live deployment.

**Verification boundary:** migration SQL and writer source were statically inspected. The SQLite writer test source includes atomic rollback, same-allocation concurrency, same-key replay, and lost-acknowledgement recovery cases, but no local Bun test was run in this pass. Hosted D1 concurrency remains unproven.

## 10. Association TAHAWY paired-projection and fulfillment-readback gap — 2026-11-10

Static inspection of the fulfillment handler and migrations 0005, 0031–0032, 0039, 0068–0069, 0076, 0078, 0091, 0093, 0118, 0157, 0165 and 0167 establishes the following:

- The fulfillment writer creates the minor-unit `association_pool_rewards` projection and the exact-integer `association_reward_tahawy` projection in the same fulfillment D1 batch, alongside the four component accruals. The TAHAWY floor remainder is conditionally written to the separate `budget_surplus_tahawy_entries` ledger.
- Minor-unit Association conservation is explicitly checked as rewards + Association minor-unit reserves + minor-unit Association Budget Surplus = `association_pool_minor`.
- The TAHAWY Association triggers enforce per-row context and an aggregate upper cap across beneficiary rewards plus Association TAHAWY surplus. They do not establish exact equality to `association_share_tahawy`.
- The fulfillment batch recovery/readback query verifies four component accruals and minor-unit Association conservation, but the inspected `complete` predicate does not verify exact TAHAWY Association beneficiary-row count, the aggregate of `association_reward_tahawy` plus Association TAHAWY surplus, or a separately persisted held/unassigned remainder equal to the residual.
- Therefore the four component accruals prove the source allocation snapshot exists, and the minor-unit projection has its own conservation check; neither proves that the TAHAWY Association projection has been completely and exactly materialized. This is a **readback/conservation evidence gap**, not proof that money was lost or that the current batch is non-atomic.
- Migration 0157 correctly blocks a first TAHAWY Association `reversed` transition unless paired controls exist; migration 0039 blocks unreviewed minor-unit Association reversal. These fail-closed triggers are guardrails, not the paired compensation writer.
- Migration 0167 additionally protects Association membership and canonical product identity rows against `INSERT OR REPLACE`. It protects eligibility evidence identity, not monetary entitlement or reversal.

**Required design before any runtime change:** define one exact source-to-projection equation for the Association TAHAWY component: beneficiary awards + confirmed fractional remainder destination + explicitly retained held/unassigned amount = immutable `association_share_tahawy`. Define whether each residual is represented as a typed liability/hold row or remains only in the component accrual; avoid counting the source accrual as a second additive destination. Extend fulfillment recovery/readback to verify the exact beneficiary set and equation, including zero eligible merchants, base share zero, eligibility races, duplicate/replay and lost acknowledgement. Keep the minor-unit and TAHAWY equations separate and linked by allocation/beneficiary identity, not by assumed numeric equivalence.

**Disposition:** documentation-only finding. No source, migration, schema, ledger, entitlement, reserve, payout or UI behavior changed. No reversal implementation authorized by this audit.

**Test coverage boundary:** `tests/association-tahawy-pool-guard.test.ts` exercises SQL eligibility guards, TAHAWY aggregate upper-cap behavior, floor remainder insertion, and the 0157 paired-reversal fail-closed trigger using direct SQLite fixtures. It does not invoke the production fulfillment handler or prove its readback/recovery predicate verifies the exact TAHAWY award-plus-remainder equation. `tests/fulfillment-batch-recovery.test.ts` tests the generic recovery helper with synthetic evidence; it does not supply Association TAHAWY-specific database evidence. This audit did not execute Bun locally.


## Regression evidence extension — 2026-11-10

A five-scenario test matrix now exercises proposed, owner-approved with elevated R3 risk, owner-approved with a sensitive ledger/reversal action, superseded, and rejected manifests. Every scenario asserts that execution, write operations, and UI implementation authorization remain false. This strengthens test coverage of the existing deny-by-default model; it does not grant authority or change the writer map. Exact-head CI for `34d54d0de53eb6ec2bfb8bc219a5b9add0aafea7` was pending when this note was prepared.


## Critical distinction: manifest claim is not authenticated authority

The manifest's `approval.status=owner_approved` and `approved_by` values are declarative input. The analyzer validates their shape and consistency but does not authenticate the person, verify a signed approval event, or bind approval to an immutable digest of the reviewed change. Consequently, even an owner-approved low-risk manifest may only produce `planning_only`; the invariant `execution_authorized=false` and `write_operations=false` remains unconditional. These manifest fields are not credentials and must not be accepted by any future executor as standalone authorization.

A future execution-capable design would require a separately approved, authenticated approval contract: verified principal identity, explicit action/resource scope, immutable change/manifest digest, timestamp, expiry/revocation semantics, independent review where required, and auditable evidence. This is a governance gap to resolve before any execution mode is considered; no such mechanism is implemented or authorized by this audit.


## Authenticated approval evidence proposal — 2026-11-10

The new proposal `docs/PDSE-AUTHENTICATED-APPROVAL-EVIDENCE-CONTRACT-20261110.md` defines the minimum governance evidence needed before any future execution-capable extension could even be considered: authenticated principal and authority scope, exact manifest digest and source revision, signed evidence, expiry/revocation, anti-replay nonce, independent review, separation of duties, and append-only audit. This is design only. The existing `owner_approved` manifest fields remain non-authoritative claims; no execution credential is implemented or accepted.


## 10. Owner control-plane session consistency — exact endpoint boundary (2026-11-10)

A current-head source trace of `getOwnerBudgetSurplusLedger` and `updateOwnerProjectShareException` confirms the following narrow facts:

- Both handlers resolve the actor through `currentUser()` without passing an explicitly pinned `first-primary` D1 session, then compare the server-derived actor ID to the protected `SWENETR_OWNER_USER_ID` binding using the fail-closed `canReadBudgetSurplus` helper.
- The Budget Surplus reader obtains its query handle separately with `requireDb()` and reads multiple ledger, totals, TAHAWY, policy and audit projections. Its minor-unit rows and TAHAWY rows are independently capped at 500; the separate grouped totals do not make the row list a complete reconciliation.
- The project-share metadata writer likewise obtains `requireDb()` after actor resolution. It reads idempotency/policy state, applies rate limiting, inserts an immutable audit event and conditionally updates the setting in a batch, then performs a readback using that handle. This endpoint changes policy metadata only, not money.
- Migrations 0106/0107 add append-only audit protections and require a newly inserted audit event to match the current prior setting/version before a state update. The endpoint's final readback checks the resulting setting/version, but its D1 batch result metadata is not explicitly checked for the conditional UPDATE's affected-row count.
- The inspected owner-policy tests validate schema initialization, matching audit/update, stale event rejection, immutable audit, unique idempotency and no-REPLACE protections. They do not invoke the server handler or prove that owner authentication, state read, batch, and readback share a first-primary session.

### Classification and required closure

This is a **session-consistency and handler-level evidence gap**, not evidence of an owner-authentication bypass or a successful unauthorized policy mutation. The actor identity is server-derived and compared against a protected owner binding; database triggers add state-lineage constraints. However, the code does not make the session identity explicit across authentication and the protected owner operation, unlike the inspected fulfillment/referral/TAHAWY paths that pass a first-primary handle to `currentUser`.

Before relying on these endpoints as high-assurance owner control-plane operations, a separately authorized change should:

1. Acquire one `requireDb().withSession('first-primary')` handle at handler entry.
2. Resolve `currentUser(db)` on that same handle and evaluate the configured owner binding.
3. Perform idempotency, rate-limit/state reads, audit insert, conditional update and final readback on that same handle.
4. Explicitly require exactly one affected row for the conditional setting UPDATE; zero rows must be a conflict, not success inferred from a potentially matching readback.
5. Add handler-level tests for non-owner, unset owner binding, session consistency, same-key replay/conflict, stale version, concurrent updates, lost acknowledgement and exact audit/update pairing.
6. Preserve the distinction that this is a metadata control, not a financial transfer or commission-share reallocation.

Do not claim the current endpoint is universally authorized or cryptographically owner-approved. The authenticated approval evidence contract remains proposed and is not implemented.

**Evidence boundary:** static source, migration and test inspection only; no handler tests or runtime tests were executed; no source code, schema, migration, policy setting or financial state changed.
