# PDSE API-to-Writer Inventory — 2026-11-10

**Status:** Partial static source inventory; not exhaustive  
**Inspected ref:** `docs/parallel-development-engine-20261110`  
**Inspected source:** `src/lib/api/commerce.functions.ts` and `src/lib/commerce/referral-settlement-writer.ts`  
**Boundary:** Read-only inspection and documentation. No source, schema, migration, ledger, reserve, payout, UI, or production state changed.

## 1. Evidence and limitations

The inspected API module is 1,649 lines and exports the server functions listed below. The file is a confirmed API write surface, but it is not proof that all repository write surfaces have been found. This pass did not exhaustively inspect every route module, imported writer, migration trigger, scheduled task, queue consumer, webhook, CLI, or administrative script. No conclusion that background writers do not exist should be inferred.

The source blob inspected for `commerce.functions.ts` was `8466f381fe78f9db6fa9894e2f6ca11bdffe2b0c`; the referral writer blob was `c0f0619fb769d4cd849be2f91f6f51af2be5a3d7`.

## 2. Confirmed API mutation surface

| API function | Source lines | Mutation / downstream writer | Actor and boundary observed |
|---|---:|---|---|
| `registerAccount` | 84–121 | Inserts user/session and optional referral-tree edge in one D1 batch | Public registration; IP rate limit; referral code is revalidated in batch. This is an identity/relationship write, not a financial payout |
| `loginAccount` | 123–148 | Deletes account limiter row and inserts session | Public login; IP/account throttles and password verification |
| `logoutAccount` | 150–154 | Deletes session | Cookie token is used to revoke the session; explicit current-user check is not required for logout |
| `createProduct` | 206–220 | Inserts canonical product identity when needed and product | Requires authenticated user; inspect role check in handler before any future change |
| `deleteMerchantProduct` | 221–225 | Updates product status/deleted timestamp | Requires authenticated merchant; update is scoped by product ID and owner ID |
| `placeOrder` | 232–404 | Decrements stock; inserts order, route snapshots/hops and event records via D1 batch | Derives actor from current session when present; guest checkout is supported. Product/stock/route state is re-read and guarded |
| `updateOrderStatus` | 421–740 | Accept/fulfill/cancel state changes; fulfillment may create allocation, reserve, accrual and destination rows through batch/recovery helpers | Requires authenticated merchant; order is scoped to merchant. Fulfillment is the high-impact financial source event and has a dedicated recovery/readback path |
| `createOrderReportingConversion` | 741–802 | Persists an order reporting FX conversion | Requires authenticated actor and order access check; rate snapshot is loaded from database |
| `reviewCanonicalProductIdentity` | 803–842 | Updates canonical identity review state and related evidence | Requires authenticated actor; exact privileged-role check and write constraints need separate route-level review |
| `submitPublicMessage` | 843–853 | Inserts public contact/suggestion message | Public write; input validation and abuse controls need to be assessed separately |
| `updateOwnerProjectShareException` | 919–996 | Updates owner project-share exception metadata and audit/idempotency evidence | Owner identity check, explicit confirmation phrase, reason and idempotency key. This is policy metadata, not a ledger transfer or project-share reallocation |
| `recordMyTahawyAggregationChoice` | 1050–1164 | Records beneficiary choice and related TAHAWY aggregation state | Authenticated actor; source entitlement and beneficiary identity are re-read; source must be eligible/held and order fulfilled |
| `createStockoutReferral` | 1165–1459 | Creates stockout reroute chain/route evidence and notifications using D1 batch | Authenticated merchant; original listing ownership and route constraints are checked. This is route/commerce state, not an entitlement payout |
| `markMyNotificationRead` | 1622–1633 | Updates notification read state | Authenticated actor; update is scoped by notification ID and actor ID |
| `settleMyFulfilledReferralReserve` | 1640–1649 | Delegates to `settleHeldReferralReserve` | Uses first-primary D1 session; requires authenticated merchant; writer independently revalidates fulfilled order ownership, allocation, reserve, verified attribution, idempotency and readback |

GET/read functions in the same module include account/product/merchant/dashboard views, public route options, owner Budget Surplus ledger read, TAHAWY aggregation status, stockout referral lists and notifications. Their authorization and tenant scoping must be included in the separate read-model/API inventory; this document does not certify those projections.

## 3. Confirmed financial writer boundary

`settleMyFulfilledReferralReserve` is a narrow API entry point. It calls `settleHeldReferralReserve` from `src/lib/commerce/referral-settlement-writer.ts`. The writer re-derives attribution and allocation facts, verifies the order is fulfilled and owned by the authenticated merchant, builds deterministic settlement IDs/keys and an expected row set, performs a D1 batch, then verifies persisted rows by readback. The source uses a first-primary D1 session at the API boundary.

This establishes a path-specific referral settlement control, not a universal authorization service and not reversal authorization. The settlement actor contract is not transferable to partial/full reversal, Association compensation, project-share disposition, or any other source family.

## 4. Control-plane observations

- Request authentication is session-cookie based in the inspected API module; `currentUser` resolves the session against the database and returns the server-side user ID and role.
- Business authorization is path-specific: merchant ownership, beneficiary/source ownership and owner-only checks are applied in selected handlers. The existence of these checks does not prove every writer is covered.
- The PDSE manifest's `owner_approved` value remains a declarative claim. It is not a cryptographically authenticated approval event.
- Database constraints/triggers provide row/state integrity only within their actual table and trigger coverage; they do not prove who initiated a request or that the owner approved the exact payload.
- The owner project-share exception path is metadata-only. It must not be counted as a financial writer or described as a project-share transfer.
- The referral settlement writer is not a reversal writer. No production partial-reversal writer is established by this inspection.

## 5. Unresolved inventory work

1. Enumerate every server-function module and route/action entry point, then connect each to imported writer functions.
2. Enumerate background execution surfaces: scheduled handlers, queue consumers, webhooks, retry/reconciliation jobs, scripts and administrative tasks. Absence is not established by this partial pass.
3. Search all D1/SQLite write primitives and ORM mutations, including dynamic SQL and helper abstractions, and map each call to its initiating actor or trusted service principal.
4. Map each financial source family independently: project share, referral tree, transaction referral, Association minor units, Association TAHAWY, component accruals, minor-unit Budget Surplus, TAHAWY Budget Surplus, currency conversion and reserve/exception liability.
5. For each writer, record source tables, destination tables, immutable lineage, idempotency key, first-primary requirement, transaction/batch boundary, readback predicate, DB guards, role/ownership checks and exact tests.
6. Reconcile each writer against the approved reversal roles and source-specific reversal readiness. Do not inherit forward-settlement permissions for reversal.
7. Add adversarial tests for unauthenticated callers, wrong owner/beneficiary, role substitution, stale source state, replay, changed payload, ambiguous acknowledgement, rollback and concurrent consumption.
8. Keep SQLite adapter evidence distinct from hosted D1 multi-isolate/concurrency evidence.

## 6. Disposition

**Inventory completeness: partial.**  
**Runtime implementation: none.**  
**Financial writer changes: none.**  
**Execution authority: false.**  
**Write operations: false.**

The next safe step is exhaustive route/background-writer discovery and source-family mapping. No protected-write implementation, migration, payout, reserve release, UI implementation, merge or deployment is authorized by this inventory.


## 7. Fulfillment source-event trace — deeper pass

A focused read of `updateOrderStatus` (lines 421–740 of the inspected API source) confirms the fulfillment path is a composite multi-ledger writer, not a simple order-status update:

1. The handler opens `requireDb().withSession("first-primary")`, resolves the current session actor, and rejects non-merchants (lines 423–427).
2. It loads the order scoped by both order ID and authenticated merchant ID (line 450), and rechecks the eligible accepted state before inserting the allocation and changing the order to fulfilled (lines 547–549).
3. The same batch builds the immutable commission allocation snapshot, four held TAHAWY component accruals, referral reserve, Association minor-unit rewards, Association TAHAWY rewards, fractional TAHAWY remainder and minor-unit Budget Surplus destinations when their predicates apply (lines 547–625).
4. The fulfillment batch adds an order event and a guard row whose predicate checks the referral and Association minor-unit conservation equations, four component accruals, route evidence, and exact TAHAWY component accrual snapshots (lines 625–632).
5. `executeFulfillmentBatchWithRecovery` wraps the D1 batch; the handler then reads committed source/destination rows and may invoke the separate referral reserve settlement writer (lines 633–710).
6. The handler also checks Association minor-unit conservation in its readback predicate. Existing source-family audit evidence separately records that the Association TAHAWY beneficiary awards plus fractional remainder do not yet have a complete exact-equality readback equation; the aggregate database upper cap is not a substitute for exact projection reconciliation.

**Security and accounting implication:** this is a high-impact forward writer that creates source allocations and multiple downstream destination/held rows. Its merchant fulfillment authorization does not authorize reversals or later disposition. Any future change must preserve first-primary source reads, conditional state transitions, batch atomicity, recovery/readback, exact family-specific conservation, immutable currency provenance and independent approval boundaries. The Association TAHAWY readback gap remains open; do not mark the full Association projection reconciled.

This deeper trace is still static source inspection. It does not prove hosted D1 multi-isolate serialization, lost-ack recovery under production load, or full repository writer completeness.


## 8. Financial source-family cross-check — 2026-11-10

This section reconciles the API trace with the existing source-family and writer-authorization audits. It intentionally distinguishes an earning/allocation projection, a held reserve, a beneficiary settlement, a compensation writer and a payout destination; these are not interchangeable states.

| Source family | Confirmed source/forward path | Current boundary / unresolved point |
|---|---|---|
| Project share | Fulfillment creates the immutable `commission_allocations.project_share_minor` snapshot and the `project` TAHAWY component accrual. | This pass did not establish a project-share beneficiary payout/withdrawal writer or a project-share reversal writer. Do not infer payout capability from allocation/accrual existence. The owner-only project-share exception handler is policy metadata only. |
| Referral Tree (minor units) | Dedicated `referral-settlement-writer.ts` materializes beneficiary aggregate rewards and immutable path contributions, with reserve reclassification and readback. | Forward beneficiary settlement exists; production partial-reversal/compensation writer and payout authorization remain separate and blocked. Path contributions are explanation evidence, not independent entitlements. |
| Transaction Referral (minor units) | Dedicated referral settlement writer materializes beneficiary aggregate rewards and route participant/role evidence. | Forward settlement exists; production partial-reversal/compensation writer and payout authorization remain separate and blocked. Route participant rows are evidence, not payable rows. |
| Association (minor units) | Fulfillment materializes `association_pool_rewards`; conservation checks rewards + Association reserve + minor-unit Budget Surplus against `association_pool_minor`. | Association compensation remains blocked by paired reversal controls; beneficiary reward materialization is not evidence of payout. Preserve exact product identity and eligibility snapshots. |
| Association (TAHAWY) | Fulfillment writes `association_reward_tahawy` and may write a fractional remainder to `budget_surplus_tahawy_entries`; triggers enforce row context and an aggregate upper cap. | Exact projection equality/readback is not established. Required equation is beneficiary awards + confirmed remainder destination + explicit held residual = immutable `association_share_tahawy`. Do not invent a held or surplus destination to force equality. |
| Component accruals (TAHAWY) | Fulfillment writes the four source component accruals: project, referral tree, transaction referral, Association. | These are source component facts, not proof that every beneficiary projection or payout is complete. Preserve separation of each source family. |
| Budget Surplus (minor units) | Fulfillment writes Association residuals under explicit no-eligible/fractional-minor-unit reasons; referral settlement writes referral residuals under its source-scoped reasons. | No general-purpose owner withdrawal/transfer writer was established by this focused inspection. Read-only owner ledger access and entry creation do not prove disposition capability. |
| Budget Surplus (TAHAWY) | Association floor remainder can be written to the TAHAWY surplus ledger under an allocation/component/idempotency key. | Exact Association source-to-projection readback is open; do not combine with minor-unit surplus or TAHAWY aggregation conversion. |
| Referral reserve | Fulfillment holds the referral pool; dedicated writer reclassifies/settles held balances into beneficiary projections and source-scoped surplus with immutable path/route evidence. | Reserve settlement is not cash payout. Any reversal must be source aggregate-scoped and separately authorized. |

### Cross-family invariants

- A commission allocation is the immutable source snapshot, not a wallet transfer.
- A held reserve is a liability/hold state, not an earned-and-paid beneficiary balance.
- Referral settlement creates beneficiary reward projections; it does not establish that funds have been withdrawn or paid externally.
- Association minor-unit and Association TAHAWY projections require separate conservation equations and cannot be netted against one another.
- Project-share, referral, Association, component accrual and Budget Surplus records remain distinct by source family, currency/precision provenance, allocation and idempotency scope.
- No path may reuse forward settlement authorization as reversal, compensation, withdrawal or payout authorization.

**Disposition:** documentation cross-check only. The Association TAHAWY exact-projection gap remains open; project-share and Budget Surplus disposition writers were not established by this bounded inspection. These are scoped findings, not repository-wide proof that no such implementation exists. Full source search, migration/table footprint, and test evidence remain required before classifying any family as complete.


## 9. Repository route and background-execution cross-check — 2026-11-10

**Audited tree ref:** `c2362e2c6c1233c2c344c11f846300d75912e602`  
**API source blob:** `8466f381fe78f9db6fa9894e2f6ca11bdffe2b0c`  
**Runtime entry blob:** `3d170e52b4ba9de6940076c27ca32b73d8fc2e4a`

A repository-tree pass (1,137 entries; recursive tree reported `truncated=false`) and focused source inspection narrowed the route/background inventory:

- The application server-function modules under `src/lib/api/` are `commerce.functions.ts` and `example.functions.ts`. The latter contains a read-only sample query; no D1 mutation was found there.
- `commerce.functions.ts` exports 26 server functions: 16 POST entry points and 10 GET/read entry points. Of the POST entry points, 15 mutate state and `listStockoutReferralCandidates` is a POST read/query operation. The 15 mutation entry points are the table in section 2. Their exact classification is: authentication/session (register/login/logout), product/identity (create/pause/review), order/inventory/fulfillment (place/update), reporting FX (createOrderReportingConversion), public contact (submitPublicMessage), owner policy metadata (updateOwnerProjectShareException), TAHAWY aggregation choice (recordMyTahawyAggregationChoice), stockout route/notification (createStockoutReferral, markMyNotificationRead), and referral reserve settlement (settleMyFulfilledReferralReserve). No second application API module with a financial writer was identified in this tree.
- The route tree is under `src/routes/`; the audited application runtime delegates HTTP requests through the TanStack server entry and exports a Worker `fetch` handler from `src/server.ts`. The inspected entry contains no `scheduled`, `queue`, or webhook consumer export.
- Checked-in `wrangler.jsonc` has no active cron trigger, queue consumer, or Durable Object binding. `app.manifest.json` declares D1 enabled and R2/KV/Durable Objects disabled. This is evidence about the checked-in app manifest/configuration, not a guarantee about platform-generated deployment configuration or external services.
- The only checked-in GitHub Actions workflow found is `.github/workflows/verify.yml`; it runs install, UI/adaptation checks, typecheck, tests and builds. It is a verification workflow, not a financial scheduled writer.
- The repository tree includes local D1 and HTTP/RPC test configurations and scripts. The D1 script explicitly uses Wrangler `--local` and a test-only placeholder database; it is a migration/schema harness, not a production job or payout worker.

### Inline and imported write boundaries confirmed

The 59 SQL mutation occurrences in `commerce.functions.ts` include repeated guard/sentinel statements; they do not represent 59 independent business capabilities. The principal write groups are:

1. Session/rate-limit and registration/referral-edge writes.
2. Canonical identity and product creation; product pause/deletion metadata.
3. Order placement with conditional stock decrement, order and route snapshots/events.
4. Order cancellation with stock restoration; acceptance; fulfillment allocation and downstream held/accrual/destination projections.
5. Canonical identity review state plus append-only review events.
6. Public message insertion.
7. Owner project-share exception setting plus audit event (metadata only).
8. TAHAWY aggregation choice/claim records (choice/claim only; issuance and live-currency settlement remain disabled in the response contract).
9. Stockout route chain/hop/route records, notifications and terminal listing status.
10. Notification read marker.
11. Reporting/comparison FX conversion via `persistCurrencyConversion`.
12. Forward referral reserve settlement via `settleHeldReferralReserve`.

The imported modules divide into distinct categories:

- `currency-conversion-writer.ts`: a real immutable reporting/comparison conversion writer. Its public type excludes settlement and it repeats a runtime purpose check. The API handler is responsible for authenticating/authorizing the referenced order before calling it. This writer must not be reused for settlement conversions.
- `referral-settlement-writer.ts`: the forward referral beneficiary projection/reclassification writer already described in sections 3 and 8. It is not a reversal or cash-payout writer.
- `fulfillment-batch-recovery.ts` and `d1-batch-readback.ts`: transaction/recovery primitives, not standalone business authorization surfaces. Their guarantees are only as strong as the predicates and expected-row sets supplied by their callers.
- Commission, referral distribution, currency arithmetic, ancestry, attribution and route-role modules used by the handlers are calculation/validation/evidence helpers; importing them does not itself persist a ledger entry.

### Scope boundary

This pass did not prove absence of external provider callbacks, platform-generated deployment hooks, third-party service jobs, operator actions outside this repository, or future runtime configuration injected at deploy. It also did not perform a token-wide semantic scan of every migration and every helper abstraction; the financial source-family migration/trigger inventory remains separate. Accordingly, the background-writer finding is **"none found in the checked-in Worker entry/config/workflow surface"**, not **"no background writers can exist."**

## 10. Updated disposition and next investigation slice

- **API entry-point discovery:** materially expanded; all checked-in `src/lib/api/*.functions.ts` modules identified at the audited tree ref.
- **Checked-in Worker/background surface:** fetch-only entry observed; no scheduled/queue/webhook handler found in the inspected source/config.
- **Direct API mutation inventory:** enumerated by business write group; repeated guard/sentinel SQL is not counted as separate capabilities.
- **Financial forward writers:** fulfillment, reporting/comparison FX conversion and referral reserve settlement identified as distinct paths.
- **Reversal, compensation, owner withdrawal and payout:** no authorization or implementation may be inferred from the above forward paths; prior source-family readiness gates remain in force.
- **Completeness:** still partial for whole-repository writer closure, external services, dynamic SQL/helper indirection, all migrations/triggers and exhaustive per-source readback/test mapping.
- **Authority:** `execution_authorized=false`; `write_operations=false`. No financial policy, ledger, reserve, payout, reversal, migration or production data was changed.

Next investigation should not repeat the API endpoint list. It should reconcile every financial table and trigger against the actual writer call sites and focused tests, then close the Association TAHAWY exact-equality readback gap and the P0-A currency-provenance dependency. No implementation is unblocked by this inventory.


## 11. Association TAHAWY pool: migration, tests and fulfillment readback reconciliation

**Inspected refs:** `migrations/0069`, `0076`, `0078`, `0118`, `0157`, `0159`; `tests/association-tahawy-pool-guard.test.ts`; `tests/fulfillment-batch-recovery.test.ts`; and `src/lib/api/commerce.functions.ts` fulfillment path.

### What is already protected and tested

- Migration 0069 creates the immutable Association TAHAWY reward ledger, ties each row to the allocation/order/currency/rule snapshot, enforces verified same-canonical-product eligibility and blocks payout states.
- Migrations 0076 and 0078 bind rewards to fulfilled orders and cap the sum of individual reward rows against the immutable allocation pool using arbitrary-precision decimal-string arithmetic; they deliberately avoid SQLite signed-64-bit arithmetic.
- Migration 0118 extends the aggregate cap to include Association-component TAHAWY Budget Surplus remainder rows, so beneficiary awards plus that remainder cannot exceed the source pool.
- Migration 0157 blocks a first transition to TAHAWY Association `reversed` until paired minor-unit and TAHAWY compensation controls exist.
- Migration 0159 corrects digit lookup for shorter operands during carry propagation. Its comments explicitly address SQLite's negative `substr()` indexing behavior.
- The focused SQLite test file contains 23 named tests, including: exact-pool equality; aggregate over-cap rejection; values beyond JavaScript safe integers; equal floor shares plus the confirmed remainder; mixed-length operands with and without carry; mixed-length reward plus exact surplus remainder; one-unit-over-cap surplus rejection; payout-state blocking; immutable facts; and paired-reversal blocking. This is meaningful migration-level coverage, not proof of hosted D1 multi-isolate behavior.
- The generic fulfillment recovery tests exercise commit-then-throw recovery, pending referral settlement, incomplete readback, unavailable primary readback, and zero-referral behavior. They use a mocked evidence object and do not exercise the full production Association TAHAWY ledger query.

### Remaining production readback gap

The live `updateOrderStatus` fulfillment guard and recovery readback currently verify:
1. the fulfilled order and exact allocation/commission event;
2. the four component-accrual rows, including the Association accrual matching `commission_allocations.association_share_tahawy`;
3. minor-unit referral conservation; and
4. minor-unit Association conservation across Association rewards, Association reserve and minor-unit Budget Surplus.

They do **not** currently calculate and assert the exact TAHAWY Association projection equation across `association_reward_tahawy` and `budget_surplus_tahawy_entries`. The existence of the Association component-accrual row proves the immutable source amount was recorded, but it does not prove that the downstream beneficiary awards and the confirmed remainder reconcile exactly to that source amount.

The required source-scoped equation remains:

`SUM(association_reward_tahawy.amount_tahawy) + SUM(budget_surplus_tahawy_entries.amount_tahawy WHERE component_key='association') + explicit_held_residual = commission_allocations.association_share_tahawy`

All terms must be read from the same allocation on the first-primary session and compared as canonical arbitrary-precision decimal strings (or with a proven exact decimal comparator). Do not use SQLite `SUM()`/REAL or JavaScript `Number` for TAHAWY. Do not synthesize a held residual: it must be a persisted, explicitly identified state with a defined reason and immutable lineage, or the expected residual must be zero.

The same predicate must be applied both to the in-batch fulfillment guard and to the post-error recovery readback, so a lost acknowledgement cannot turn a partial TAHAWY projection into confirmed fulfillment. Tests should exercise:
- exact equality across multiple beneficiary rows plus remainder;
- a one-unit shortfall and a one-unit overage;
- zero eligible beneficiaries and full held/remainder routing;
- ambiguous/identity-review paths, without silently forcing a destination;
- carry across mixed-length decimal operands and values beyond 64-bit;
- a missing, duplicate, wrong-allocation or wrong-component row;
- commit-then-throw recovery where the minor-unit equations pass but the TAHAWY equation fails.

### Disposition

This is a confirmed, narrowly scoped implementation gap, not a claim that the Association pool cap is absent. The cap and its SQLite tests exist; what is missing is the **production fulfillment/recovery equality readback** tying the entire TAHAWY pool to its final recorded destinations. No code, migration or ledger state was changed in this pass. The gap remains a blocker for declaring Association TAHAWY fulfillment projection fully reconciled. Do not enable TAHAWY Association payout or reversal on the strength of the existing cap tests alone.


## 12. Association / Budget Surplus trigger-to-test crosswalk

This pass cross-checked the latest Association-specific and Budget Surplus migrations against their focused SQLite tests. Counts below are named top-level tests in the inspected files, not a claim that this audit executed them.

### Database controls with direct test evidence

| Control | Migration / trigger evidence | Focused test evidence | Remaining limitation |
|---|---|---|---|
| Three fulfilled sales of exact verified canonical product | `0122` installs separate minor-unit and TAHAWY three-sale gates; `0158` independently restores fulfilled-order, allocation, currency, active membership, active product ownership, verified canonical identity, and seller-exclusion context | `association-tahawy-pool-guard.test.ts` tests pre-threshold rejection; `commission-reserve-terminal-states.test.ts` includes direct-insert eligibility bypass rejection | Does not establish hosted D1 concurrency or full fulfillment recovery |
| Association minor-unit pool cap and reserve interaction | `0057`, `0101`, `0102` and related guards include rewards, reserves and Budget Surplus in the finite pool | `commission-reserve-terminal-states.test.ts` includes reward/reserve/surplus order permutations and overdraw rejection | These guards establish upper bounds, not a post-fulfillment exact destination equality check |
| Association TAHAWY reward + remainder upper cap | `0078`, `0118`, `0159` | 24 named tests in `association-tahawy-pool-guard.test.ts`, including exact cap, large integers, floor remainder, mixed-length carry and over-cap cases | Upper cap allows under-allocation; production readback must establish equality |
| Association seller exclusion and eligibility context | `0158` | Direct database-insert bypass, seller exclusion, product ownership and three-sale tests across the Association and terminal-state suites | Must retain the same checks in every future writer; do not rely on UI filtering |
| TAHAWY component accrual and TAHAWY surplus anti-REPLACE | `0165` blocks `INSERT OR REPLACE` for existing allocation/component/idempotency identities | Association TAHAWY test explicitly sets `PRAGMA recursive_triggers=OFF` and verifies both same-ID and replacement-ID conflicts for both tables | This is anti-REPLACE protection, not a complete exact settlement/recovery assertion |
| Association membership and canonical identity anti-REPLACE | `0167` blocks replacement of existing merchant membership and canonical identity/key | Association TAHAWY test verifies membership provenance unchanged and canonical identity cannot be replaced; also verifies the canonical product creation no-op path remains compatible | Reviewed UPDATE workflows still need their own authorization/provenance checks |
| Referral Budget Surplus conservation | `0104` counts tree rewards, transaction rewards, referral reserves, existing referral surplus and new surplus against the referral allocation | `budget-surplus-ledger.test.ts` covers direct unearned allocation, currency/over-allocation, reserve interaction, double-consumption and minor-unit constraints | Does not establish owner withdrawal/transfer authority |
| TAHAWY append-only facts | `0165` guards component accrual and TAHAWY surplus identity against REPLACE | Association suite includes both replacement paths with recursive triggers disabled | Other TAHAWY source families still require their own crosswalk |

### Test inventory observed at this ref

- `tests/association-tahawy-pool-guard.test.ts`: 24 named tests.
- `tests/budget-surplus-ledger.test.ts`: 7 named tests.
- `tests/commission-reserve-terminal-states.test.ts`: 69 named tests.
- `tests/fulfillment-batch-recovery.test.ts`: generic recovery behavior, but not a production Association TAHAWY destination readback test.

The test files create migrated in-memory SQLite databases and inspect trigger behavior. Their existence is test-source evidence. The CircleCI success recorded for commit `867ad340400c6619dffd356b1b110b10e88c7ad8` is the available CI evidence for that exact commit; this audit did not separately invoke Bun or reproduce the suite locally.

### Consequence for implementation order

1. Preserve the existing three-sale, seller-exclusion, canonical-identity, pool-cap, immutable-fact and anti-REPLACE guards.
2. Specify one canonical exact-decimal reconciliation query/result contract for Association TAHAWY, including allocation scoping and explicit zero/held behavior.
3. Apply the same predicate to fulfillment's in-batch guard and commit-then-throw recovery readback.
4. Add production-path tests for equality, one-unit shortfall/overage, duplicate/missing/wrong-component rows and lost-ack recovery.
5. Only after those controls and P0-A currency provenance are closed should the team reconsider any later settlement/reversal/payout contract. No such authority is implied by this crosswalk.

No code, migration, database state, financial policy or payout control changed in this crosswalk.


## 13. Owner project-share policy and Budget Surplus control-plane cross-check

A targeted read of migrations `0106`, `0107`, `0168`, the owner policy API handlers, `budget-surplus-access.ts`, and `tests/owner-policy-settings.test.ts` confirms the following boundaries.

### Project-share exception is a policy flag, not a funds writer

- Migration `0106` creates one `project_share_exception` setting, initialized disabled at version zero, plus append-only audit events.
- Migration `0107` requires a new audit event to describe the setting's current state/version before that event can be inserted.
- The API mutation requires the configured owner identity, an explicit Arabic confirmation phrase, a reason, UUID idempotency key and rate limit; it writes an audit event and versioned policy setting in one D1 batch, then reads the setting back.
- Migration `0168` blocks `INSERT OR REPLACE` and deletion of the policy setting and blocks replacement of audit identities. This complements the existing append-only update/delete guards.
- `tests/owner-policy-settings.test.ts` contains 6 named tests covering disabled initial state, unaudited update rejection, matching audited update, immutable audit rows, duplicate idempotency, stale/fabricated audit rejection, and `0168` anti-REPLACE/deletion behavior.
- None of these mechanisms transfers the project share, changes its percentage, releases a reserve, creates a beneficiary payment, or records external payment proof. The owner endpoint is strictly policy metadata.

### Budget Surplus is a protected read surface, not a disposition workflow

- `canReadBudgetSurplus` fails closed unless both the actor ID and configured owner ID are non-empty strings and exactly match after trimming.
- The owner ledger handler returns the existing minor-unit and TAHAWY entries/totals and project-share policy audit; it is a read projection, not a withdrawal/transfer operation.
- `tests/budget-surplus-access.test.ts` has 3 named cases for exact configured-owner access, missing-identity fail-closed behavior and whitespace handling.
- `tests/budget-surplus-ledger.test.ts` has 7 named cases for source allocation, currency, caps, reserve interaction, immutability and minor-unit constraints.
- In the checked-in source path inventory, no Budget Surplus owner withdrawal/transfer writer was identified. This is a bounded finding, not proof that no external operator, provider or future deployment process can move funds.

### Owner session consistency remains a separate security follow-up

The existing financial writer authorization map already records that owner Budget Surplus read and project-share metadata handlers resolve `currentUser()` without explicitly pinning a `first-primary` session; the project-share handler then obtains its database separately. This does not negate the configured-owner check or the audited metadata protocol, but it leaves a session-consistency/revocation-freshness improvement before treating the owner control plane as high assurance.

Required future correction: resolve the owner session and perform owner verification, idempotency/audit/policy reads, batch and readback on the same first-primary session, with an API-level regression test. Do not infer that the setting itself authorizes a financial movement.

### Disposition

- Project-share exception: **policy metadata writer confirmed; financial reallocation/payout writer not established by this bounded inventory.**
- Budget Surplus: **owner-only read controls and append-only source ledgers confirmed; withdrawal/transfer writer not established by this bounded inventory.**
- Existing migration/test evidence protects metadata and ledger integrity but does not supply financial disposition authority.
- No code or migration changed in this pass; PDSE execution and write authority remain hard false.


## 14. FX reporting-conversion writer and immutable evidence boundary

The API/source trace narrows the current FX path:

- `createOrderReportingConversion` uses a `first-primary` session, resolves the current user on that session, requires merchant role, and loads only a fulfilled order owned by that merchant.
- Source amount and currency are derived from the persisted order; client input supplies only the order ID and rate-snapshot ID. The handler rejects unsafe source amounts, requires the selected snapshot's source currency to equal the order currency, and derives the target amount using integer arithmetic.
- The imported `persistCurrencyConversion` writer accepts only `reporting | comparison` at the type boundary and repeats a runtime purpose check. It loads the immutable rate snapshot, validates the conversion payload, writes one immutable conversion row, checks affected-row metadata when available, then verifies the generated row by readback. On insert conflict it re-reads the unique identity and reuses only an exact immutable match.
- Settlement purpose is excluded in both the writer and the API response path. This is reporting/comparison valuation, not a money transfer or settlement conversion.
- Migration `0168` now also prevents `INSERT OR REPLACE` collisions for exchange-rate snapshots, currency conversions, gold price snapshots and gold conversions.

### P0-A precision provenance remains a blocker

The current conversion handler and writer still derive source and target minor digits through `getCurrencyMinorDigits`, which uses the executing runtime's `Intl.supportedValuesOf` and `Intl.NumberFormat`. That is a fail-closed runtime metadata lookup, but it is not an immutable, approved SWENETR currency-definition release. The conversion row stores source/target digits but not source/target currency-definition release IDs. The source order currently supplies currency and amount, not a complete source-time precision tuple.

Therefore:
1. Do not describe the conversion record as carrying complete historical currency provenance.
2. Do not reuse the reporting writer for settlement.
3. After the approved registry release and schema contract are frozen, propagate the order's source release and the target's independently approved purpose-scoped release into conversion payload, idempotency identity, immutable row and readback.
4. Keep the current reporting-only behavior and fail-closed boundary until that contract is implemented and tested.

**Disposition:** API authentication/ownership and immutable reporting-conversion persistence are present; full currency-definition provenance is not. No FX runtime behavior or schema changed in this pass.


## 15. Referral settlement: minor-unit writer versus TAHAWY entitlement projection

A focused cross-check of `referral-settlement-writer.ts`, `referral-settlement-attribution.ts`, `referral-settlement-tahawy.ts`, the fulfillment API path, and the settlement tests establishes an important boundary.

### What the production referral writer currently commits

- `settleHeldReferralReserve` builds verified attribution from the fulfilled order, immutable merchant ancestry and route evidence, then writes the settlement header, reserve reclassification rows, minor-unit tree rewards, transaction-referral rewards, route-role evidence, minor-unit referral Budget Surplus entries and audit event in one D1 batch.
- The writer's `exactReadback` compares the complete expected rows for those destinations, verifies the audit/header and reserve state, and checks the aggregate minor-unit equation:
  `tree rewards + transaction rewards + referral Budget Surplus = allocation referral_share_minor`.
- It separately checks that the sum of tree path contributions equals the aggregate tree reward amount.
- The settlement tests cover atomic rollback, concurrent same-allocation attempts, commit-then-lost-ack recovery, idempotent retry, actor ownership, merchant-only ancestry, customer exclusion, route evidence and reclassification guards.

### TAHAWY referral distribution is a separate, currently non-persisting planner

- The source allocation stores `referral_tree_share_tahawy` and `transaction_referral_share_tahawy`; fulfillment records their component-accrual source facts.
- `buildReferralTreeTahawyPlan` is a pure arithmetic planner. It distributes the exact merchant-only tree pool across verified merchant paths, applies the geometric depth weights, aggregates beneficiary amounts and exposes fractional remainder or unearned TAHAWY.
- The production `referral-settlement-writer.ts` does not import or invoke that planner, does not create referral-tree TAHAWY beneficiary rows or referral TAHAWY surplus rows, and its exact readback does not reconcile either TAHAWY component.
- `tests/referral-settlement-tahawy.test.ts` contains five planner tests. They establish arithmetic and eligibility behavior, not a D1 persistence writer, atomicity, idempotency or commit-then-throw readback.
- The current aggregation-choice API can read an existing `referral_tree_rewards.amount_tahawy` claim, but that downstream read path does not prove that this referral settlement writer materializes the correct amount or a conserved TAHAWY pool.

### Confirmed gap and safe implementation sequence

The current minor-unit referral reserve settlement must not be described as completing TAHAWY referral entitlement settlement. The missing destination equation is:

`SUM(referral_tree_rewards.amount_tahawy) + SUM(referral_TAHAWY_surplus.amount_tahawy) + explicit_held_residual = commission_allocations.referral_tree_share_tahawy`

The final surplus table/key and explicit held-residual representation must be resolved against the approved TAHAWY ledger contract before implementation; do not invent a destination table or treat a missing row as zero.

Required sequence:
1. Freeze the referral TAHAWY destination/held-remainder contract, with source allocation identity and immutable rule version.
2. Connect the pure planner to the verified immutable attribution snapshot and prove each planned beneficiary/path matches the minor-unit evidence cohort.
3. Add one atomic persistence path for beneficiary TAHAWY facts and the explicitly classified remainder/held amount, with idempotency and anti-REPLACE protection.
4. Extend the production fulfillment guard and referral settlement exact readback to verify both TAHAWY component pools, not merely component-accrual source rows.
5. Test exact equality, one-unit shortfall/overage, no eligible ancestry, fractional remainder, multiple paths for one beneficiary, values beyond JS safe integers, duplicate/missing/wrong-allocation rows, rollback and lost-ack recovery.

**Disposition:** minor-unit referral settlement is a committed, read-back-verified path; TAHAWY referral beneficiary projection is not established by this writer/test set. This is a confirmed scope gap, not evidence of a corrupted ledger. No financial state changed.


## 16. Transaction-referral TAHAWY has an accrual source but no identified entitlement destination

The same TAHAWY source-family scan exposes a second, distinct gap:

- Commission allocation arithmetic persists `transaction_referral_share_tahawy`, and fulfillment creates a `transaction_referral` component-accrual fact for that exact source amount.
- The only migration found that adds a beneficiary TAHAWY amount to a referral reward destination is `0071_referral_tree_reward_tahawy.sql`, which adds `amount_tahawy` to `referral_tree_rewards`.
- The current horizontal transaction-referral reward table/writer stores the minor-unit reward and route-role evidence; no corresponding `amount_tahawy` field, transaction-referral TAHAWY destination ledger, or dedicated transaction-referral TAHAWY writer was identified in the checked-in migration/source inventory.
- The TAHAWY aggregation-choice API accepts `association_reward_tahawy` and `referral_tree_reward` only. It does not accept a transaction-referral TAHAWY source family.
- Existing transaction-referral tests cover beneficiary/target/route-role semantics in minor units; they do not establish a transaction-referral TAHAWY beneficiary ledger or source-to-destination conservation.

### Required owner/product decision before implementation

Do not infer that the transaction-referral 20% TAHAWY component should be paid to the same merchants, in the same proportions, or at the same time as the minor-unit horizontal rewards. The exact beneficiary rule, treatment of terminal executor, absent route, held amount, integer remainder, reversal pairing and aggregation-choice eligibility must be frozen as a separate TAHAWY contract.

Until then:
- retain the immutable allocation and component-accrual source facts;
- do not create a synthetic transaction-referral TAHAWY destination or aggregation claim;
- keep issuance, live-currency settlement and market trading disabled;
- add the missing source-family contract to P0-A/TAHAWY readiness before any writer is authorized.

**Disposition:** transaction-referral TAHAWY source accrual is present; beneficiary projection and aggregation-claim destination are not established by the inspected schema/API. This is a confirmed model gap, not an assertion that any existing balance was lost. No financial state changed.


## 17. TAHAWY aggregation choice API and presentation boundary

A targeted trace of `getMyTahawyAggregationLedgerStatus`, `recordMyTahawyAggregationChoice`, the aggregation-book schema and the checked dashboard/home route sources establishes the following:

- The status endpoint uses a `first-primary` session, scopes entries to the authenticated account, summarizes each currency/precision context independently using exact integer arithmetic, and fails closed on malformed ledger data.
- It explicitly returns `planningOnly=true`, `swenetrDenominationReconciled=false`, `choiceThresholdReached=false`, `issuanceEnabled=false`, `liveCurrencySettlementEnabled=false`, and `marketTradingEnabled=false`. The provisional denomination ratio cannot unlock a user action.
- The claim endpoint also uses a `first-primary` session. It derives the source beneficiary, amount, currency and order state from persisted records; requires a fulfilled order and a held source; and relies on database guards to bind the exact beneficiary, source family, source amount and currency.
- The endpoint explicitly rejects `direct_live_currency` at present. It does not record a cash-conversion choice, settle cash, issue SWENETR or authorize market activity. It records only a per-source route-choice claim.
- The aggregation book currently permits only `association_reward_tahawy` and `referral_tree_reward`. Transaction-referral TAHAWY is therefore not claimable through this API.
- Source precision is still obtained from runtime `getCurrencyMinorDigits`; it is not tied to an approved immutable currency-definition release. This remains within the previously recorded P0-A provenance blocker.
- The inspected merchant dashboard and home route do not consume these two aggregation endpoints. This bounded UI check does not prove no other client surface exists, but a complete user-facing TAHAWY status/choice journey is not established by these inspected surfaces.

### Required UI/contract sequencing

1. Do not present the provisional planned SWENETR ratio or threshold as an available balance, currency denomination or actionable conversion.
2. Freeze the approved denomination and currency-definition provenance before designing threshold display semantics.
3. Define one account-facing state model distinguishing held entitlement, aggregation claim, compensated/reversed claim, threshold planning and disabled live-currency route.
4. Add the missing transaction-referral source family only after its beneficiary and remainder contract is approved.
5. Wire a user-facing surface only after the shared UI surface contract is frozen; test API-to-screen state parity and ensure disabled actions cannot be submitted.

**Disposition:** account-scoped read-only status and held-source claim recording are present; payout/issuance remain disabled; full customer-facing TAHAWY aggregation journey and transaction-referral support are not established by this bounded UI/API trace. No runtime behavior changed.


## 18. Owner Budget Surplus API — session and projection boundary

Focused inspection of `getOwnerBudgetSurplusLedger` and its developer-page consumer establishes:

- The endpoint returns up to 500 recent minor-unit Budget Surplus rows, grouped minor-unit totals, up to 500 recent TAHAWY surplus rows, TAHAWY currency/component counts, and the project-share exception setting plus its latest 20 audit events.
- It does not read `commission_component_accruals`, does not expose the held project-share component accrual, and does not provide an allocation-by-allocation source-to-destination reconciliation.
- `project_share_exception` is a policy toggle and audit trail only. It is not evidence of project-share disposition, a project ledger, or a payment/withdrawal workflow.
- The API calls `currentUser()` before separately obtaining `requireDb()`; it does not explicitly use one `first-primary` session for owner identity, owner binding, policy/audit queries and ledger reads. Record this as a session-consistency proof gap, not as a demonstrated exploit.
- The 500-row limit and grouped counts make this a bounded owner review surface, not an exhaustive reconciliation export.

**Required control before expanding the owner financial cockpit:** use one first-primary session for identity and all owner-scoped reads; provide a separately designed read model that exposes source accruals, destination projections, held residuals and exact allocation-level reconciliation. Keep the surface read-only until P0-A and the shared UI surface contract are frozen.


## 19. Direct order fulfillment versus separate direct-sale / agency writers

A focused trace of `src/lib/api/commerce.functions.ts`, `src/lib/commerce/commission-allocation.ts`, `src/lib/commerce/commission-tahawy.ts`, `migrations/0064_fixed_commission_components_and_referral_ledgers.sql`, and `migrations/0091_tahawy_component_accrual_settlement_fail_closed.sql` establishes:

- The direct merchant sale path is the accepted-order fulfillment handler. It creates an order-linked commission allocation and the four held TAHAWY component accruals; it is not a separate `direct_sale` component or beneficiary payout writer in the inspected model.
- The only active component keys evidenced in the allocation/accrual path are `project`, `referral_tree`, `transaction_referral`, and `association`.
- Agency has no component key or destination writer in this bounded trace. It remains an undefined/future family until the owner explicitly decides scope and allocation semantics; no fifth component is authorized.
- Fulfillment and recovery readback reconcile all four source accruals and minor-unit referral/Association pools. They do not establish the four TAHAWY downstream destination equations. The source-to-destination gaps remain as recorded in the financial lineage matrix.
- Migration 0091 keeps TAHAWY component accruals in held/audit-only state and rejects eligible/payable/paid transitions. Source accrual creation must not be described as settlement.

**Boundary:** source and migration inspection only. No direct-sale/agency writer, component, migration or test was added; no commission percentage, entitlement, reserve, payout or financial state changed.


## 20. Owner financial reconciliation read-model acceptance contract

The current owner Budget Surplus endpoint is a bounded surplus/policy projection, not a complete financial reconciliation surface. Its 500-row limits, lack of component-accrual reads, and separate identity/database acquisition prevent it from proving source-to-destination completeness for an allocation.

### Required query boundary

1. Resolve the authenticated actor, configured owner identity, policy state, source allocations, component accruals, destination ledgers, held residuals and reconciliation evidence through one authoritative first-primary session.
2. Bind every query to the same verified owner identity; do not trust a client-supplied owner/account identifier.
3. Read by stable allocation/source identifiers and paginate deterministically. A recent-row limit may support a dashboard, but must never be presented as an exhaustive reconciliation result.
4. Return an explicit coverage state: complete, incomplete, legacy-unknown, or unavailable. Missing destination rows must not be silently interpreted as zero or paid.
5. Keep minor-unit and TAHAWY amount domains separate. Minor units use safe exact integer arithmetic; TAHAWY remains canonical decimal strings. No SQLite SUM(REAL) or JavaScript Number for TAHAWY.

### Required allocation-level projection

For each allocation, expose source order and immutable currency provenance, the four component source accruals, each known destination family, explicit held residual/reason, reversal/terminal state, and the exact equation result. The read model must not manufacture a destination for project share or transaction-referral TAHAWY while their contracts remain undefined.

For Association and referral-tree TAHAWY, report reconciliation as unproven until the respective beneficiary + surplus + explicit-held-residual equation is verified against the immutable allocation amount. Project-share and transaction-referral components must remain visibly held/unresolved rather than being represented as available owner balance or user entitlement.

### Acceptance tests before implementation

- Actor identity, owner binding, policy, source and destination reads all use the same first-primary session.
- A non-owner cannot retrieve any allocation or policy detail by changing identifiers.
- More than 500 rows are paginated without dropping rows or double-counting totals.
- Duplicate, missing, wrong-allocation and wrong-component destinations fail closed.
- An explicit held residual reconciles only when its persisted reason and source lineage match; an absent residual is not inferred.
- Association and referral-tree TAHAWY compare decimal strings exactly, including values above 64-bit and JS safe-integer ranges.
- A source allocation with an unresolved destination reports incomplete, never complete or paid.
- Historical unknown currency provenance remains explicit and is excluded from precision-dependent aggregation.
- Read-model retries and pagination produce stable, duplicate-free results.

**Gate:** this is a read-model contract only. It does not authorize an owner financial cockpit redesign, UI implementation, a project-share destination, transaction-referral TAHAWY distribution, a payout/withdrawal writer, or any financial state change. P0-A currency provenance and the shared UI surface contract remain prerequisites.


## 21. Referral Tree TAHAWY persistence boundary — schema, bulk writer and claimability (2026-11-10)

A current-head trace across `migrations/0071_referral_tree_reward_tahawy.sql`, `src/lib/commerce/referral-settlement-tahawy.ts`, `src/lib/commerce/referral-settlement-writer.ts`, `src/lib/commerce/referral-settlement-sql.ts`, `src/lib/api/commerce.functions.ts`, and the focused tests resolves the earlier planner-versus-writer boundary more precisely:

1. Migration 0071 adds `referral_tree_rewards.amount_tahawy TEXT NOT NULL DEFAULT '0'` and an immutable-update trigger. The column's existence alone does not mean the settlement writer populates it.
2. `buildReferralTreeTahawyPlan` is a pure planner. It derives merchant-only weighted allocations, per-path integer remainder and no-ancestry unearned amount, then verifies the full BigInt pool equation. Its five focused tests cover arithmetic/eligibility, not persistence.
3. The production writer's `treeRewards` expected rows contain `amount_minor` but not `amount_tahawy`. Its fixed bulk-column allowlist and INSERT omit `amount_tahawy`; new rows therefore receive the migration default `'0'` on this writer path.
4. The writer's exact readback SELECT and expected-row key list also omit `amount_tahawy`. A committed minor-unit settlement can therefore pass its current exact readback without proving the TAHAWY amount.
5. The aggregation-choice API reads `referral_tree_rewards.amount_tahawy` but requires a canonical positive decimal string (`/^[1-9][0-9]*$/`). Thus a row created through the inspected writer path with the default `'0'` is not a claimable positive TAHAWY entitlement. This is a source-path mismatch, not evidence that any user balance was debited or lost.
6. The planner's `fractionalRemainderTahawy` and `unearnedTahawy` are computed outputs only. The inspected referral settlement writer does not persist either value to a referral TAHAWY surplus destination or explicit held-residual record.

### Required integration gate

Before describing referral-tree TAHAWY as settled or claimable, a separately authorized implementation must: (a) derive the plan from the same immutable attribution snapshot and allocation source amount; (b) atomically persist each beneficiary amount and its path-level evidence, plus any approved surplus and explicit held residual; (c) include `amount_tahawy` in the fixed INSERT allowlist and exact readback; (d) add source/destination equality to fulfillment/recovery and referral settlement readbacks; (e) preserve immutable identities and idempotent commit-then-throw recovery; and (f) prove claim-source binding to the exact allocation/component, currency provenance and beneficiary. The equation remains `beneficiary TAHAWY sum + TAHAWY surplus + explicit held residual = allocation.referral_tree_share_tahawy`.

**Evidence boundary:** static inspection at the current PR head and review of the existing pure-planner and SQLite writer test sources; no tests executed and no runtime, migration, API, ledger or financial state changed. Do not remove the default or immutability guard as a workaround; the destination contract and P0-A currency provenance must be frozen first.


### Path-level TAHAWY evidence shape

The pure `ReferralTreeTahawyPlan` currently returns only aggregate `{ userId, amountTahawy }` beneficiary rows plus pool/remainder totals. Internally, `buildReferralTreeTahawyPlan` computes `amountsByPath` keyed by merchant path, beneficiary and depth, and verifies that those keys match the minor-unit path evidence; however, it does not expose those per-path amounts in its returned plan. The existing `referral_tree_reward_path_contributions` writer persists path-level `amount_minor` only. A future persisted TAHAWY integration must decide whether to extend that path contribution record with immutable `amount_tahawy` or introduce a separately versioned TAHAWY path-evidence record. Do not rely solely on the aggregate beneficiary row where one beneficiary can receive amounts across multiple merchant paths. Acceptance must prove `SUM(path amount_tahawy by beneficiary) = beneficiary amount_tahawy`, and `SUM(all path amount_tahawy) + approved remainder/held destinations = allocation source pool`, including duplicate beneficiary across paths and deterministic ordering.


## 22. Transaction Referral TAHAWY destination and claimability boundary (2026-11-10)

A focused trace of `commission-tahawy.ts`, migration 0068, the referral settlement writer/plan, migration 0072 and `recordMyTahawyAggregationChoice` distinguishes component accrual from a beneficiary entitlement:

1. The immutable commission allocation and `commission_component_accruals` schema explicitly carry a `transaction_referral` TAHAWY source amount. The accrual defaults to `held` and is tied to the allocation snapshot.
2. The minor-unit transaction-referral writer creates `transaction_referral_rewards` for eligible merchant participants, writes route-role evidence and reserve reclassifications, and exact-readbacks those minor-unit records. It does not derive or persist a corresponding per-merchant `amount_tahawy` value.
3. `distributeTransactionReferralPool` is a minor-unit equal-split helper. The TAHAWY tree planner is explicitly registration-tree/merchant-ancestry logic and does not define transaction-referral beneficiaries, route terminal-executor semantics, or a TAHAWY allocation rule for transaction-referral participants.
4. `budget_surplus_tahawy_entries` permits `component_key='transaction_referral'`, but the inspected referral settlement writer's surplus builder and insertion path write only the minor-unit `budget_surplus_entries`; no transaction-referral TAHAWY surplus write was found in this path.
5. Migration 0072 restricts `tahawy_aggregation_book_entries.source_entitlement_type` to `association_reward_tahawy` and `referral_tree_reward`. The claim endpoint accepts only those same two types. There is no transaction-referral TAHAWY claim source in this contract.
6. Therefore, the transaction-referral component accrual remains a held source fact in the inspected path; minor-unit transaction-referral rewards do not establish TAHAWY beneficiary entitlements, and the component must not be described as claimable or paid.

### Required decision and implementation gate

Do not infer that each horizontal route participant is entitled to the transaction-referral TAHAWY pool, nor invent a terminal-executor or absent-route rule. The owner-approved contract must specify: eligible recipient cohort and role exclusions; whether the pool follows equal horizontal participant allocation or another rule; no-route and no-beneficiary treatment; integer remainder destination; whether and when a positive beneficiary entitlement can be claimed; exact reversal/compensation behavior; and source currency/precision release provenance. Only then may a writer, immutable destination schema, exact readback, claim-source enum and tests be implemented together.

Required eventual conservation equation: `SUM(transaction-referral beneficiary amount_tahawy) + SUM(transaction_referral TAHAWY surplus) + explicit held residual = commission_allocations.transaction_referral_share_tahawy`. The equation must be allocation-scoped, exact decimal-string/BigInt, and tied to the same primary-backed settlement session and immutable rule version.

**Evidence boundary:** static source/schema/test inspection at current PR head. No production writer, schema, claim API, financial state or UI changed; no tests were executed.
