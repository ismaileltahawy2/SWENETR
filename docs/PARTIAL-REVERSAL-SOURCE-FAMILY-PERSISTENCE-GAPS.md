# Partial Reversal — Source-Family Persistence and Authorization Gaps

Date: 2026-11-08  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Audited head: `4b19ddfa4e623b9da946f8669bcfa290abf73ca3`  
Status: static schema/trigger audit; design evidence only

## Scope

This audit follows the four financial source families already identified in the source-family boundary map. It reads the current branch versions of migrations 0068, 0069, 0071, 0072, 0079, 0156 and 0157, plus the current commerce API module. It does not claim a complete repository-wide writer/call-site inventory.

## Persisted source facts versus missing provenance

| Source family | Persisted source facts confirmed | Missing or separate contract |
|---|---|---|
| Referral-tree TAHAWY | Migration 0071 adds immutable `amount_tahawy` to `referral_tree_rewards`. The legacy aggregation claim in 0072 records source entitlement identity, TAHAWY amount, optional source minor-unit amount, currency, `source_minor_digits`, FX context and policy version. | The reward itself does not gain a currency-definition release/version from 0071. The claim's `source_minor_digits` is bounded 0–4 but is not tied to an immutable registry release. A claim is not proof that the underlying historical reward carried that provenance at source creation. |
| Association TAHAWY | Migration 0069 stores allocation/order/merchant/product identity, TAHAWY amount, currency, rule version and eligibility snapshot. It checks allocation currency/rule and verified same-product eligibility. | No source-time minor-digit exponent or currency-definition release is persisted on this TAHAWY source row. The separate `association_pool_rewards` minor-unit projection must be compensated with it, not treated as optional evidence. |
| Commission component accruals | Migration 0068 stores allocation/order/component, exact TAHAWY amount, currency, rule version, held/eligible/payable/paid/reversed status and idempotency key. Insert trigger binds amount/currency/rule to the immutable allocation snapshot. | No minor-digit exponent or currency-definition release is stored on the accrual. The component row is an accrual projection, not by itself proof of the complete underlying beneficiary/reserve settlement. |
| Transaction Referral | The source-family audit identifies minor-unit reward, beneficiary/route target and role evidence, alongside separate commission-component accrual and referral-reserve settlement/reclassification facts. | It is a multi-row source contract. Reversing only the reward row or only the TAHAWY component would leave reserve, destination, route-role or audit evidence inconsistent. Migration 0150/0156 guards are not a generic partial-reversal protocol. |

## Terminal-state bridge constraints

1. Migration 0072 creates an append-only TAHAWY aggregation book. Its unique partial index permits one legacy reversal per claim, and its trigger requires exact equality with the claim across account, route, source identity, TAHAWY amount, optional source minor amount, currency, minor digits, FX context and policy version. This is a one-full-reversal contract, not a partial ledger.
2. Migration 0079 requires that exact legacy reversal before a claimed Referral Tree source can transition to cancelled/reversed, and before a claimed Association TAHAWY source can transition to reversed. Adding partial rows elsewhere does not satisfy that trigger.
3. Migration 0156 blocks direct terminal inserts for Referral Tree, Transaction Referral, Association TAHAWY and component accruals; it also blocks first terminal transitions for Transaction Referral and component accruals. It explicitly preserves the existing 0079 Referral/Association claim contract.
4. Migration 0157 blocks every new first transition of an Association TAHAWY reward to reversed until the paired minor-unit and TAHAWY projections have reviewed atomic controls. A claim reversal alone cannot override this paired-projection guard.
5. Historical terminal rows are intentionally preserved. A future bridge must not rewrite them or silently treat a pre-existing divergent Association pair as a valid newly-created outcome.

## Authorization boundary

- Existing application code must derive the authenticated actor, role and source ownership before writing a financial transition. A direct SQL caller does not inherit those application checks.
- The reviewed 0143 settlement-audit linkage proves that an audit row belongs to the exact preparing settlement/allocation/order/actor/action/idempotency transition. It does not independently prove that the actor has merchant role or owns the source merchant account.
- Therefore, copying the settlement audit shape into a reversal table would not establish source authorization. A reversal writer needs an explicit source-family authorization proof (or a database-restricted write boundary) and must bind the actor to the exact source owner and permitted action.
- The current audit did not identify a production partial-reversal endpoint or writer. No API replay, authorization, or terminal transition is implied by the synthetic SQLite prototype.

## Required production contract before implementation

A production source-family proposal must specify, independently for each family:

1. Exact source table/key and immutable amount/currency facts.
2. Authoritative currency minor digits and immutable currency-definition release at source creation; legacy rows without evidence remain readable but fail closed for precision-dependent reversal.
3. Net prior consumption and all destination/paired projections that reduce the reversible amount.
4. Actor identity, role, source ownership, allowed action and database enforcement boundary.
5. Same-key exact-payload replay returning the persisted original result; changed-payload conflict; distinct-key cumulative cap.
6. Append-only reversal evidence and exact primary-session readback.
7. A versioned bridge from legacy full reversal to partial rows, including mutual exclusion and exact cumulative-equality rules. Existing 0072/0079/0156/0157 protections must remain intact until the bridge is independently reviewed.
8. One atomic Worker/D1 batch for the source facts, reversal evidence, audit and any paired projection, plus commit-then-lost-ack fault injection and hosted D1 concurrency evidence.

## Sequencing

- Keep the generic validator and disposable prototypes isolated.
- Keep the referral-reserve fixture restricted to the referral reserve bucket and net-consumption semantics already documented for migration 0123.
- Treat Referral Tree as a possible later source-specific design, not as implementation-ready: its source-time currency provenance and 0072/0079 bridge remain unresolved.
- Keep Association excluded until both projections can be compensated atomically.
- Keep Transaction Referral excluded until the multi-row reserve/reward/route-role contract is fully mapped.
- Keep component accruals as a dependent projection, not an independent generic source.

## Verification and non-actions

This checkpoint is a static read of the named migrations and API module. No local test execution is claimed. No production migration, table, writer, endpoint, source status change, payout, reserve release, currency registry activation, deployment, merge or money movement was performed. The successful CircleCI result recorded for audited head `ce1ecd0291680c5056396f8662b740b5a708e372` applies to that exact head and its configured workflow only; it does not prove production readiness or hosted Cloudflare D1 behavior.


## Child-evidence lineage confirmed in settlement migrations — 2026-11-09

A focused read of migrations 0137, 0148, 0149, 0150, 0155, and 0156 confirms that the two referral reward families have distinct append-only child-evidence contracts in addition to their aggregate reward rows:

- **Referral Tree:** `referral_tree_reward_path_contributions` links each child row to the settlement and aggregate reward and records beneficiary, customer/merchant path kind, subject merchant/path key, child, depth, weight numerator, amount/currency/rule, ordered ancestry edge/rule versions, canonical path snapshot, path identity, and idempotency key. Its source guard binds the child to the exact held aggregate and verified settlement ancestry; the settlement commit guard requires the aggregate to be fully explained by its path rows. These rows are append-only and are not separate payout destinations.
- **Transaction Referral:** `transaction_referral_reward_route_participants` links each child row to the aggregate reward, settlement, allocation/order, beneficiary merchant, order snapshot, chain, fulfillment evidence, hop, sequence, source/receiver role, source/receiving merchants, rule version, evidence snapshot, path identity, and idempotency key. The source guard binds each role to the exact fulfilled order snapshot hop and aggregate reward; the commit guard requires the complete exact role set. Migration 0155 further constrains horizontal beneficiaries to verified source merchants and excludes the terminal executor from the beneficiary cohort. These rows are append-only and explain an aggregate reward rather than create extra monetary destinations.

This means a future reversal cannot safely append only a negative/compensating aggregate reward or only a TAHAWY component row. It must define how the original aggregate and every child evidence row remain historically immutable while the net entitlement is reconciled, and how reserve reclassification/destination conservation and audit linkage are updated atomically. No child-evidence reversal protocol currently exists in the inspected migrations.

The terminal-state gate is migration `0156_fail_closed_terminal_source_transitions.sql` (not a generic reversal writer): it blocks direct terminal inserts for Referral Tree, Transaction Referral, Association TAHAWY and component accruals, and blocks first terminal transitions for Transaction Referral and component accruals. Migration 0157 separately blocks Association TAHAWY reversal without paired minor-unit + TAHAWY controls. These guards preserve fail-closed behavior; they do not authorize partial reversal or remove the earlier 0079 claim-scoped full-reversal requirement.

**Disposition:** keep Referral Tree and Transaction Referral as separate source-family designs. Their child evidence, aggregate destination, reserve reclassification, and settlement audit contracts must each be covered by source-specific append-only compensation evidence and exact readback before any production writer is considered. Static migration/source inspection only; no test execution or runtime/financial changes in this pass.


## 2026-11-09 — source-family authorization decision matrix

The current settlement writer provides a useful but narrow precedent: `settleHeldReferralReserve` receives an actor derived by the authenticated API, and its source loader requires a fulfilled order whose `merchant_id` equals that actor's ID. The API call sites inspected use a `first-primary` D1 session. This proves the existing *settlement* actor/ownership check; it does not authorize a reversal actor or establish that every source family should use the same role rule.

The reversal design must keep these authorization subjects distinct:

| Source family | Protected source/beneficiary facts | Authorization proof a future writer must bind | Current disposition |
|---|---|---|---|
| Referral reserve (first bounded candidate) | Reserve → allocation → order → merchant; bucket/reason; gross and net reclassification balance; destinations | Authenticated actor; approved action capability; exact source-owner/merchant relationship where applicable; source allocation/order identity; source status and net balance read on first-primary | Test-only fixture may proceed; production writer blocked |
| Referral Tree | Aggregate beneficiary reward plus every path-contribution child, settlement ancestry and reserve reclassification | Actor/action authorization for the exact source entitlement; beneficiary and path identity; settlement/allocation/order linkage; all child evidence and destination conservation | Separate design only; 0072/0079 bridge and precision provenance unresolved |
| Transaction Referral | Beneficiary merchant reward plus each route-role participant, fulfilled order snapshot, hop, route chain and reserve destination | Actor/action authorization tied to the exact source entitlement and route; prove source/receiver roles and beneficiary; reconcile all route-role children and destinations | Excluded pending multi-row protocol |
| Association TAHAWY | TAHAWY reward plus paired minor-unit `association_pool_rewards`, exact product eligibility and merchant beneficiary | Actor/action authorization for both paired projections; exact product/merchant/allocation/order evidence; paired amounts/currency/rule and eligibility; atomic paired compensation | Excluded pending paired-projection protocol |
| Commission component accrual | Allocation/order/component, beneficiary, TAHAWY amount, currency/rule and lifecycle status | Actor/action authorization for the parent allocation/source; prove this accrual is not being reversed independently of its beneficiary/reserve/destination projections | Dependent projection; never a stand-alone reversal source |

### Mandatory authorization evidence for any future writer

1. Derive the actor from the authenticated session on the server; never accept `actor_user_id`, role, beneficiary, merchant owner, source amount, or capability as trusted client facts.
2. Resolve the exact source row and its complete parent chain on the same first-primary database session used for the write/readback. Bind actor, role, action capability, source owner, source ID, allocation/order ID, and source-family discriminator into the authorization decision.
3. Persist an append-only authorization snapshot containing actor ID, effective role, capability/policy version, source owner and identity, action/reason, request correlation/idempotency identity, and decision timestamp. Do not treat a settlement audit row as reversal authorization merely because it links actor to settlement.
4. Re-evaluate authorization on exact-key replay. A replay may return the original persisted result only when authenticated actor, permitted action, source identity, source family, denomination, and canonical full payload all match; otherwise return a conflict/forbidden result without mutation.
5. Enforce the boundary below the API as well: use a database-restricted writer boundary or trigger-validated immutable authorization evidence so direct SQL cannot bypass source ownership, role/capability, family, or append-only rules.
6. Fail closed if source ownership, actor status/role, capability version, source lineage, or the required authorization snapshot is absent or ambiguous. Do not infer authority from beneficiary identity or from access to a ledger read endpoint.

### Decisions deliberately not inferred

The repository evidence does not settle who is entitled to initiate each class of reversal (beneficiary, source merchant, platform owner/admin, or a designated accounting/audit actor), whether a dual-control approval is required, or which reason codes are acceptable. Those are policy decisions, not safe implementation defaults. Keep production reversal disabled until an owner-approved role/action matrix names the initiator, approver (if any), allowed reasons, and escalation path per source family. This is an explicit human approval gate; no permission is inferred here.

Static source/design review only. No API, role, permission, schema, test, reserve, reward, payout, or financial state changed.


## 2026-11-09 — Referral Tree first-terminal-transition gap

A focused trigger review of migrations 0064, 0066, 0079, 0080 and 0156 establishes a narrower gap than the existing claim-scoped bridge:

- Migration 0064 makes Referral Tree reward financial facts immutable and prevents deletion, but does not guard status transitions.
- Migration 0066 blocks insertion directly into `eligible`, `payable`, or `paid`, and blocks updates into those payout states. It does not block `cancelled` or `reversed`.
- Migration 0079 requires the exact legacy TAHAWY claim reversal before a claimed Referral Tree source may transition to `cancelled` or `reversed`. This guard is conditional on a claim existing.
- Migration 0080 preserves terminal-state immutability after a source has already become terminal; it is not a general first-transition authorization gate.
- Migration 0156 (`0156_fail_closed_terminal_source_transitions.sql`) blocks direct insertion of Referral Tree rows as `cancelled` or `reversed`. It adds first-terminal-transition update guards for Transaction Referral and component accruals, but deliberately does not add the corresponding Referral Tree update guard.

**Disposition:** an unclaimed Referral Tree reward appears able to receive a first direct status update to `cancelled` or `reversed` unless another trigger outside this reviewed set prevents it. This is a confirmed missing guard in the reviewed migration set, not yet a runtime-proven successful SQL transition. Keep this source family fail-closed; do not use the gap as a path to reverse production rows.

### Required regression proof before any remediation is accepted

1. Apply the complete ordered migration set to an isolated SQLite database and insert a valid Referral Tree reward in `held`.
2. Attempt separate first transitions from `held` to `cancelled` and `reversed` with no TAHAWY claim; assert both are rejected and the row remains byte-for-byte unchanged.
3. Repeat with a valid TAHAWY claim; assert the existing 0079 exact full-reversal requirement remains in force and that an unrelated or mismatched reversal cannot authorize the transition.
4. Assert terminal rows remain immutable and cannot be reopened; retain historical-row compatibility tests.
5. Enumerate every trigger attached to `referral_tree_rewards` from the fully migrated SQLite schema, so the test documents the complete trigger set rather than only selected migration files.

No migration fix is included in this checkpoint. The guard's desired authorization semantics and any reviewed compensation workflow must be specified before a production schema change. The regression is a required test/design item, not evidence that the test has already run.


### Follow-up evidence — complete migration-tail scan and isolated SQLite reproduction (2026-11-09)

A repository-tree scan enumerated all **99 SQL migration files from 0064 through 0157** on the audited branch head. The table `referral_tree_rewards` is created in 0064, so earlier migrations cannot have attached triggers to it before its creation. Across the complete later migration tail, the relevant status-transition controls are:

- 0066: blocks payout statuses `eligible/payable/paid`, not `cancelled/reversed`.
- 0079: blocks a first transition to `cancelled/reversed` only when a matching TAHAWY claim exists without its exact reversal.
- 0080: blocks reopening after the row is already `cancelled/reversed`.
- 0156: blocks direct terminal insertion, but does not add a Referral Tree first-terminal-update trigger.
- Other Referral Tree triggers in the scanned tail govern amount, identity, attribution, allocation, reserve reclassification, path evidence, and beneficiary constraints; none adds the missing general first-terminal-update gate.

A minimal isolated SQLite reproduction using the reviewed 0079, 0080, and 0156 trigger definitions produced these results:
- unclaimed `held → cancelled`: **accepted**;
- claimed `held → reversed` without a claim reversal: **rejected** by the 0079 claim-compensation trigger;
- reopening the already-cancelled unclaimed row: **rejected** by the 0080 terminal-immutability trigger.

**Evidence boundary:** this is a runtime reproduction of the relevant trigger logic, not a database created by applying the full 161-file migration chain. The full-chain SQLite regression and complete live `sqlite_master` trigger enumeration remain outstanding. The static tail scan plus isolated reproduction confirms the gap's mechanism; it does not replace the full-schema test.

**Immediate safe disposition:** keep unclaimed Referral Tree first-terminal transitions blocked in any future production writer until a reviewed compensation/authorization contract exists. Do not infer who may cancel/reverse, and do not add a blanket production trigger without specifying how legitimate reviewed cancellation/reversal can later be authorized. A forward-only guard must preserve 0079's exact claim-compensation semantics and 0080 terminal immutability.


### Exact-head CI status refresh — 2026-11-09

- Audited branch head: `45bb6e2cb534ad2784578cde3d87927da8d09884`.
- GitHub commit status API reports `ci/circleci: verify` = **success** for this exact SHA at `2026-11-09T02:03:34Z`.
- This is the configured CircleCI status only. It does not mean the full-migration Referral Tree regression has been added or run, and it does not convert the isolated trigger reproduction into full-schema evidence.
- PR #72 remains open and Draft; no merge or deployment occurred.


## 2026-11-09 — owner approval closes reversal role-allocation policy gate

The project owner approved the role separation recorded in `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md`:

- A merchant/transaction participant may request and substantiate a reversal for a transaction they are legitimately associated with, but may not approve or execute it.
- The project owner or explicitly delegated financial approver approves/rejects the exact request.
- The accounting agent executes only an approved instruction.
- An independent audit agent verifies authorization, source lineage, amount conservation, idempotency and readback without modifying ledger facts.
- Original entries remain immutable; compensation is append-only. Paid-beneficiary recovery requires a separate legally reviewed receivable/debt or settlement process, not an automatic clawback.
- A second approval for high-risk cases requires a separately defined owner-controlled threshold; none is inferred.

**What this closes:** the prior human question about who may request, approve, execute and audit.

**What remains blocked:** production reversal persistence/writers and all source-family-specific gates. This policy does not override migrations 0072/0079/0080/0156/0157, does not close P0-A currency precision provenance, and does not prove full-schema Referral Tree terminal guards. No runtime, schema, migration, test, source state, payout, reserve release, or money movement is authorized by the policy approval alone.



### Authorization policy reconciliation — 2026-11-09

The owner-approved generic reversal role separation is no longer an open question. The canonical policy in `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md` permits an associated merchant/transaction participant to request with evidence, reserves approval/rejection to the project owner or delegated financial approver, limits execution to the accounting agent after approval, and assigns independent review to the audit agent. Self-approval/execution/audit conflicts are prohibited.

This approval does **not** define the Referral Tree-specific authorization predicates needed to remediate the unclaimed first-terminal transition. Still required before a production trigger/writer:
- exact relationship that qualifies a merchant/participant to request cancellation or reversal of a particular aggregate reward;
- distinct, allowed reason/evidence categories for `cancelled` versus `reversed`, including the lifecycle point at which each is valid;
- whether an unclaimed `held` reward can ever be reversed, or only cancelled, and what source/destination evidence is required;
- immutable linkage from request and owner decision to the reward, order/allocation, path-contribution children, reserve reclassification and any resulting compensation;
- server-derived requester/approver/executor identities and capability-policy version, with independent audit readback.

Do not infer these source-family rules from the generic role table, existing settlement actor checks, or the legacy TAHAWY claim path. Until they are defined, keep the transition fail-closed in any new writer and do not add a generic status-update escape hatch. This is a design clarification only; no status semantics or permissions are changed here.

## Partial-reversal helper currency identity vocabulary — 2026-11-09

Static re-read of `src/lib/commerce/partial-ledger-reversal.ts` confirms that the pure validation input/output still names its source identity `currencyDefinitionVersion`, while the approved persisted production contract is `currency_definition_release_id` (and TAHAWY source context is `source_currency_definition_release_id`). The helper currently validates equality of a caller-supplied non-empty string; it does not prove that the value is a server-resolved immutable registry release or that it is bound to an authoritative ledger row.

Disposition updated 2026-11-09: the exact PR #72 changed-file patch was enumerated. The only executable TypeScript consumer of `validatePartialLedgerReversal` was its unit test; no production API, route, settlement writer or other runtime module calls it. The pure helper and its unit test now use `currencyDefinitionReleaseId`, aligned with the persisted `currency_definition_release_id` vocabulary. The helper explicitly documents that this value is caller-supplied equality context only: it does not resolve, authenticate or validate registry membership. Synthetic SQLite prototype schemas and the RPC security harness retain `currency_definition_version` as isolated fixtures; they are not production schema specifications. This vocabulary-only refactor does not unblock production reversal, which remains blocked on source-row ancestry, server-derived authorization, immutable release provenance, atomic persistence/readback and source-family transition policy.

Verification: static source inspection only. No helper, test, schema, migration, financial state, or reversal writer changed; no Bun tests were run.


### Exact PR-wide helper-consumer inventory — 2026-11-09

The complete PR #72 changed-file list (93 paths) and returned patch text were scanned for `validatePartialLedgerReversal`, `PartialReversalValidationInput`, `ExactLedgerAmount`, `currencyDefinitionVersion`, and `currency_definition_version`.

- The only executable TypeScript consumer of `validatePartialLedgerReversal` in the PR patch is its own unit test, `tests/partial-ledger-reversal.test.ts`; no production API, route, settlement writer, or other runtime module calls the helper in this PR's changed-file patch.
- The only declared `ExactLedgerAmount` / `PartialReversalValidationInput` shapes are in `src/lib/commerce/partial-ledger-reversal.ts`; the unit test constructs those shapes directly.
- The disposable SQLite test `tests/partial-ledger-reversal-sqlite-prototype.test.ts` has its own hand-written `currency_definition_version` schema and helper fixture option. It is isolated from production migrations.
- `scripts/test-http-rpc-security.mjs` also contains `currency_definition_version` in a separate RPC security harness schema and its test fixtures. This is another synthetic test contract, not a production currency registry or persisted application schema.
- Documentation occurrences describe design vocabulary and are not executable consumers. The PR-wide scan does not establish absence of consumers outside the PR changed-file set or in external integrations.

**Refactor disposition:** within the changed-file scope, a vocabulary-only rename of the pure helper and its unit test to `currencyDefinitionReleaseId` has no production callsite to migrate. However, the rename remains intentionally deferred: it should be performed together with an explicit helper contract that labels the ID as caller-provided provenance context, not registry validation. Keep both synthetic SQLite harnesses clearly identified as fixtures; do not silently convert their schemas into production migration specifications. No code or tests changed in this inventory pass; no Bun tests were run.


## Referral Tree settlement lineage — focused writer and path-child trace — 2026-11-09

A focused static trace of the current PR branch reviewed `referral-settlement-attribution.ts`, `referral-settlement-snapshot.ts`, `referral-settlement-plan.ts`, `referral-tree-path-contributions.ts`, `referral-settlement-writer.ts`, its SQL statement builder, and the SQLite writer tests.

### Persisted entitlement graph

- One aggregate `referral_tree_rewards` row is materialized per beneficiary and allocation. Its deterministic ID is derived from allocation plus beneficiary. The aggregate amount is the sum of its verified merchant-path contributions.
- Each `referral_tree_reward_path_contributions` child stores settlement/allocation/order, aggregate reward ID, beneficiary, merchant path subject/key, child, depth, geometric weight numerator, amount/currency/rule, ordered ancestry edge/rule IDs, canonical path snapshot, deterministic path identity and idempotency key.
- The materializer verifies that the beneficiary is the exact user at the declared depth in the immutable attribution snapshot, rejects duplicate deterministic path identities, and requires child contribution amounts to sum exactly to each aggregate reward.
- Customer ancestry is explicitly excluded from the current attribution resolver and migration 0153 rejects customer-path entitlement inserts. The current path-child contract is merchant-only; do not carry older customer-path assumptions into reversal design.
- The settlement writer writes the aggregate reward, all path children, reserve reclassification destinations, transaction-referral rewards/route-role evidence, surplus entries, settlement header and audit event as one batch. It does not pay beneficiaries: rewards remain `held`, and payout-state transitions remain blocked.

### Existing settlement readback boundary

The writer's `exactReadback` compares the exact expected row sets and selected columns for reclassifications, aggregate rewards, path children, transaction rewards, route-role evidence and surplus. It also checks the committed header/audit, original reserve gross/consumed/pending values, aggregate accounted amount against the referral share, and equality between total path-child amount and aggregate tree-reward amount. This is meaningful settlement evidence, but it is not a reversal protocol and does not authorize later mutation of any of those rows.

### Reversal contract that follows from this graph

A future Referral Tree compensation request must identify one exact aggregate reward and bind its complete immutable path-child set as ancestry evidence. It must not treat each path child as an independently payable or independently reversible reward. Any compensation must additionally resolve whether the reward has a TAHAWY aggregation claim, and if so reconcile the existing 0072 append-only claim and 0079 full-reversal transition guard without weakening either. It must account for the source allocation's referral-reserve reclassification and its exact destination rows so an already-consumed reserve or held reward is not compensated twice. The generic partial-reversal helper does not currently prove any of these joins.

### Authorization distinction

The current settlement writer authorizes the settlement request using merchant role and exact ownership of the fulfilled order. Its audit actor is therefore a settlement initiator, not evidence of permission to cancel/reverse a beneficiary's reward. Future reversal authorization must be evaluated against the exact reward beneficiary, source transaction association, owner/delegated approver decision, accounting executor and independent auditor, with identities/capabilities resolved server-side. Do not reuse the settlement actor check as a reversal permission.

**Evidence level:** static source and migration review only. The existing SQLite writer tests are present in the repository, but they were not executed in this pass. This review does not prove hosted D1 concurrency, reversal behavior, production currency-release provenance, or a permitted Referral Tree terminal transition. No code, migration, status, payout or financial state changed.


## Association paired-projection compensation boundary — 2026-11-09

Focused static review covered migrations 0005, 0152, 0157, 0158 and 0159; `commission-tahawy.ts`; the TAHAWY aggregation book/context integration tests; and the Association pool-guard tests.

### Two authoritative projections

Association entitlement is represented by two distinct financial rows for the same allocation/order/merchant/currency context:

- `association_pool_rewards`: integer minor-unit projection, tied to the allocation, order, merchant and matched product. Its financial facts are immutable and deletion is prohibited; it has a status field, but payout transitions remain blocked.
- `association_reward_tahawy`: exact decimal-string TAHAWY projection, tied to allocation/order/merchant/matched product/currency/rule and eligibility snapshot. Its amount and context are protected by immutable-fact guards; deletion is prohibited; the TAHAWY amount is not SQLite INTEGER/REAL money.

The source matching in the aggregation claim path joins the TAHAWY row to its minor-unit pool row by order, allocation, merchant and currency, then checks beneficiary, source minor amount and currency. This is useful pairing evidence, but it does not create a paired compensation writer.

### What the current migrations enforce

- Migration 0157 blocks every new first transition of an Association TAHAWY row to `reversed`. It deliberately preserves historical terminal rows, including historical divergence where a TAHAWY row is terminal but its minor-unit partner remains held. This is a fail-closed gate, not a paired reversal implementation.
- Migration 0158 restores context validation for both ledgers: fulfilled source order, matching allocation/order/currency (and TAHAWY rule version), active Association membership, merchant-owned active matched product, and verified canonical identity. Separate three-sale eligibility guards remain applicable.
- Migration 0159 caps the aggregate of TAHAWY Association beneficiary rewards plus Association TAHAWY surplus against the immutable allocation pool using decimal-string arithmetic. It avoids SQLite numeric overflow/rounding; it does not define how compensation decrements or offsets that pool.
- Existing tests explicitly prove that unclaimed Association reversal is blocked, claimed reversal remains blocked after exact claim-ledger compensation, both projections stay held after transaction rollback, and historical divergent terminal rows are not silently rewritten.

### Required paired compensation protocol — still missing

A valid future Association reversal cannot update only `association_reward_tahawy`, only `association_pool_rewards`, or only the TAHAWY aggregation claim. It needs a single source-scoped protocol that:

1. Resolves the exact paired source rows and verifies their shared allocation/order/merchant/product/currency lineage, including the exact minor-unit and TAHAWY source amounts and immutable source-time currency precision/release provenance.
2. Resolves any existing TAHAWY claim and its exact full/partial compensation state. A claim reversal by itself is not authorization to reverse the underlying Association entitlement.
3. Persists append-only compensating facts for both projections, including exact decimal-string TAHAWY arithmetic and minor-unit conservation, with explicit allocation-pool and surplus treatment. The protocol must define how prior rewards and surplus are netted so the original pool cap remains true after compensation and no amount is compensated twice.
4. Applies both source status transitions only after both compensation legs and their readbacks are complete, atomically with immutable authorization/audit evidence and exact idempotent replay.
5. Fails closed for historical rows whose paired projection is already divergent unless a separately approved reconciliation procedure establishes the authoritative correction; never auto-backfill or silently synchronize the old partner row.

No current source file or migration implements this protocol. Migration 0157 must remain intact until the paired writer, DB-enforced authorization, source precision provenance, rollback/replay behavior and exact post-commit readback have been designed and verified together. The current partial-reversal helper is not suitable for Association.

**Evidence level:** static source/migration/test review only. No Bun suite was executed in this pass; the cited tests are inspected, not run. No code/schema/migration, status, pool, claim, payout or financial balance changed.


## Transaction Referral aggregate and multi-row route-role compensation boundary — 2026-11-09

Static review covered migration 0150 (including the full route-role table and settlement commit guard), migration 0155, the current settlement writer/readback and its SQLite test harness.

### Persisted financial and evidence shape

- One monetary `transaction_referral_rewards` aggregate exists per (allocation, beneficiary merchant); its amount, beneficiary, scalar first-outgoing-hop target, currency and eligibility snapshot are immutable. The terminal receiver/executing merchant is excluded from the horizontal beneficiary cohort by 0155; terminal receiver-only participants have a NULL scalar target.
- `transaction_referral_reward_route_participants` is append-only explanatory evidence, not a set of additional monetary rewards. It records source and receiver roles per exact hop, with order snapshot, chain, fulfillment evidence, hop, sequence, beneficiary, source/receiving merchant, rule version and evidence snapshot. Unique path identity/idempotency and row constraints bind each role to one reward/hop/beneficiary.
- Insert guards join the role row to the held aggregate reward, preparing settlement, exact reserve reclassification, fulfilled order, immutable order snapshot and hop evidence. The settlement commit guard requires the complete exact role set for every aggregate reward, rejects extra roles and verifies the scalar target projection.
- The settlement writer's batch and exact readback include both aggregate transaction rewards and the complete route-role evidence set, plus reserve reclassification, settlement header, surplus and audit. This is settlement commit evidence, not reversal permission.

### Consequence for reversal design

The financial unit to compensate is the aggregate reward, never each source/receiver role row. A future reversal must bind the aggregate reward to its exact settlement/allocation/order, all immutable route-role rows, the complete route snapshot and the exact reserve reclassification destination. It must compute net consumed/pending amounts without double counting pending reclassifications, reconcile any relevant source/beneficiary/route eligibility and preserve the horizontal beneficiary exclusion. Role rows are immutable evidence and must not be deleted, rewritten or treated as separately refundable amounts.

Unlike Association's two money projections, the route-role rows do not represent a second monetary ledger. However, Transaction Referral still cannot use the generic single-row partial-reversal helper: the reserve reclassification and aggregate reward are separate persisted facts, and a compensation protocol must append a compensating fact with atomic authorization, replay and readback. Current migration 0150 keeps reward financial facts immutable and terminal states immutable; payout remains blocked. No source-specific authorization/compensation lifecycle currently authorizes a first `cancelled` or `reversed` transition for this family.

**Disposition:** Transaction Referral remains excluded from the generic partial-reversal writer. Require a dedicated aggregate-reward compensation design, immutable route-evidence linkage, reserve reclassification netting, source-specific actor/beneficiary policy, server-derived capabilities, append-only audit, exact idempotent replay and atomic post-commit readback before implementation. Do not mutate role evidence or add a broad terminal-state trigger as a substitute for that contract.

**Evidence level:** static migration/source/test review only; the SQLite settlement tests were inspected but not executed. No code, schema, migration, status, reserve, payout or financial state changed.


## Commission component accruals — dependent TAHAWY projection, not a reversal source — 2026-11-09

Static review covered migrations 0064, 0068, 0091, 0156 and 0079/0080; the fulfillment writer in `src/lib/api/commerce.functions.ts`; the exact TAHAWY arithmetic helper; and the current migration/aggregation tests.

### Persistence and creation contract

- Migration 0068 creates exactly one `commission_component_accruals` row per (allocation, component_key) for the four fixed components: project, referral_tree, transaction_referral and association. It stores allocation/order, component, exact non-negative TAHAWY decimal text, currency, split rule, lifecycle status (held/eligible/payable/paid/reversed) and unique idempotency key.
- The insert guard requires the row's amount, currency, order and rule to equal the corresponding immutable `commission_allocations` snapshot component. Financial facts cannot be updated; rows cannot be deleted.
- The fulfillment writer creates all four rows with status `held` in the same batch as the allocation/order transition, using exact BigInt-derived TAHAWY amounts. Its fulfillment and retry readback checks count=4 and matches each component amount to the allocation snapshot.
- These component rows do not independently encode the ultimate beneficiary, referral path, Association merchant, route participants, reserve reclassification destination or claim lineage. They are a parent allocation projection, not four independent beneficiary liabilities.

### Lifecycle guards and downstream relationship

- Migration 0091 blocks any component accrual insert/update to `eligible`, `payable` or `paid`; migration 0156 additionally blocks direct `reversed` inserts and first transitions to `reversed`. There is no source-specific component-accrual reversal workflow.
- The 50/20/20/10 referral subcomponents are later materialized into their distinct reward/settlement families. Referral Tree and Transaction Referral reward rows, route children, reserve reclassifications and Association's paired minor/TAHAWY projections carry the downstream source-specific evidence. The component accrual is not a substitute for any of those rows.
- The exact TAHAWY aggregation claim path is source-family-specific for Referral Tree and Association entitlements. A component accrual is not an allowed independent beneficiary claim source under the reviewed source guards.
- Existing payout/terminal gates intentionally preserve the component accrual in `held`. Reversing it independently could contradict already-materialized downstream rewards, claims, reserve/surplus accounting or other components of the same allocation.

### Required treatment

Do not build a generic component-accrual reversal writer. Any future correction must be initiated against the authoritative underlying source family and reconcile all affected component projections as dependent evidence within that source-specific atomic protocol. If an entire allocation-level correction is ever needed, it requires a separately approved allocation-wide protocol that identifies all four components and every downstream descendant, reserve, surplus, claim and audit fact; it must not be inferred from a single component row. Preserve 0068 immutability, 0091 payout blocks and 0156 reversal blocks.

**Evidence level:** static migration/source/test inspection only. The Bun migration/aggregation suites were inspected but not executed. No source rows, statuses, balances, code or schema were changed.


## Referral reserve — unified consumption and destination decision gate — 2026-11-09

The follow-up reserve review now distinguishes a valid arithmetic model from an approved financial outcome.

### Unified conservation model

For one immutable referral reserve, define `G` as gross source minor units, `R_c` as committed reclassification with exact destination rows, `R_p` as predeclared/pending reclassification, `V_c` as committed reserve compensation, `V_p` as pending compensation, and `U` as remaining uncommitted capacity:

`G = R_c + R_p + V_c + V_p + U`

All terms must share the exact reserve/allocation identity and verified denomination tuple. Pending is reserved capacity and must be counted once. Existing 0123 semantics are reclassification-only: `consumed_minor` includes pending rows, while `pending_minor` is a subset; `gross - consumed + pending` therefore excludes committed destination amounts but does not reserve pending rows against unrelated actions by itself. The 0122 reclassification cap currently reserves all predeclared rows by bounding their sum at gross. A second compensation family must be integrated into the same database-enforced cap and not merely into a separate helper/view.

### Settlement lifecycle boundary

- Before settlement starts, reserve-side compensation is only a possible design candidate; it is not yet approved.
- Once a 0122 settlement is preparing, it has predeclared destination rows and must be serialized against any compensation operation.
- Once settlement is committed, the reserve is fully reclassified. A later correction must target the authoritative reward/surplus destination family and reconcile its exact reserve reclassification and dependent evidence; it is not a reserve reversal.
- The current commit contract requires full gross reserve reclassification and exact component shares. Do not relax this requirement until the reduced-settlement business model and exact component/surplus recomputation are approved and tested.

### Financial decision still missing

The generic owner-approved authorization policy establishes who requests, approves, executes and audits; it does not define where an approved reduction of a held reserve goes. The owner must decide whether the removed amount is a buyer commission refund, a separately tracked owner-controlled liability/exception, or another explicitly approved destination. The decision must also explain how the immutable allocation's original referral-tree and transaction-referral component shares reconcile without rewriting the allocation or inventing reward/surplus amounts.

The source-specific requester eligibility, reason/evidence predicates, and distinct meanings of `cancelled` versus `reversed` also remain unresolved. No destination or terminal transition is inferred here.

**Disposition:** referral reserve remains design-only and production-blocked. Do not add a reserve compensation table/writer, relax 0029/0122/0123, alter the 0122 full-commit rule, or reuse the standalone prototype as proof of cross-ledger safety. Detailed contract is in `docs/COMMISSION-RESERVE-PARTIAL-REVERSAL-BOUNDARY-AUDIT.md`.


## Referral Tree — TAHAWY claim bridge and partial-source boundary — 2026-11-09

A focused follow-up compared migrations 0072, 0079, 0080 and 0156 with the current `recordMyTahawyAggregationChoice` server function and the migration-backed aggregation-book tests.

### Existing claim contract

- Migration 0072 stores an append-only claim/reversal pair. A claim is unique per exact source entitlement; at most one reversal can compensate a claim.
- A reversal row must exactly match the original claim's account, route choice, source family/ID, full TAHAWY amount, source minor amount, currency, minor digits, FX evidence and policy version. It is not a partial-compensation record.
- Migration 0079 requires the exact compensating reversal before a claimed Referral Tree source may transition to `cancelled` or `reversed`. This is a claim-specific prerequisite, not a general reversal authorization.
- Migration 0080 prevents reopening a terminal Referral Tree source.
- Migration 0156 blocks direct insertion of new terminal Referral Tree rewards. It does not add a first-terminal UPDATE guard for an existing unclaimed held reward. Thus the previously observed unclaimed held → terminal gap remains; do not treat it as authorized or close it with a blanket trigger before the source policy is defined.

### Current claim writer/readback gaps

Static inspection of `recordMyTahawyAggregationChoice` confirms:
- Source lookup reads the reward and fulfilled order, but does not join the exact immutable `commission_allocations` row for its source precision/release context.
- Source minor digits are inferred from the current runtime currency helper, not from source-time `currency_minor_digits` plus `currency_definition_release_id`.
- Existing-key replay compares actor, route choice, source type and source ID, but does not compare the complete canonical amount/denomination/precision-release payload.
- The function uses `requireDb()` without an explicit `withSession("first-primary")` spanning source resolution, claim insertion and ambiguous-outcome readback.
- The claim table currently has no `source_currency_definition_release_id`; the future P0-A design already identifies this missing historical provenance.

These are independent P0-A/claim-writer gaps. A reversal workflow must not build on a claim record whose source tuple and replay identity are incomplete.

### Partial reward versus exact full-claim compensation

The existing claim reversal is exact-full only. It cannot safely represent a partial TAHAWY claim compensation. Therefore:
- If a Referral Tree reward has an existing full claim, a partial reduction of the reward cannot simply insert the existing full claim reversal; that would compensate the entire claim while leaving part of the source reward intact.
- Until a separate proportional/partial claim-compensation design exists, any claimed reward correction must either be rejected as unsupported or be a fully specified full-source correction whose exact claim and every dependent projection are fully reconciled.
- An unclaimed reward avoids the TAHAWY claim bridge, but that fact alone does not establish who may request it, acceptable reason/evidence, whether `cancelled` or `reversed` applies, or where reserve/reward amounts are reclassified.
- Do not add a partial claim reversal by weakening 0072's exact-match trigger or single-reversal uniqueness.

### Required source-specific decisions and technical gates

1. Define requester eligibility for one exact aggregate reward and whether the beneficiary, transaction participant or only an owner-authorized actor may initiate a request.
2. Define reason/evidence and lifecycle predicates separately for `cancelled` and `reversed`, including whether unclaimed held rewards may enter either terminal state.
3. Decide whether claimed rewards are full-correction-only until a separately versioned partial TAHAWY claim compensation protocol exists.
4. Bind the aggregate reward to its complete immutable `referral_tree_reward_path_contributions` set, settlement/allocation/order ancestry, exact reserve reclassification and source-time currency release.
5. Preserve 0072/0079/0080; enumerate all effective triggers after the complete migration chain before adding a narrow first-terminal guard.
6. Add full-payload replay, first-primary session, rollback/readback, legacy-claim, partial-vs-full claim, terminal immutability and direct-SQL tests.

**Disposition:** Referral Tree remains design-only. Its claim bridge is exact-full, not partial; the unclaimed terminal update gap is known but must be addressed only after source-specific request/decision semantics and downstream accounting are settled. No code, migration or financial state changed; Bun tests were not executed.


## Association — paired projection conservation refinement — 2026-11-09

A further exact-migration pass covered 0032, 0038, 0057, 0076, 0078, 0157, 0158 and 0159, plus `tests/association-tahawy-pool-guard.test.ts`.

### Two separate conserved pools

Association is not one amount duplicated across two tables; it has two denomination domains anchored to the same immutable allocation:

- Minor-unit projection: `association_pool_rewards` plus `commission_reserves.bucket_key='association'` are capped against `commission_allocations.association_pool_minor` by 0032. Migration 0057 also constrains reserve amount updates against existing rewards and other reserves.
- TAHAWY projection: `association_reward_tahawy` plus Association `budget_surplus_tahawy_entries` are capped against `commission_allocations.association_share_tahawy` using exact decimal-string arithmetic in 0159. The 0078 aggregate reward cap predates surplus integration; 0159 replaces it with the combined reward-plus-surplus calculation.

The two pools must be reconciled as a pair by exact allocation/order/merchant/currency/source identity and the approved TAHAWY conversion/allocation rule. Do not sum TAHAWY decimal text through SQLite INTEGER/REAL or JavaScript Number. A future compensation must identify the exact paired rows and amounts in both domains; reducing one projection alone creates a divergent financial state.

### Lifecycle and claim constraints

- Migration 0038 makes terminal `association_pool_rewards` states immutable after they are reached.
- Migration 0079 requires an exact claim reversal before a claimed `association_reward_tahawy` may first transition to `reversed`; its Association branch does not cover `cancelled`.
- Migration 0157 blocks every new first transition of an Association TAHAWY row to `reversed`, even if a claim compensation row exists, because the minor-unit companion has no paired compensation protocol. It preserves historical terminal rows.
- Migration 0158 independently restores fulfilled-order, exact allocation/currency/rule, active-membership, merchant-owned active product, seller exclusion and verified canonical identity guards for both projections.
- Migration 0159 protects the exact TAHAWY reward-plus-surplus pool; it is a cap, not a compensation or netting protocol.

### Required paired protocol

A future Association correction must atomically link: source allocation/order, exact Association minor-unit reward, exact TAHAWY reward, any TAHAWY claim and exact full-claim compensation if applicable, relevant Association reserve and minor-unit surplus, TAHAWY surplus, canonical-product/membership eligibility evidence, source-time currency release, authorization decision, append-only compensation facts and exact readback.

The design must specify whether a partial correction is possible in each projection and how the paired amount is derived without mutable runtime currency metadata. If the TAHAWY claim is already recorded, the current 0072 book only permits exact-full claim compensation; partial claim correction remains unsupported until a separately versioned proportional protocol exists. A paired Association writer must not bypass 0157 by updating only the minor-unit row or by writing the TAHAWY claim reversal first.

**Disposition:** Association remains excluded from generic partial reversal. Preserve 0032/0038/0057/0079/0157/0158/0159. No paired writer or schema is approved; static review only, tests not executed.


## Transaction Referral — aggregate/route-role compensation contract refinement — 2026-11-09

A follow-up inspection of migrations 0150/0155 and the route-role and settlement-writer SQLite test sources confirms the following source boundary.

### Authoritative monetary unit and non-monetary route evidence

- There is one monetary `transaction_referral_rewards` aggregate per (allocation, beneficiary merchant), with immutable amount, beneficiary, optional first direct receiver, currency, rule and eligibility snapshot.
- `transaction_referral_reward_route_participants` is an append-only evidence set, not a set of independently payable or refundable rows. It records each exact source/receiver hop and binds it to the aggregate reward, settlement, allocation/order, order snapshot, chain, fulfillment evidence, hop, sequence, role, rule, evidence snapshot and deterministic path identity.
- The horizontal beneficiary set contains only merchants that referred onward. The terminal executing/receiving merchant remains in route evidence and is excluded from the beneficiary cohort. Migration 0155 validates the snapshot beneficiary set against source merchants and prevents adding the terminal executor as a beneficiary.
- Migration 0150 rebuilds the aggregate reward table with nullable receiver target, restores immutable facts, no-delete, exact allocation/currency, positive safe-integer amount, fixed component cap, settlement reclassification and complete route-role evidence guards. Terminal statuses remain immutable; migration 0156 blocks first terminal inserts/updates pending reviewed compensation controls.

### Compensation must target the aggregate and its full evidence closure

A correction must name one exact aggregate reward and bind the complete route-role set, not reverse one hop or one role row. Required source closure includes:
1. exact reward ID, allocation, order, beneficiary and amount/currency/rule;
2. exact committed referral settlement and reserve reclassification row/destination;
3. complete immutable route-role row set and the source attribution snapshot;
4. all route hops, order snapshot and fulfillment evidence used to derive the horizontal beneficiary cohort;
5. source-time currency minor digits and immutable currency-definition release identity inherited through the allocation;
6. any relevant dependent component-accrual projection and audit/authorization evidence.

The amount cannot be recalculated from current route data or current merchant relationships. Route-role evidence remains immutable even if a compensation is approved. A destination correction must reconcile the exact reward and the already committed reserve reclassification, without treating role rows as separate money or releasing the same reserve amount twice.

### Multi-row atomic protocol and lifecycle

A future writer needs one first-primary session and one atomic operation for request/decision/execution evidence, aggregate compensation, any destination-side offset, linked reclassification accounting and audit. It must prove exact full-payload replay, changed-actor/payload conflict, lost acknowledgement recovery, rollback, concurrent duplicate exclusion, and exact readback of the entire aggregate-plus-role closure.

The current settlement writer's SQLite tests cover successful full settlement, same-key retry, same-allocation concurrency, injected rollback, post-commit lost acknowledgement recovery, actor/ownership rejection and complete route-role evidence. They do not establish any reversal protocol, reversal authorization, compensation destination, partial netting, hosted D1 concurrency or post-commit reversal replay.

**Disposition:** Transaction Referral remains excluded from generic partial reversal. No role-row status mutation, route-role deletion, aggregate terminal transition, reserve reuse or standalone writer is authorized. Source-specific requester/evidence and financial destination semantics must be approved before implementation. Static review only; no Bun tests executed.


## Referral reserve — owner-approved exception-liability destination — 2026-11-09

**Owner decision (2026-11-09):** a valid reduction of a held referral reserve is assigned to a separate owner-controlled referral settlement/exception liability ledger. It is segregated and unavailable for payout, reallocation, netting, or use until a separately authorized and audited disposition exists. It is not project revenue/profit, Budget Surplus, a referral reward, or a spendable balance.

A buyer refund is a separate path only when evidence and the applicable transaction/commission policy establish that the buyer is owed that refund; it is not the default destination of a reduced referral entitlement. No amount may be silently moved to project share, Budget Surplus or another beneficiary.

The record must bind exact reserve/allocation/order, amount and denomination, source-time currency precision/release provenance, reason/evidence, requester, owner/delegated approver, accounting executor, independent auditor, policy version, timestamps and immutable later-disposition linkage.

This closes the destination-choice decision only. It does not authorize schema/writer, reserve status change, payout, refund execution, money movement, or weakening 0029/0122/0123. Preparing settlement must serialize against compensation; after commit, correct the exact reward/surplus destination rather than reopening the reserve. Source-specific requester eligibility, reason/evidence predicates, and cancelled-vs-reversed semantics remain unresolved. Implementation remains blocked by the unified conservation and technical gates in the boundary audit.


## Referral reserve — exception-liability component conservation — 2026-11-09

The owner-approved exception-liability destination must consume a specifically identified portion of one immutable referral component; it cannot sit outside the reserve/allocation conservation proof.

The allocation's immutable referral share is split into referral_tree_share_minor and transaction_referral_share_minor. Any reserve reduction must name one exact component. For each component, the full immutable share must reconcile exactly across reward/surplus reclassification, committed or pending exception-liability compensation, and remaining uncommitted capacity. The two components together must continue to conserve the immutable gross referral reserve. If the affected component cannot be proven, fail closed; do not rewrite the allocation or invent a proportional split.

Migration 0122 currently allows only reward and Budget Surplus destinations and requires full gross reserve plus exact component-share reclassification at settlement commit. Migration 0123's balance view counts only reclassification rows. The liability destination therefore requires a separately reviewed compatibility migration and revised readback that includes exact immutable liability destination rows in both component and aggregate conservation. Preserve the all-or-nothing accounting guarantee; do not relax the current commit guard before the replacement predicate proves every minor unit is accounted for exactly once. Keep committed and pending reclassification and compensation terms distinct; pending is not subtracted twice.

Before settlement preparation, a fully approved and evidenced compensation may reserve component capacity. During preparing, compensation and settlement must serialize on the same first-primary database transaction/session. After committed, correction belongs to the exact reward/surplus source family, not the reserve. The liability row itself does not authorize a reserve status transition or money movement.

No schema/writer/migration is approved. Requester eligibility, reason/evidence taxonomy, and the distinct cancelled/reversed source outcomes remain unresolved. Preserve 0029/0122/0123 and existing terminal guards.


## Referral reserve — lifecycle vocabulary and requester boundary — 2026-11-09

Migration 0005 constrains commission_reserves.status to reserved, released, or reversed; there is no cancelled reserve status. Treat cancellation of an unexecuted request as a request/decision outcome, not as a new reserve status. A reserve reversed transition remains blocked by 0029 and cannot be inferred from approval of a liability destination.

The current settlement writer's merchant actor check requires the actor to own the fulfilled source order. This is settlement-specific authorization, not a reversal requester policy. Do not reuse it as proof that the order merchant alone, a referral beneficiary, or any other participant may request compensation. The source-specific mapping must identify the eligible requester for the exact referral component and preserve the owner-approved approver, accounting executor, and independent auditor separation.

No source-specific requester eligibility or evidence taxonomy is approved by this static finding. Preserve 0005/0029 and do not add a cancelled reserve state or reversal writer.


## Referral reserve — proposed reason/evidence dimensions — 2026-11-09

A reduction request must not use cancelled/reversed as a substitute for its reason. Candidate reason codes for review are duplicate entitlement, incorrect referral attribution, eligibility failure discovered after hold, source transaction correction/cancellation, and administrative/data-integrity correction. Each needs source-specific evidence (immutable allocation/order/source IDs, attribution or eligibility snapshot, authoritative lifecycle evidence where relevant, affected component/beneficiary lineage, exact amount, case reference where applicable). This is a proposal only, not owner-approved reason policy.

Keep three separate dimensions: (1) request lifecycle (including withdrawal before approval), (2) approval decision, and (3) source/compensation lifecycle. Cancelling an unapproved request must append a request event only and cannot change commission_reserves.status. Migration 0005 allows reserved/released/reversed; 0029 blocks a reversed reserve transition. Do not add cancelled to the reserve status enum.

The request must bind to one exact reserve/allocation/order and one exact immutable component, with positive minor-unit amount, currency/source-time release provenance, authenticated requester, evidence references, and durable idempotency. Server resolves financial facts and authority; caller-supplied amount/beneficiary/role/source ownership/capability is not trusted. Exact requester eligibility remains unresolved and must not be inferred from the existing settlement merchant actor check.

## Association — paired-projection completeness gap — 2026-11-09

A targeted read of the fulfillment writer, allocation helper, and final readback found a second Association gate beyond the existing paired-reversal trigger:

- `distributeAssociationPool` assigns each eligible merchant `floor(associationPoolMinor / eligibleCount)`. The fulfillment writer skips the minor-unit `association_pool_rewards` insert whenever that per-merchant amount is zero.
- The TAHAWY path independently assigns `floor(associationTahawy / eligibleCount)` and inserts `association_reward_tahawy` rows whenever that TAHAWY amount is positive. It does not require the corresponding minor-unit reward insert to have succeeded.
- Therefore, for a non-empty eligible set, the code path can produce TAHAWY beneficiary rows while the minor-unit per-merchant amount is zero and the entire minor-unit Association pool is routed to Budget Surplus. A related race exists because conditional inserts can affect zero rows without throwing; the current final fulfillment readback proves minor-unit pool conservation and the component-accrual snapshot, but does not prove exact Association beneficiary-row count or paired row identity/conservation across both projections.
- `recordMyTahawyAggregationChoice` reads an Association TAHAWY source by an inner join to its paired `association_pool_rewards` row. A TAHAWY row without that minor-unit partner is consequently not claimable through this handler.

This is a statically identified persistence/readback gap, not evidence that a live production row is currently orphaned. Do not repair it by silently dropping TAHAWY entitlements, fabricating a minor-unit amount, or moving either side. Before any Association compensation or reversal writer, define the owner-approved zero-minor/positive-TAHAWY outcome and add tests for: (1) a pool smaller than the eligible merchant count with a positive TAHAWY per-merchant share; (2) eligibility changing between candidate discovery and each conditional insert; (3) exact per-merchant pairing by allocation/order/merchant/product/currency; (4) exact aggregate minor-unit conservation across rewards, reserve and surplus; (5) exact arbitrary-precision TAHAWY conservation across beneficiary rewards and Association TAHAWY surplus; and (6) final readback rejection when either projection is incomplete.

The existing 0157 guard remains necessary but is not sufficient: it blocks a first TAHAWY reversal without paired controls; it does not establish that the original two projections were completely paired. No source, schema, migration, test, payout, reserve release, refund, or money-movement behavior was changed by this finding. Static review only; no Bun execution or hosted D1 evidence.

### Deterministic small-pool example and claim consequence

For a single fulfilled allocation with three eligible Association merchants, consider an Association minor-unit pool of **1** and an Association TAHAWY pool of **1,000**:

- The minor-unit helper calculates `floor(1 / 3) = 0` for every merchant, so the fulfillment loop inserts no `association_pool_rewards` rows.
- `expectedRewardCount` is zero. With all three merchants still eligible, the Budget Surplus insert's count predicate `COUNT(rewards) >= expectedRewardCount` is `0 >= 0`; the full one-minor-unit pool can therefore be committed to `budget_surplus_entries`.
- The independent TAHAWY calculation is `floor(1000 / 3) = 333` per merchant, with a TAHAWY remainder of 1. It can insert three `association_reward_tahawy` rows and the one-unit TAHAWY remainder.
- The final fulfillment guard checks the minor-unit equation, but no equivalent exact TAHAWY reward-plus-surplus equality or per-merchant paired-row count is included there.
- The Association branch of `recordMyTahawyAggregationChoice` uses an inner join from `association_reward_tahawy` to `association_pool_rewards` on order, allocation, merchant and currency. Since no minor-unit reward rows exist in this example, none of the three TAHAWY entitlements can be resolved by that claim query.

This example demonstrates a deterministic code-path incompatibility, not an observed production record. The owner must decide whether a positive TAHAWY Association share may exist when the corresponding per-merchant minor-unit share rounds to zero. If yes, the data model and claim path need an explicit, auditable pairing model that does not invent a zero-valued minor reward; if no, the TAHAWY distribution must be held/reconciled under a separately approved rule. Neither choice is implied by the current code or reversal policy. This is a required business/accounting decision before implementation.


## Association — owner-approved zero-minor / positive-TAHAWY entitlement policy — 2026-11-09

**Owner decision (2026-11-09):** a merchant may retain a positive Association TAHAWY entitlement even when that merchant's corresponding Association share in the live currency rounds to zero minor units. The TAHAWY entitlement is a distinct denomination-domain entitlement; a zero live-currency share does not, by itself, extinguish it.

This permission is conditional on a separately explicit, auditable pairing/claim model. Do not fabricate a zero-valued `association_pool_rewards` row to satisfy the current inner join, and do not silently drop, redirect, or reallocate the positive TAHAWY entitlement. The model must bind each TAHAWY beneficiary entitlement to the exact immutable allocation/order, canonical product and eligibility evidence, beneficiary, TAHAWY pool/rule, source-time denomination provenance, and a durable pairing identity that can be resolved without requiring a positive minor-unit reward row.

Required conservation and commit invariants:
1. The live-currency Association pool must reconcile exactly across positive beneficiary rewards, reserve/reclassification destinations, and its permitted surplus destination; zero per-merchant shares are not monetary rows.
2. The TAHAWY Association pool must reconcile exactly using arbitrary-precision integer arithmetic across beneficiary entitlements and the separately governed TAHAWY remainder/surplus destination. No unit may be lost, duplicated, or cross-netted against the live-currency pool.
3. Each positive TAHAWY entitlement must have one exact auditable source/pairing record even if its live-currency counterpart is zero. Beneficiary identity, allocation/order, product identity, eligibility snapshot, policy version and denomination provenance must be immutable and replay-comparable.
4. Claim eligibility must resolve from that explicit pairing identity and the exact held TAHAWY entitlement, not from an inner join that assumes a positive minor-unit reward exists. Existing claim immutability, beneficiary checks, exact replay and compensation controls remain mandatory.
5. Fulfillment must fail closed if either denomination's aggregate conservation, beneficiary set, pairing evidence, or final readback is incomplete. Conditional inserts affecting zero rows must be detected, not treated as successful merely because no SQL error was thrown.
6. The indivisible live-currency remainder and TAHAWY remainder remain in their own denomination-specific accounting paths. Neither may be moved to Budget Surplus or another beneficiary by inference from the other denomination.

**Implementation boundary:** this decision resolves the business/accounting outcome only. It does not approve a schema, migration, writer, claim-path change, payout, conversion, reserve release, refund, or money movement. The next work is a forward-only design for the pairing identity and atomic fulfillment/claim readback, followed by migration-tail and failure-injection tests. Preserve 0032/0057/0069/0076/0078/0152/0157/0159 and do not weaken existing guards. Association remains excluded from generic partial reversal until paired compensation across both denomination projections and any TAHAWY claim is separately designed and authorized.


### Association pairing-model design candidate — non-monetary bridge, not a zero reward — 2026-11-09

The smallest candidate that satisfies the approved policy is a dedicated immutable Association beneficiary-pairing record, separate from both monetary ledgers. It is a relationship/evidence row, not a third money pool and not a zero-valued minor reward.

Candidate shape (names illustrative; no schema is approved):
- Stable pairing ID, unique per allocation + beneficiary merchant + exact matched product identity/rule context.
- Exact allocation/order, beneficiary merchant, matched product and canonical product identity, policy/rule version, immutable eligibility snapshot or its content hash, and creation evidence.
- Nullable FK to the positive `association_pool_rewards` row. It is NULL only when the merchant's calculated minor-unit share is exactly zero; a positive minor share requires exactly one matching minor reward FK.
- Required FK to exactly one positive `association_reward_tahawy` row when the TAHAWY share is positive. A zero TAHAWY share creates no reward row and must not be represented as a zero entitlement.
- Explicit pairing state such as `positive_minor_reward` or `minor_share_rounded_to_zero`; the latter is non-monetary evidence of the deterministic allocation result, not a booked amount or compensation destination.
- Unique constraints prevent one reward from pairing to multiple beneficiaries/allocations; trigger checks enforce that both referenced rows agree on allocation, order, beneficiary, matched product, currency/rule and immutable eligibility identity. Pair rows are append-only and cannot be deleted.

The existing claim API can then resolve an Association claim by exact `association_reward_tahawy.id` plus its one pairing row, rather than inner-joining to a required positive minor reward. For the zero-minor case, the pairing row is sufficient evidence that the absent minor reward is expected by the approved rule; it does not create a fictitious live-currency ledger entry. Claim remains blocked until source-time currency-definition provenance and full-payload idempotent replay are resolved under P0-A.

Atomic fulfillment contract candidate:
1. Derive one frozen distinct eligible-beneficiary set from the verified canonical product and policy snapshot; do not recompute a different cohort independently for the two denominations.
2. Calculate minor-unit floor shares and TAHAWY floor shares independently with their own exact arithmetic; preserve each denomination's remainder separately.
3. For every eligible beneficiary, conditionally insert the positive minor reward only when its share is >0; conditionally insert the positive TAHAWY reward only when its share is >0; then insert exactly one pairing evidence row for each positive TAHAWY entitlement, recording whether the minor reward exists or rounded to zero.
4. Check actual affected-row counts or exact final row identities, not merely SQL success. A conditional insert that writes zero rows due to eligibility race must prevent a complete pairing record and fail the whole fulfillment batch/readback.
5. Reconcile the minor pool independently across positive minor rewards + held minor reserve + approved minor surplus. Reconcile the TAHAWY pool independently across positive TAHAWY rewards + TAHAWY reserve/held remainder + TAHAWY surplus using arbitrary-precision decimal-string arithmetic. Both totals must equal their immutable component shares exactly.
6. Verify exact expected beneficiary set, one pairing per positive TAHAWY reward, no orphan TAHAWY rows, no dangling minor references, no duplicate pairing, and exact component-accrual snapshot before fulfillment is accepted.
7. Replay must return the original complete pairing/reward set only for an exact actor/order/allocation/denomination/payload match; altered cohort, product, amounts, or policy version is a conflict. Rollback must leave neither pool nor pairing partially committed.

Open design checks before any migration proposal: confirm actual unique keys and deletion/update guards on both reward tables; determine whether a pairing table can reference existing reward rows without circular insert ordering (likely insert rewards then pairing inside one atomic batch); define eligibility-race behavior for a candidate that loses eligibility between the two reward inserts; define how a positive minor reward with zero TAHAWY share is represented (minor ledger remains valid but no positive TAHAWY pairing is required); and carry verified source-time currency release IDs through the P0-A lineage. Do not add an independent payable amount to the pairing row.

This is a static design candidate only. No source, schema, migration, tests, claim behavior, payout, conversion, refund, reserve release or money movement is approved or changed by this note.


### Association pairing schema/claim constraints — second-pass static review — 2026-11-09

Review of migrations 0069, 0072, 0152, 0157 and 0158 plus the current fulfillment and claim handlers narrows the candidate design and exposes additional acceptance gaps:

**Current source facts:** `association_reward_tahawy` has a positive digit-string amount, immutable facts, no-delete protection, unique (allocation_id, merchant_id), and payout disabled. Its claim book permits `source_amount_minor='0'`, but the current Association claim SELECT uses an INNER JOIN to `association_pool_rewards` on order/allocation/merchant/currency and therefore cannot resolve a positive TAHAWY reward whose local-currency share is zero. Migration 0152 separately verifies exact held TAHAWY source and beneficiary; it does not require a minor reward. Migration 0157 blocks first TAHAWY reversal until paired controls exist. Migration 0158 rechecks fulfilled order, exact allocation/currency, active membership, product owner/canonical identity/verified status and seller exclusion on each ledger insert.

**Refined candidate constraints (still no schema authorization):**
- Pair row primary key is a stable pairing ID; `association_reward_tahawy_id` is NOT NULL, FK-backed and UNIQUE, enforcing at most one pair per positive TAHAWY source. A partial/nullable `association_pool_reward_id` FK is UNIQUE when non-NULL, so one positive minor reward cannot be paired twice. Pair row also stores allocation/order/beneficiary/matched product/canonical product identity, rule/policy version, immutable eligibility snapshot/hash, explicit minor-share outcome, source-time denomination evidence, and created-at provenance.
- Add UNIQUE(allocation_id, beneficiary_merchant_id) on the pair table. Enforce via insert trigger that the TAHAWY row matches every repeated identity field exactly; if minor FK is non-NULL, the minor row must match the same allocation/order/beneficiary/product/currency and have amount_minor > 0. If minor FK is NULL, explicit outcome must be `minor_share_rounded_to_zero` and the independently recomputed deterministic share must be exactly zero. The two states must be mutually exclusive and exhaustive for a positive TAHAWY entitlement.
- Pair rows are append-only/no-delete. Reward source facts remain immutable. Do not put a currency amount, payout status, balance, or transfer destination in the pair row; it is evidence/relationship only.
- Insert order within the existing atomic fulfillment batch: positive minor reward row(s), positive TAHAWY reward row(s), then pair row(s), then denomination-specific remainder/reserve records, then final exact guard. All pair inserts must use conditional SELECTs against the exact just-created reward IDs and immutable eligibility snapshot. Since conditional SQL may affect zero rows without throwing, the final guard must assert exact row counts and identities for every expected positive TAHAWY beneficiary.
- A candidate losing eligibility between discovery and the write boundary must not leave one denomination awarded without the matching pair. The batch must fail closed/rollback if the final positive TAHAWY beneficiary set differs from the frozen cohort or any pairing is absent. Do not silently shrink the cohort after one projection has been written.

**Claim path changes required by the design (not approved for implementation yet):** resolve the exact held TAHAWY reward by ID and beneficiary; resolve exactly one immutable pairing row; resolve the optional minor reward only when the FK exists; use `source_amount_minor='0'` when the pair explicitly proves rounded-to-zero, otherwise copy the exact positive minor amount. Preserve the TAHAWY source ID as the claim's source entitlement ID so migration 0152 continues to protect exact held beneficiary. Before enabling claim, source currency digits and currency-definition release ID must come from verified source-time allocation/order provenance, not runtime Intl. Claim replay must compare actor, route choice, source family/id, amount, source amount/currency/precision/release, FX snapshot tuple, policy version and idempotency key; a same-key request with any altered payload must conflict rather than return the old result as if identical.

**Final fulfillment guard must add:** exact count of positive TAHAWY rewards expected from the frozen eligible cohort; exact count of pair rows equal to that count; no positive TAHAWY row without exactly one pair; no pair with missing/mismatched source; exact optional minor pairing semantics; and exact arbitrary-precision equality between `association_share_tahawy` and positive TAHAWY rewards + TAHAWY remainder/surplus + any explicitly approved held destination. Existing 0159 cap is an upper-bound guard, not proof of equality. The live-currency equality remains independently enforced across positive minor rewards + Association reserve + minor Budget Surplus. The two totals must never be combined.

**Critical distinction:** current fulfillment's `expectedTahawyRewardCount` is based on discovered eligible merchants, but each reward INSERT is a conditional SELECT that may affect zero rows. The current final fulfillment guard checks minor-unit Association conservation and presence of the Association component accrual, but does not check exact TAHAWY reward count, pairing count, or TAHAWY pool equality. The 0159 migration caps TAHAWY rewards plus TAHAWY surplus at the allocation share but does not require the sum to equal it. These are concrete static gaps to close in a separately approved implementation phase, not evidence of a previously committed orphan or a production loss.

**Verification boundary:** source/schema/tests were not changed in this review. No migration execution, SQLite reproduction, Bun test, hosted D1 test, payout, conversion, refund, reserve release or money movement was performed.


### Association frozen-cohort evidence requirement — 2026-11-09

A pairing row alone cannot prove that every merchant in the denominator used for equal division was represented, because the positive TAHAWY reward rows omit merchants whose floor share is zero and the application-discovered cohort can race with eligibility changes. The design therefore needs an immutable per-allocation Association cohort snapshot, not just a count or an unverified hash.

Candidate structure (design only): one cohort header keyed uniquely by allocation, containing order, canonical product identity, Association rule/policy version, exact denominator, source-time denomination provenance, deterministic snapshot digest and creation evidence; plus append-only cohort-member rows keyed uniquely by (cohort_id, merchant_id), containing the exact matched product and eligibility evidence used for the frozen denominator. This table is evidence of who was counted, not a reward ledger. Each positive TAHAWY pairing references exactly one cohort member; each positive minor reward also resolves to a member. Members with a zero TAHAWY or minor floor share remain cohort evidence only and receive no fabricated zero-value reward. A positive TAHAWY pairing with a zero minor share records the explicit rounded-to-zero outcome.

Acceptance checks must compare the frozen cohort's exact member IDs against the eligible set derived and revalidated inside the same first-primary transaction/batch; verify no duplicate, missing or extra members; ensure both denomination calculations use that same cohort denominator; ensure every positive reward maps to one cohort member; and ensure every positive TAHAWY member maps to one pairing. If any member's eligibility changes before the atomic write commits, the operation must abort/rollback and require a fresh cohort calculation rather than silently reducing the denominator or leaving partial projections. The digest is supplemental integrity evidence, never a substitute for comparing exact member identities.

This additional cohort evidence may be avoidable only if the implementation can demonstrate an equally strong DB-enforced frozen set and atomic final readback without persistent member rows. That alternative must be proven in the design review; do not choose a count-only shortcut. No schema or writer change is authorized by this note.


### Association physical schema and guard inventory — third-pass review — 2026-11-09

This pass inspected the actual table definitions and migration guards on PR head `64fb34bef6d8df74ffca0602d8c54bf4498a6b9b`, rather than relying only on the earlier candidate design.

**Existing identities and constraints**

- `commission_allocations` (0005) has primary key `id`, unique `order_id`, unique `idempotency_key`, immutable financial facts, and the Association pool anchor `association_pool_minor`. Later v2 allocation migrations add `association_share_tahawy` and rule-version context. Allocation rows cannot be deleted; their financial facts are immutable.
- `association_pool_rewards` (0005) has primary key `id`, FKs to allocation/order/merchant/product, positive minor amount enforced by 0048 (the original table CHECK itself is only `>= 0`), currency, status, eligibility snapshot, and `UNIQUE(order_id, merchant_id)`. Allocation/order/currency consistency is guarded by 0042; fulfilled-order and exact canonical-product eligibility by 0049/0122/0158. Financial facts are immutable and rows cannot be deleted (0005/0031). 0038 protects terminal status; 0039 blocks cancellation/reversal without reviewed reconciliation; payout remains disabled.
- `association_reward_tahawy` (0069) has primary key `id`, FKs to allocation/order/merchant/matched product, positive canonical decimal-string amount enforced by the later pool-context guard (0076), currency, fixed rule version, eligibility snapshot, status, and `UNIQUE(allocation_id, merchant_id)`. Allocation/order/currency/rule consistency is checked at insert; 0122/0158 revalidate exact-product eligibility, active membership and seller exclusion. Financial facts are immutable, deletion is blocked, payout is disabled, and 0157 blocks a new first transition to `reversed` pending paired controls.
- The two reward tables have **no FK or unique constraint linking one reward projection to the other**. Their natural keys are similar but not identical (`order_id+merchant_id` versus `allocation_id+merchant_id`). The unique allocation order relationship makes them joinable in normal cases, but does not establish an immutable one-to-one pairing or prove the expected cohort.
- `commission_reserves` (0005) has unique `(allocation_id,bucket_key,reason)` and Association pool caps. Its status and release controls are separate; do not repurpose reserve status as a pairing state.
- `budget_surplus_entries` (0063) is positive-minor-only, unique `(allocation_id,bucket_key)`, immutable/no-delete, and its Association cap reconciles rewards + reserves + surplus against `association_pool_minor`.
- `tahawy_aggregation_book_entries` (0072) is append-only, has unique idempotency key, a partial unique claim key per source entitlement and a single-reversal-per-claim index. Its exact reversal trigger compares all stored claim facts. 0152 requires the exact held source and beneficiary. It accepts `source_amount_minor='0'`, but this is a claim-book snapshot field, not a replacement for the missing Association pair evidence.
- `budget_surplus_tahawy_entries` participates in the Association TAHAWY pool cap introduced by 0118; 0159 corrects the arbitrary-precision decimal-string sum and enforces an upper bound. That cap does not prove exact equality, expected beneficiary membership, or pairing completeness.

**Design disposition**

Retain a dedicated append-only pairing relation rather than adding nullable cross-projection columns to either reward table. The TAHAWY reward is the mandatory monetary source and should have exactly one pairing; the minor reward is optional only for the approved deterministic zero-minor case. The pair must reference the exact TAHAWY reward ID (UNIQUE, NOT NULL) and optionally the exact positive minor reward ID (UNIQUE, nullable), and must carry the allocation/order/beneficiary/product/canonical identity, rule/policy, cohort-member and eligibility evidence. Insert guards must prove every repeated identity field against both referenced source rows. Do not rely on `order_id+merchant_id` as the pairing identity, because it is not the persisted source key used by the TAHAWY claim API and does not encode the frozen cohort.

A separate immutable cohort header plus member rows remains the preferred exact-denominator evidence. Each positive TAHAWY pair references one cohort member; positive minor rewards also map to a member; zero-floor members remain evidence-only. A cohort digest may supplement, but cannot replace, exact member-ID reconciliation.

**Atomic insert ordering and constraints**

1. Freeze and persist the exact eligible cohort and all member evidence inside the same first-primary transaction/batch boundary.
2. Insert positive minor reward rows and positive TAHAWY reward rows using that same cohort and immutable eligibility snapshot.
3. Insert pairing rows only by selecting the exact persisted positive reward IDs; nullable minor FK is allowed only when the deterministic minor share is proven zero.
4. Insert denomination-specific remainder/held/surplus rows only under their own policy and exact pool checks.
5. Perform final readback of the complete cohort, both positive reward sets, pair set, reserves/surplus and component accrual. Compare exact identities and exact totals independently; a successful SQL `.run()` is insufficient if a conditional INSERT may affect zero rows.
6. Any eligibility drift, missing/extra reward, missing pair, dangling FK, changed cohort or denomination mismatch aborts the entire batch. Do not shrink the denominator or commit one projection alone.

**Important boundary cases**

- Positive TAHAWY / zero minor: mandatory TAHAWY reward + pairing with NULL minor FK and explicit `minor_share_rounded_to_zero`; no zero-value minor reward.
- Positive minor / zero TAHAWY: valid minor reward remains in the minor pool; no TAHAWY reward or TAHAWY pairing is required. The cohort member remains present in the frozen denominator.
- All-zero TAHAWY floor: no positive TAHAWY reward rows and no positive-entitlement pair rows. The entire TAHAWY component must remain in an explicitly held TAHAWY destination or enter a separately approved TAHAWY surplus only after exact cohort and accounting proof. Never infer this from the minor projection.
- Zero-row conditional insert: fail the batch when an expected positive row was not inserted; do not interpret no exception as success.

**Open implementation gates**

The current source-time currency-definition release provenance gap remains unresolved; the claim writer must not use runtime Intl to reconstruct historical precision. The current Association claim query must be changed only after the pairing table and full-payload replay contract are approved. The existing 0038/0039/0048/0049/0057/0076/0078/0093/0101/0102/0118/0122/0152/0157/0158/0159 protections must be preserved or superseded only by a reviewed forward-only migration. No schema, writer, claim, payout, reversal, refund, conversion, reserve release or money movement is authorized by this static review.


### Populated Association migration fixture review — 2026-11-09

`tests/migration-historical-backfill.test.ts` already contains a populated Association migration-tail case (test beginning near line 440 at audited head `64fb34bef6d8df74ffca0602d8c54bf4498a6b9b`). It applies the numbered migrations through 0078, creates a fulfilled order/allocation and verified canonical product, inserts three historical fulfilled sales for the recipient, then inserts one positive minor reward, one positive TAHAWY reward and a TAHAWY claim before applying the remaining migration tail. It verifies those historical facts and claim survive, duplicate claim is rejected, claim/source facts remain immutable, and 0157 blocks a new TAHAWY reversal.

This fixture is a useful migration-tail foundation but does not yet exercise the approved new pairing design: it has no cohort header/member rows, no pairing row, no zero-minor/positive-TAHAWY recipient, no positive-minor/zero-TAHAWY recipient, no all-zero TAHAWY floor, and no legacy divergent paired-projection case. It also validates survival of a pre-existing claim rather than source-time currency-definition release provenance, which remains absent from the current source schema.

After a separately approved forward-only schema design, extend this fixture in distinct phases: (a) preserve a legacy pre-migration Association source/claim without inventing retroactive cohort/pair evidence; (b) insert a new exact cohort and positive-positive pair; (c) insert positive-TAHAWY/zero-minor with NULL minor FK and explicit rounding evidence; (d) insert positive-minor/zero-TAHAWY as a valid minor-only reward with no TAHAWY pair; (e) cover an all-zero TAHAWY floor as held remainder or only a separately authorized surplus; (f) prove exact member-ID/cohort denominator and independent pool totals; (g) reject missing/extra pair, duplicate FK, cross-beneficiary/product/allocation pair, conditional zero-row write, and eligibility drift; (h) prove full rollback and legacy terminal-row compatibility after applying the entire migration tail. Do not modify the fixture before the pairing/cohort schema is approved. No tests were changed or run in this review.


### Association fulfillment writer: atomicity and exact-readback gap — 2026-11-09

A focused static trace of `src/lib/api/commerce.functions.ts` around the Association fulfillment block (audited at `df543fabe78eaee894ee040324d83f0c2ef6d4c5`, approximately lines 580–670) identifies a further implementation blocker beyond the missing pairing schema:

1. The writer derives `associationCount`, floor share and remainder from `distribution.eligibleMerchantIds`, then issues conditional `INSERT ... SELECT ... WHERE EXISTS(...)` statements for each TAHAWY beneficiary. A conditional insert can affect zero rows if eligibility changes. The batch currently does not carry a dedicated expected-row sentinel for every TAHAWY reward and does not perform a final exact TAHAWY reward-set readback.
2. `expectedTahawyRewardCount` is computed from the in-memory eligible IDs that have a matched product, not from persisted successful inserts. The remainder statement checks the count of existing TAHAWY rows equals this number, but a zero-row remainder insert is not itself forced to abort, and no later assertion proves that the expected remainder row exists when the remainder is positive.
3. The final `fulfillment_guard` and `executeFulfillmentBatchWithRecovery` readback prove the minor Association pool equality (minor rewards + minor reserve + minor Budget Surplus) and component-accrual snapshots. They do not prove TAHAWY Association equality (positive TAHAWY rewards + held TAHAWY remainder + Association TAHAWY surplus), exact eligible beneficiary IDs, one pairing per positive TAHAWY award, or absence of unexpected TAHAWY rows.
4. If `associationBaseTahawy=0`, no individual TAHAWY reward is inserted and the current code deliberately skips remainder surplus. The parent component accrual remains, but there is no explicit per-allocation held-destination row proving the unallocated TAHAWY remainder as a separately queryable liability/destination. This is not the same state as a positive individual award paired with a zero-minor share.
5. The minor projection has a related but distinct race guard: it writes only positive reward candidates and calculates reserves/surplus from actual inserted rows. That can preserve minor conservation, but it does not establish the exact TAHAWY cohort or cross-projection pairing.

**Required future writer contract (not implemented):** freeze exact cohort IDs; persist cohort header and member evidence; use explicit expected insert counts/identity sentinels for every positive reward and required remainder; query final persisted rows by exact allocation and compare full expected ID sets; verify pairing completeness and no dangling/duplicate refs; verify minor and TAHAWY equations independently using exact decimal-string arithmetic; require a durable explicit held TAHAWY destination for an all-zero floor; make any mismatch abort the same atomic batch. A `.batch()` success or matching component accrual alone is not fulfillment proof.

No writer/schema/migration/test change was made. This is a static finding and must not be described as a reproduced production failure or as evidence of an existing monetary discrepancy.


### Association success-path verification and recovery boundary — 2026-11-09

A further trace of `executeFulfillmentBatchWithRecovery` and its caller at PR head `39b59350ae4acbaa4819b8290ea237edee46a128` narrows the previous finding:

- `executeFulfillmentBatchWithRecovery` returns `{kind:'batch'}` immediately when `db.batch()` resolves. Its `readBack` callback is invoked only after the batch promise rejects. Therefore the exact reconciliation query is an ambiguous-acknowledgement recovery path, not a mandatory success-path readback.
- The caller checks the allocation insert result (`results[0]`) and the order transition result (`results[fulfillmentTransitionResultIndex]`). It does not inspect per-beneficiary Association reward insert results, the TAHAWY remainder insert result, or the `fulfillment_guard` statement result.
- The `fulfillment_guard` statement is a conditional `INSERT ... SELECT ... WHERE NOT EXISTS(valid-completion-predicate)`. On an incomplete predicate it can insert a marker row; on a complete predicate it inserts no row. The caller does not check that statement's `meta.changes`, so the presence/absence of that marker is not currently converted into an explicit application-level fail-closed result on the resolved-batch path.
- The recovery readback's `complete` predicate repeats minor Association pool conservation and component-accrual equality, but still omits TAHAWY pool conservation, exact cohort identity, and pair completeness. Even when invoked, it does not close the Association-specific gap.

This means the missing exact Association readback is not merely a post-commit acknowledgement issue: it is absent from the ordinary resolved-batch success path. The future contract must make the final readback/verification an explicit required gate before returning fulfillment success, and must check all expected statement outcomes or replace conditional writes with a batch design whose failure is guaranteed to abort. The same full predicate must be used for normal success and ambiguous-outcome recovery. Referral settlement recovery remains separate and must not be conflated with Association verification.

Static review only; no runtime failure was reproduced and no source/schema/test changes were made.


### Association TAHAWY held-destination semantics — 2026-11-09

A schema and consumer trace at PR head `f7c5d4670807e25f5ce12592e8be4b2e9ace1566` resolves an important ambiguity in the all-zero/floor-remainder case:

- `commission_component_accruals` is explicitly described by migration `0068_exact_tahawy_component_accrual_ledger.sql` as an exact, immutable accrual/audit ledger. Its `held` status is not itself an allocation-level destination account for the unallocated Association pool. Migration `0091_tahawy_component_accrual_settlement_fail_closed.sql` explicitly blocks eligible/payable/paid transitions pending a reviewed settlement workflow.
- The fulfillment writer inserts one Association component accrual containing the full `association_share_tahawy`, but that is a component snapshot/audit fact; it does not prove the pool has been allocated among beneficiaries, held in a separately identified destination, or moved to an approved surplus ledger.
- The writer inserts Association beneficiary rows only when the per-beneficiary floor amount is positive. It writes the fractional TAHAWY remainder to `budget_surplus_tahawy_entries` only when `associationRemainderTahawy > 0` **and** `expectedTahawyRewardCount > 0`.
- Consequently, where the eligible cohort is empty, or where the positive TAHAWY pool is smaller than the cohort size so every floor reward is zero, the Association component accrual remains as an audit snapshot but no positive beneficiary row and no TAHAWY remainder/surplus row is created. This is not a verified held-destination representation.
- The existing TAHAWY aggregate-cap triggers in migrations `0118`/`0159` enforce an upper bound on reward plus surplus entries. They do not require exact equality with the allocation pool, do not establish a held destination for an unallocated remainder, and do not prove the exact beneficiary cohort.

This confirms the previous all-zero destination gap. The future atomic protocol needs an explicit, immutable held/remainder destination record with a defined owner/liability classification, independent of the component accrual audit snapshot, and exact conservation across positive beneficiary awards + remainder/held destination + any separately authorized surplus. No inference that the current `held` component-accrual status is that destination is permitted.

Static schema/code review only; no live ledger impact or runtime reproduction is claimed. No source/schema/test changes were made.


### Association TAHAWY pool-guard test coverage boundary — 2026-11-09

Reviewed `tests/association-tahawy-pool-guard.test.ts` at PR head `be947c1207e676cb492cbd2eaf180c4d8a2fcfbb`:

- The test file creates an in-memory Bun SQLite database and applies the full numbered migration directory. Its direct SQL cases verify positive-only rewards, seller/product/three-sale eligibility, immutability, payout blocking, exact decimal upper-bound behavior, and a manually seeded `333 + 333 + 333 + 1` reward/remainder example.
- Those tests exercise the database cap and selected row constraints, not the production fulfillment writer in `commerce.functions.ts`. They do not prove that the writer inserts the complete expected cohort, that each conditional `INSERT ... SELECT` affected exactly one row, or that the ordinary success path performs exact final readback.
- No case covers a positive Association TAHAWY pool smaller than the eligible cohort count (all per-merchant floor awards zero), a zero eligible cohort with a positive pool, a missing/failed remainder insert, or an exact equality assertion over the writer's actual persisted row set. The manually seeded floor-remainder test starts with three positive rewards and inserts the remainder explicitly; it does not test the writer's conditional path.
- No pairing/cohort evidence exists in the current schema, so the tests cannot establish one-to-one cross-projection pairing, exact cohort membership, or zero-minor/positive-TAHAWY evidence.

**Test classification:** existing migration-backed SQLite unit coverage is present for the cap/guard behavior; the writer-level acceptance matrix remains unimplemented and unexecuted in this review. Do not describe the existing tests as proving the complete Association fulfillment protocol. The future suite must invoke the real writer or a faithful transaction-level harness and cover normal success, eligibility drift, zero-row conditional insert, all-zero floor, empty cohort, remainder insertion failure, exact expected IDs, independent denomination conservation, pair completeness, rollback, and ambiguous acknowledgement. No test/source/schema change was made.


### Fulfillment replay and ambiguous-acknowledgement Association proof gap — 2026-11-09

Static review of `src/lib/api/commerce.functions.ts` at PR head `a8117fa39f06adc860f4de7a14421a0eb183bb4b` found three distinct verification boundaries:

1. **Already-fulfilled replay path:** the `committed.complete` predicate verifies four component-accrual rows and their individual TAHAWY amounts, plus referral and minor-unit Association conservation. It does not verify Association TAHAWY beneficiary reward totals, a held/remainder destination, exact beneficiary cohort membership, or pairing evidence. Thus a replay may be accepted as complete even though the Association TAHAWY distribution remains unproven. The component accrual proves the source amount was recorded, not where the pool went.
2. **Batch-rejection readback path:** its `readBack` predicate repeats referral and minor-unit Association conservation and component-accrual existence, but does not prove Association TAHAWY pool conservation, exact reward IDs/cohort, or pair completeness. A recovered acknowledgement therefore does not establish those missing projections.
3. **Resolved-batch path:** the caller checks allocation and order-transition affected-row counts, but does not inspect Association reward inserts, TAHAWY reward inserts, remainder/surplus inserts, or the `fulfillment_guard` result. The guard is a conditional sentinel insert; if its predicate fails it can insert a marker without raising a SQL error, while the caller does not inspect that statement's `meta.changes`.

These are separate from the previously documented absence of a complete Association writer-level test suite. Required acceptance contract: one shared exact final-state predicate used for normal success, replay, and ambiguous acknowledgement; it must prove the exact frozen beneficiary cohort, positive-only reward identities, one-to-one TAHAWY pairing, independent minor/TAHAWY conservation including explicit held remainder, exact audit event and route evidence, and every conditional statement's expected affected-row count. Any missing, duplicate, extra, or mismatched row must fail closed. Do not infer that a component accrual is a held destination or that a SQL batch promise resolving proves every conditional insert affected a row.

No code, schema, tests, ledger rows, or financial state were changed in this review; static inspection only.


### Association TAHAWY zero-floor cohort has no persisted held-destination row — 2026-11-09

The fulfillment writer computes `associationBaseTahawy = pool / eligibleMerchantCount` and `associationRemainderTahawy = pool % eligibleMerchantCount`. When the base is zero, it creates no positive `association_reward_tahawy` rows (correctly avoiding zero-valued rewards), sets `expectedTahawyRewardCount` to zero, and does not insert `budget_surplus_tahawy_entries` because the remainder insert is gated on a positive expected reward count. The source `commission_component_accruals` row records the Association TAHAWY amount and status `held`, but it is an accrual/audit projection, not a segregated, denomination-specific held-liability destination. Consequently the current writer does not persist an independently reconcilable destination for this positive pool in the all-zero-floor case. The fulfillment guard and both readback predicates do not detect this omission. This is a static source finding; no live ledger discrepancy is asserted. Required design: a dedicated positive-only held TAHAWY remainder/exception ledger (or equivalent approved liability projection), with exact allocation/component/currency-definition provenance, included in independent TAHAWY conservation and replay/readback verification. Do not repurpose the minor-unit `commission_reserves` table or treat the component accrual as the held destination without an approved schema contract.


### Association TAHAWY eligibility-race remainder is not durably classified — 2026-11-09

Further static inspection of the fulfillment writer shows the missing-destination case is broader than an all-zero floor. When `associationBaseTahawy > 0`, the writer conditionally inserts one positive TAHAWY reward per candidate after rechecking active membership, active/non-deleted canonical product, verified identity and three fulfilled sales. `expectedTahawyRewardCount` is derived from the in-memory candidate set. The aggregate remainder row is inserted only if the persisted reward count equals that expected count. If one or more conditional reward inserts affect zero rows due to an eligibility race, the remainder insert is skipped; the missing beneficiaries' floor shares and any floor remainder are not represented by a dedicated TAHAWY held-liability row. The component accrual remains the source snapshot but does not classify the unallocated balance as a separate destination. The current fulfillment guard and replay/readback predicates do not reconcile this TAHAWY difference.

Acceptance requirement: derive the exact frozen eligible cohort, compare every expected beneficiary to persisted reward rows, and classify every unawarded positive TAHAWY unit into an explicit approved held/review liability destination (not Budget Surplus and not a component accrual). The same-batch guard must fail closed if cohort identity or destination totals do not reconcile. Cover zero-floor, empty cohort, one-or-more conditional insert race, and failed remainder insertion. Static finding only; no production discrepancy or runtime failure is asserted.


## 2026-11-09 — Referral Reserve reclassification is not a partial-reversal ledger

A focused read of migrations 0029, 0122, 0123, 0130, 0140, and 0156, together with the current referral settlement writer, resolves whether the existing Referral Reserve tables can be reused for partial reversal:

- Migration 0122 defines `commission_reserve_reclassifications` as an append-only positive-amount ledger. Its destination allow-list is limited to `referral_tree_reward`, `transaction_referral_reward`, and `budget_surplus`; each row consumes an exact component share of the original held reserve. There is no reversal/compensation destination kind or link to a prior reclassification.
- The settlement header is unique per allocation, order, and reserve. Its commit guard requires the entire referral reserve and both component shares to be accounted for by the complete held reward/surplus destinations. It is a one-time full settlement boundary, not a sequence of partial reserve settlements.
- Migration 0123's balance view treats a reclassification as pending only while its destination row is absent. Once the destination exists, the amount is consumed; the view does not represent a later compensating reversal or restore the amount to an available reserve.
- Migration 0029 blocks a direct `commission_reserves.status='reversed'` transition. Migrations 0130 and 0140 preserve exact reward-to-reclassification linkage and reward identity; migration 0156 blocks unreviewed terminal transitions for Transaction Referral and related source projections.
- The production settlement writer materializes exact held destinations and immutable child evidence; it does not import or invoke the pure partial-reversal validator and exposes no partial-reversal operation.

**Conclusion:** do not reuse `commission_reserve_reclassifications` as a partial-reversal ledger, and do not mark the original reserve or reward rows reversed to simulate a partial compensation. A future Referral Reserve reversal design needs its own append-only, source-linked compensation facts and exact remaining-balance/readback contract, while preserving the already-approved segregated referral-reserve exception-liability classification. Reversals of settled Referral Tree or Transaction Referral rewards remain separate source-family designs because their immutable path/route child evidence and destination conservation must be reconciled independently.

Static schema/writer inspection only. No production schema, writer, API, status transition, payout, reserve release, deployment, merge, or money movement changed.


## 2026-11-09 — disposable reserve SQL prototype versus production schema

The existing `tests/commission-reserve-partial-reversal-sqlite-prototype.test.ts` is deliberately a synthetic SQLite model, not a migration-backed integration test. Comparing its schema with production migrations 0005, 0033, 0082, 0122 and 0123 identifies these material differences:

- The prototype's `reserve_sources` invents `consumed_minor`, `pending_minor`, `source_minor_digits`, and `currency_definition_version` columns. Production `commission_reserves` has no such columns and no source-time precision/release identity; its consumption/pending figures are derived through the referral reclassification balance view.
- The prototype's `reserve_partial_reversals` table and its source-context, cumulative-cap, idempotency, and immutability triggers do not exist in the production migrations.
- The prototype tests a direct synthetic transaction rollback and SQLite trigger behavior. It does not execute the production referral settlement writer, actual `commission_reserve_reclassifications` triggers, Cloudflare D1 first-primary batch/readback, or authenticated Worker authorization.
- Its currency-definition field is test-only evidence. It cannot be treated as proof that the current production reserve has immutable currency-definition provenance.

**Verification classification:** the prototype is useful for exploring SQL constraints, exact caps, and idempotency shape, but it is not production-schema evidence and must not be cited as proof of a deployable partial-reversal path. A production bridge requires coordinated schema provenance, source-family compensation facts, trigger-level conservation, Worker authorization, exact replay/readback, and D1 concurrency proof. No production schema or financial behavior was changed.


## 2026-11-09 — TAHAWY aggregation reversal is exact full compensation, not partial reversal

Inspection of migrations 0072, 0075, 0079, 0080, 0116, 0119, and 0152 establishes the existing TAHAWY aggregation-book contract:

- `tahawy_aggregation_book_entries` permits `claim` and `reversal`; a reversal must reference one `compensates_entry_id`.
- The partial unique index `uq_tahawy_aggregation_single_reversal` permits at most one reversal per claim.
- The reversal-match trigger requires exact equality with the original claim for account, route choice, source family and entitlement ID, TAHAWY amount, source minor amount (including NULL-vs-value), source currency, source minor digits, FX snapshot metadata, and choice policy version.
- Entries are immutable and undeletable. Migration 0079 requires this compensating reversal before a claimed source entitlement can transition to its terminal reversed/cancelled state. Migration 0080 prevents reopening terminal source rows.
- This means the existing book supports one exact, full-claim compensation. It does not support multiple partial reversals, cumulative partial amounts, or a remaining-balance ledger.
- It compensates the TAHAWY aggregation claim, not the underlying referral-tree or Association earning itself. Association additionally has a separate paired-projection reversal gate (migration 0157), so the TAHAWY claim reversal is not authority to reverse the Association earning.

**Boundary:** do not extend or reinterpret this exact-claim reversal as the generic partial-reversal mechanism. A future partial TAHAWY aggregation reversal would require an explicitly approved replacement/extension contract addressing multiple immutable compensation entries, cumulative exact BigInt conservation, remaining claim balance, idempotency/replay, and source terminal-state interaction. Association must retain its distinct paired minor-unit/TAHAWY gate. No schema or runtime behavior changed.


## 2026-11-09 — Referral Tree versus Transaction Referral compensation boundaries

A source-family comparison of migrations 0064, 0066, 0067, 0084, 0086, 0095, 0097, 0099, 0100, 0130–0132, 0138–0140, 0148–0150, 0155, and 0156 establishes that the two reward families cannot share a generic child-evidence reversal rule.

### Referral Tree

- One aggregate `referral_tree_rewards` row can be explained by multiple independently attributable `referral_tree_reward_path_contributions` rows: customer ancestry and one or more merchant ancestry paths. Migration 0148 requires the path amounts to sum exactly to the aggregate reward at settlement commit; path rows are immutable and undeletable.
- A partial compensation against the aggregate reward therefore needs an explicit allocation across the contributing path identities. It cannot infer which path was invalid, prorate by depth/weight, or mutate/delete the original path facts. The compensation must identify exact path contribution source IDs and preserve the original edge IDs/rule versions/path snapshot.
- The aggregate reward itself is immutable in its financial/attribution facts and cannot be deleted. Existing settlement reclassification rows are reserve-consumption facts, not compensation records.
- **Additional terminal-transition gap:** in the inspected migration chain, 0066 blocks direct creation of eligible/payable/paid tree rewards and 0156 blocks direct insertion of cancelled/reversed tree rewards, but 0156 does not install a corresponding `BEFORE UPDATE OF status` guard for `referral_tree_rewards`. Migration 0086's terminal-status immutability trigger covers Transaction Referral, not Referral Tree. No matching Referral Tree terminal-update guard was found in the inspected migration files. Treat direct Tree status transition as a P0 schema-guard gap to verify with a focused migration-backed regression before any compensation work; do not use status mutation as the compensation mechanism.

### Transaction Referral

- One aggregate `transaction_referral_rewards` row is per allocation/beneficiary. The scalar `referred_to_merchant_id` is the first direct outgoing receiver and is NULL for the final executing merchant; migration 0150 preserves the full route-role evidence separately.
- `transaction_referral_reward_route_participants` preserves each route hop/role/evidence identity. A partial compensation must identify which immutable route participant/hop facts justify the compensated amount; it must not delete, rewrite, or collapse the full route evidence, and must retain the rule that the terminal executor is not an extra horizontal beneficiary (0155).
- Direct terminal transitions are explicitly blocked by migration 0156, and once a Transaction Referral reward is terminal its status cannot be reopened (0086). Thus its current status path is stricter than the Referral Tree status path.
- As with Tree, the aggregate reward's original financial facts and identity are append-only; no dedicated compensation table currently records cumulative partial amounts or remaining balance.

### Shared constraints, separate implementations

Both families need an append-only compensation fact with source-family-specific child identity, original reward ID, exact amount/currency context, canonical idempotency, actor/evidence/approval linkage, and an atomic cumulative cap. The source family's child evidence must be conserved independently from the financial reward amount. A generic helper may validate decimal arithmetic, but it cannot decide Tree path allocation or Transaction Referral hop attribution.

No migration, status guard, reward writer, route/path evidence, payout, or financial state was changed. The Referral Tree terminal-update finding is a static migration-chain finding and requires a focused test to confirm the executable SQLite/D1 behavior before proposing a production fix.


## Referral Tree first-terminal-transition gap — exact migration proof (2026-11-09)

The current migration chain was re-read directly on the PR branch, including 0066, 0079, 0080, 0086 and 0156:

- 0066's `trg_referral_tree_reward_no_payout_update` blocks only `eligible`, `payable` and `paid`; it does not block `cancelled` or `reversed`.
- 0086 adds terminal-state immutability for `transaction_referral_rewards` and reversed component accruals, but no corresponding first-transition guard for `referral_tree_rewards`.
- 0079 requires an exact TAHAWY aggregation-book reversal only when a matching claim exists. It does not guard an unclaimed Referral Tree reward's first transition to `cancelled` or `reversed`.
- 0156 blocks direct insertion of terminal Referral Tree rows, but its first-terminal-transition update guard is defined for Transaction Referral and component accruals, not Referral Tree.
- Therefore an existing held Referral Tree reward with no TAHAWY aggregation claim can currently be changed directly to a terminal status by SQL. This is a confirmed database-trigger coverage gap, not evidence that any production row was changed or any money was lost.

**Disposition:** keep this fail-closed hardening item open. Do not add a production transition exception, claim reversal, writer or payout path until the approved actor/authorization and source-specific compensation contract can be enforced atomically. The 0079 full-claim bridge must remain intact; historical terminal rows must remain unchanged. A regression test should be added together with the approved guard so the suite tests the intended rejection rather than encoding the current unsafe acceptance.

**Exact-head verification:** PR #72 head `05ca3fa752eed43df7826212bb1ad86d6723b4f7`; CircleCI `ci/circleci: verify` = success on this exact SHA before this documentation-only follow-up. Recheck the new head independently.



## Referral Tree first-terminal-transition guard added (2026-11-09)

Migration `0160_fail_closed_referral_tree_terminal_transitions.sql` now blocks the first transition of an existing `referral_tree_rewards` row to `cancelled` or `reversed`. It does not rewrite existing terminal rows, alter entitlement facts, change the 0079 exact TAHAWY claim-compensation requirement, or create a compensation/payout path. The guard remains intentionally fail-closed until a source-family writer can enforce the approved owner/delegate authorization, append-only compensation, exact cumulative conservation and atomic readback.

A migration-chain regression test was added to `tests/referral-tree-path-contributions-migration.test.ts`: it exercises both blocked terminal targets against the real ordered migration set and verifies the held source remains held plus foreign-key integrity. The test is authored but has not been run locally; exact-head CI is the required execution evidence.


## Referral Tree path-evidence REPLACE hardening — 2026-11-09

A focused SQLite check exposed a bypass in the existing path-contribution append-only protection: with `PRAGMA recursive_triggers=OFF` (SQLite's default), `INSERT OR REPLACE` can replace a row without invoking its `BEFORE DELETE` trigger. The existing `BEFORE UPDATE` and no-delete triggers therefore did not, by themselves, prove that path evidence could not be replaced through the conflict-resolution form.

Migration `0161_referral_tree_path_contributions_no_replace.sql` adds a `BEFORE INSERT` guard that rejects an already-used row ID, path identity, idempotency key, or allocation/beneficiary/path-kind/subject identity before SQLite can resolve a conflict by replacement. This preserves the original append-only child evidence; it does not create a compensation path or change aggregate reward status.

A migration-chain test now sets `recursive_triggers=OFF` explicitly and attempts both a new row ID reusing an existing path identity and a same-ID amount replacement. It asserts rejection and exact preservation of the original row. The test is authored but has not been executed locally; exact-head CI is the required execution evidence.

No payout, compensation, source status transition, reserve release, hosted D1 migration, deployment, or merge occurred.


## Transaction Referral route-evidence REPLACE hardening — 2026-11-09

The same SQLite conflict-resolution issue also applies to the separate `transaction_referral_reward_route_participants` evidence ledger. Migration 0150 installs UPDATE and DELETE immutability triggers, but those alone do not block `INSERT OR REPLACE` when `recursive_triggers=OFF`.

Migration `0162_transaction_referral_route_participants_no_replace.sql` adds a `BEFORE INSERT` guard for existing row IDs, path identities, idempotency keys, and reward/snapshot/hop/role identities. It is intentionally separate from the Referral Tree guard because the two child ledgers have different canonical identities and source semantics.

The migration-backed test disables recursive triggers and isolates this identity guard from the separate source-attribution guard, then attempts replacement through a new ID reusing the same path identity and through the existing ID. It verifies the original evidence row remains unchanged. This isolated test does not prove route-source attribution; the existing 0150 source guard and settlement commit guard remain independently responsible for that validation.

No reward, route attribution, payout, compensation, reserve release, hosted D1 migration, deployment, or merge occurred. Test execution awaits exact-head CI; no local Bun execution is claimed.


## Referral settlement header and reserve reclassification REPLACE hardening — 2026-11-09

The same SQLite `INSERT OR REPLACE` bypass was confirmed against the append-only `commission_referral_settlements` header and `commission_reserve_reclassifications` ledger. Both have no-delete protections, but those protections are not sufficient when SQLite recursive triggers are disabled.

Migration `0163_referral_settlement_ledger_no_replace.sql` rejects duplicate settlement identity (row, allocation, order, reserve, or idempotency key) and duplicate reclassification identity (row, idempotency key, or component destination) before conflict resolution. These are source/consumption facts, not compensation records; preserving them is necessary for reserve conservation and settlement replay.

A migration-chain test disables recursive triggers and attempts replacement by a new ID and by the existing ID for both tables. It verifies the original reclassification amount/idempotency and preparing settlement header remain unchanged. The test is authored but awaits exact-head CI; no local Bun execution is claimed.

No reserve release, compensation, payout, hosted D1 migration, deployment, merge, or money movement occurred.


## Remaining financial-ledger REPLACE hardening — 2026-11-09

A broader inventory found the same append-only conflict-resolution exposure in the core commission allocation, Association minor-unit and TAHAWY reward projections, commission reserve, Budget Surplus, TAHAWY aggregation book, and referral-settlement actor-audit ledgers. Their existing UPDATE/DELETE immutability, eligibility, conservation, and terminal-state triggers do not independently prevent SQLite `INSERT OR REPLACE` when `recursive_triggers=OFF`.

Migration `0164_financial_ledgers_no_replace.sql` adds source-specific BEFORE INSERT identity guards across those tables. The guards cover primary IDs and each table's canonical unique identity: allocation order/idempotency; Association order/merchant or allocation/merchant; reserve allocation/bucket/reason; surplus allocation/bucket/idempotency; aggregation source claim or compensating-entry identity; and settlement audit settlement/idempotency.

Regression tests were added to the existing migration-backed Budget Surplus, Association TAHAWY, and TAHAWY aggregation suites. They disable recursive triggers, attempt same-ID and natural-identity replacements, and verify original amounts and rows remain unchanged. The tests are authored, not locally executed; exact-head CircleCI is the execution evidence still required.

No payout, reserve release, TAHAWY conversion, compensation, hosted D1 migration, deployment, merge, or money movement occurred.


The 0164 guard inventory also includes the aggregate `referral_tree_rewards` and `transaction_referral_rewards` source rows. A migration-backed Referral Tree regression verifies both same-ID and reused allocation/beneficiary identity replacement attempts are rejected while the original aggregate reward remains unchanged. The Transaction Referral trigger is included in the existing migration trigger-inventory assertion; a separate populated-row replacement fixture remains a follow-up coverage gap.


## Partial-compensation granularity: Referral Tree vs Transaction Referral — 2026-11-09

A source-level review of migrations 0071, 0148, and 0150 confirms that the two referral families do not currently persist money at the same granularity as their attribution evidence:

- **Referral Tree:** `referral_tree_reward_path_contributions` stores one positive `amount_minor` per immutable customer/merchant path contribution. The aggregate `referral_tree_rewards` row stores the beneficiary-level `amount_tahawy`; the path child table has no TAHAWY amount or currency-conversion/rounding allocation per path. Therefore a partial reversal can be attributed to one or more exact minor-unit path contributions, but the corresponding TAHAWY compensation cannot be inferred by ratio, equal split, or proportional rounding. No such rule is authorized in the current source contract.
- **Transaction Referral:** `transaction_referral_reward_route_participants` stores hop/role evidence (source/receiver), but no amount. The aggregate `transaction_referral_rewards` row holds the monetary amount per allocation/beneficiary. A hop/role participant is attribution evidence, not a separately priced entitlement; dividing the aggregate amount across participants would invent financial facts.

Consequently, do not build a generic path-level partial reversal writer for either family. Referral Tree requires an owner-approved exact rule linking minor-unit path compensation to TAHAWY disposition (or an explicit policy to hold the TAHAWY aggregate pending separate reconciliation). Transaction Referral requires an owner-approved monetary attribution rule per route hop/role, or must remain aggregate-reversal-only. Until then, the exact generic BigInt validator remains a validation primitive only; it is not connected to either writer and cannot authorize a ledger mutation.

This is a confirmed schema granularity gap, not evidence of a missing or mispaid historical amount. No new amount allocation, compensation row, payout, or status transition was created.


## Remaining exact-TAHAWY ledger REPLACE hardening — 2026-11-09

Review of migration 0164's broad financial-ledger guard inventory found two append-only exact-TAHAWY tables not covered by its guards: `commission_component_accruals` and `budget_surplus_tahawy_entries`. Both already reject UPDATE/DELETE, but their unique allocation/component identities could still be targeted by SQLite `INSERT OR REPLACE` when recursive triggers are disabled.

Migration `0165_tahawy_component_and_surplus_no_replace.sql` adds pre-insert conflict guards for row ID, idempotency key, and the respective natural identity (allocation/component; allocation/component/reason). A migration-chain regression disables recursive triggers, attempts replacement by both new and existing IDs for each table, and verifies the original exact amount and idempotency identity remain unchanged.

This closes the two uncovered exact-TAHAWY REPLACE paths identified in the current inventory. It does not activate any TAHAWY issuance, surplus disposition, claim, payout, or compensation behavior. Tests await exact-head CI; no local Bun execution is claimed.


## Referral ancestry and stockout-route evidence REPLACE hardening — 2026-11-09

A follow-on inventory of the source evidence feeding both referral families found append-only tables whose existing UPDATE/DELETE guards did not independently block SQLite `INSERT OR REPLACE` with recursive triggers disabled. Migration `0166_referral_and_stockout_evidence_no_replace.sql` now protects referral codes, referral ancestry edges, legacy stockout routes/intents/fulfilled evidence, route chains/hops/legacy links, order route snapshots/snapshot hops/fulfillment evidence, and canonical-product identity audit events.

The migration uses each table's actual uniqueness boundary (for example, route product/attempt, order/idempotency, chain/sequence, snapshot/order/hop, and fulfillment allocation/snapshot). A migration-chain regression explicitly disables recursive triggers and exercises replacement of referral code ownership, ancestry child identity, legacy route identity, route-chain identity, and route-hop identity; it also asserts the complete trigger inventory for the remaining route-evidence tables. The test is authored and awaits exact-head CI.

This closes a source-evidence replacement path; it does not create new referral entitlements, alter route selection, or compensate a reward. No deployment, hosted migration, payout, or money movement occurred.


The 0166 inventory was extended to include `user_notifications` as route-linked audit evidence. Its immutable identity is now protected by notification ID and the recipient/route/kind natural key; the migration-backed test exercises replacement and checks the complete 13-trigger inventory.


## Transaction Referral aggregate-row REPLACE regression closure — 2026-11-09

The 0164 aggregate reward guard for `transaction_referral_rewards` was present, but its populated-row `INSERT OR REPLACE` regression had remained an explicit test gap. Added a migration-chain test that disables recursive triggers, isolates the aggregate no-replace trigger from the separately tested source/payout/route guards, then attempts both a new-ID collision on the allocation/beneficiary identity and a same-ID replacement. It asserts the original held reward and amount remain unchanged.

This closes the previously recorded test-coverage gap for the Transaction Referral aggregate reward row. It does not change reward eligibility, route attribution, compensation, payout, or any financial state. The test is authored and awaits exact-head CI; no local Bun execution is claimed.


## Referral settlement actor-audit REPLACE regression — 2026-11-09

Added populated-row migration-chain coverage for the `commission_referral_settlement_audit_events` no-replace guard from migration 0164. The test disables recursive triggers and foreign keys, isolates the audit identity guard from the independent settlement-source validation, then attempts a new-ID collision on the unique settlement identity and a same-ID replacement. It verifies the original actor, settlement, and idempotency evidence remain unchanged.

This closes the remaining identified test-coverage gap for the 0164 referral settlement audit-event guard. The test is authored and awaits exact-head CI; no local Bun execution is claimed.


## Expanded stockout evidence REPLACE regression coverage — 2026-11-09

Extended the migration-chain test for 0166 to exercise the previously inventory-only guards for stockout route order intents, legacy fulfilled-route evidence, legacy route-to-hop links, order route snapshots, ordered snapshot-hop children, order fulfillment evidence, and canonical-product identity audit events. Each fixture is inserted through its source-validation guard first; the test then isolates the corresponding no-replace guard and attempts a conflicting replacement with `recursive_triggers=OFF`. The original rows are checked afterward.

Together with the existing replacement cases for referral codes, ancestry edges, legacy route rows, route chains/hops, and stockout notifications, this gives behavioral regression coverage across all 13 guards installed by 0166. The tests are authored and await exact-head CI; no local Bun execution is claimed.


## FX valuation and owner-policy audit REPLACE hardening — 2026-11-09

A broader append-only inventory found that immutable exchange-rate snapshots, currency-conversion records, gold-reference price snapshots/conversions, and owner-policy audit events were not protected against SQLite `INSERT OR REPLACE` with recursive triggers disabled. The mutable `owner_policy_settings` singleton was also replaceable or deletable outside its required audited UPDATE transition.

Migration `0168_fx_and_owner_policy_ledgers_no_replace.sql` adds source-specific identity guards for all four FX tables and the owner-policy audit table, plus no-replace and no-delete protection for the owner-policy setting row. Natural identities match the actual table constraints: conversion reference plus snapshot identity; gold currency/effective-time/source; and owner-policy idempotency.

Migration-chain tests now attempt FX and gold snapshot/conversion replacement, owner setting replacement/deletion, and owner audit ID/idempotency replacement while `recursive_triggers=OFF`. The currency-conversion test isolates the 0168 guard from migration 0022's separate duplicate-request guard. The owner-policy test isolates the audit identity guard from the independent stale-state validator. Tests are authored and await exact-head CI; no local Bun execution is claimed.

The canonical-product creation writer's `INSERT OR IGNORE` compatibility adjustment is separate and remains covered by the 0167 regression. No FX conversion, policy setting change, settlement conversion, payout, hosted migration, deployment, merge, or money movement occurred.


## Transaction Referral and shared referral-reserve reversal boundary — 2026-11-10

A focused pass across migrations 0130–0163, the route-role materializers, the forward settlement writer, and the disposable reserve prototype establishes the following source-family boundaries:

1. **Transaction Referral amount granularity is aggregate, not per hop.** `transaction_referral_rewards` stores one amount per allocation/beneficiary. The route participant ledger stores source/receiver role evidence, exact hop identity, order snapshot, chain, and fulfillment evidence, but no monetary amount. The final executing merchant is excluded from horizontal beneficiary rows by 0155; role evidence still preserves the complete route. No amount may be inferred or divided across hops.
2. **The reward is immutable evidence, not a reversible balance.** Migrations 0130–0132 require reserve reclassification for relevant amount changes and make allocation/order/currency attribution immutable. Migration 0140 protects reward identity. Migration 0150 reinstalls immutable-facts, no-delete, payout-disabled, component-cap, and allocation-consistency controls after the nullable-target table rebuild. Migration 0164/0162 no-replace guards protect aggregate reward and route participant identities against SQLite replacement paths.
3. **First terminal transitions are deliberately blocked.** Migration 0156 rejects direct terminal inserts and every new Transaction Referral transition to `cancelled` or `reversed`. This is unconditional for Transaction Referral; it is not the claim-scoped 0079 Referral Tree rule. Existing historical terminal rows remain readable. No reviewed source-family reversal writer was found in the inspected commerce API/settlement modules.
4. **The shared reserve itself is also fail-closed.** Migration 0029 blocks a first `commission_reserves.status='reversed'` transition, and 0040 prevents reopening an already reversed reserve. Reclassification rows and settlement headers are append-only/no-replace (0163); they are not compensating destinations and cannot be edited to simulate reversal.
5. **The partial-reversal SQL test is explicitly a disposable prototype.** Its separate `reserve_sources` / `reserve_partial_reversals` schema demonstrates a possible cumulative cap against unconsumed minor units and immutable source context. It is not the production commission-reserve schema, is not wired to D1, does not record actor approval or destination disposition, and does not authorize changing production reserve status.

### Required contract before Transaction Referral reversal

- Keep the operation aggregate-only unless the owner separately approves a monetary per-hop attribution policy. Route-role evidence must remain non-financial.
- Define whether the reversal target is the aggregate reward, an unconsumed reserve remainder, or both; do not conflate them. The reserve has already been reclassified in the forward settlement path, so a reward reversal cannot silently recreate reserve capacity.
- Require a source-scoped decision record binding allocation, order, aggregate reward, beneficiary, original amount/currency/precision release, rule version, route snapshot, and exact cumulative amount.
- Reconcile all previous compensation against the immutable aggregate amount; cap the new amount by the remaining unreversed amount and reject cross-source/currency/precision reuse.
- Preserve the full route evidence and horizontal beneficiary cohort unchanged. Any vertical referral or alternate beneficiary consequence requires its own source-family rule.
- Execute request/approval/compensation/destination/source disposition atomically with exact readback and lost-ack replay. Do not use the merchant settlement writer's forward batch as a reversal implementation.
- Keep 0156 and 0029 fail-closed until the complete authorization, conservation, and audit contract is implemented and separately approved.

**Disposition:** source-family audit and documentation only. No production schema, writer, financial state, payout, reserve status, settlement, or compensation was changed. The prototype is not production implementation evidence.


## Fixed TAHAWY component accrual and TAHAWY Budget Surplus — 2026-11-10

The exact-TAHAWY component book is a distinct source family from both minor-unit commission reserves and the TAHAWY aggregation claim book:

- Migration 0068 creates one immutable accrual per allocation/component, bound to the allocation's exact order, currency, split-rule version, and snapshotted TAHAWY amount. Its four component keys are project, referral_tree, transaction_referral, and association.
- The same migration creates a separate immutable `budget_surplus_tahawy_entries` ledger with its own allocation/component/reason identity. It is not the minor-unit `budget_surplus_entries` ledger and must not be netted against it or treated as a reserve.
- Migration 0091 blocks component accruals from entering eligible/payable/paid states. Migration 0156 blocks direct reversed insertion and first transition to reversed. Migrations 0164/0165 protect financial identity from SQLite REPLACE; UPDATE/DELETE immutability is already present in 0068.
- No source-family compensation relation currently links a component accrual to a TAHAWY surplus entry, and no paired writer was identified that can reverse a component accrual while conserving the corresponding allocation snapshot and destination ledger. A generic `tahawy_aggregation_book_entries` reversal is not an accrual reversal: its allowed source families are Association TAHAWY rewards and Referral Tree rewards only.

**Required boundary:** keep accruals held and settlement-disabled; do not create a synthetic claim or reuse the aggregation reversal table. Any future correction must be a separately approved component-scoped compensating fact with exact source accrual identity, original TAHAWY integer amount, currency/rule snapshot, beneficiary/ownership semantics where applicable, destination ledger identity, actor authority, and idempotent atomic readback. Project-share treatment remains under the owner's reserved authority and must not be reallocated by an automated compensation rule.

**Disposition:** migration/source audit only. No accrual, TAHAWY surplus, project share, or other financial record was inserted, reversed, paid, converted, or transferred.

## Current-branch refresh — 2026-11-21 (migration 0227 and implementation gate)

Re-read the current branch's migration tail, API module, pure validator, and reversal test inventory. The prior 2026-11-08 branch/head labels in this document are historical audit metadata; this section is the current-branch addendum.

- Migration 0227 adds explicit `BEFORE INSERT` guards for `association_reward_tahawy.status='reversed'` and `commission_component_accruals.status='reversed'`, plus a `BEFORE UPDATE OF status` guard for the component accrual. These are additional fail-closed boundaries; they do not create a compensation writer or relax 0157/0156/0160/0179.
- The current API module contains no reference to `validatePartialLedgerReversal`, no partial-reversal command/endpoint, and no production `commission_reserve_reversals` persistence path. The pure validator remains an isolated arithmetic validator. The partial-ledger and reserve SQL prototypes use disposable schemas and remain non-production.
- Existing full-chain `tests/commission-reserve-terminal-states.test.ts` already applies every numbered migration. Added a focused migration-tail regression that asserts the three 0227 trigger names and their SQL predicates/messages are installed. Code/test commit `a531863ec1f39a0750eb31b5f47a39a25d675166` passed CircleCI on exact SHA.
- This closes only the trigger-installation evidence gap for 0227. It does not close source-family reversal readiness, actor authorization, source-time currency provenance, paired Association compensation, child-evidence compensation, destination conservation, exact replay/readback, or hosted D1 concurrency.

### Current source-family disposition

| Source family | Current disposition | Next required evidence |
|---|---|---|
| Referral reserve | Prototype only; production terminal reversal remains blocked | Exact reserve gross/net/pending source contract, owner-approved liability destination, authenticated requester/approver/executor, currency release provenance, source-scoped append-only compensation and atomic Worker/D1 readback |
| Referral Tree | Status-only cancellation/reversal blocked by 0160/0179; 0072/0079 claim reversal is a separate TAHAWY-choice compensation | Aggregate reward plus every path-contribution child, settlement ancestry, reserve reclassification/destination and beneficiary conservation in one source-specific contract |
| Transaction Referral | Terminal reversal blocked by 0156/0179 | Aggregate beneficiary amount plus exact route-role child set, fulfilled order snapshot, reserve/destination conservation; no per-hop amount inference |
| Association minor-unit + TAHAWY | Paired reversal blocked by 0039/0157; 0227 explicitly blocks reversed TAHAWY insert | Paired minor-unit and TAHAWY source/claim/accrual projections, exact product eligibility and pool conservation in one atomic compensation contract |
| TAHAWY component accruals | Held/non-payable and reversal insert/update blocked by 0156/0227 | Dependent projection mapping to source entitlement and TAHAWY surplus/destination; never reverse a component independently |
| TAHAWY aggregation claim | Legacy exact full-reversal path only for allowed claim source families; test-only partial bridge is not production | Preserve 0072/0079 mutual exclusion and source provenance; separate claim-choice compensation from underlying source reversal |
| Budget Surplus (both denominations) | Immutable destination ledgers, not generic source entitlements | Source-specific linked correction/destination protocol; keep live minor units and TAHAWY separate |

**No production writer or migration is authorized by this refresh.** Owner-approved role policy and referral reserve exception-liability destination remain policy-level approvals only; they do not override the technical gates above.
### Transaction Referral 0179 behavior regression — 2026-11-21

Added a full-chain SQLite regression that temporarily removes only the overlapping 0156 Transaction Referral terminal guards in a disposable database, then exercises the independent 0179 direct-terminal-insert and first held-to-reversed transition guards. The rejected insert leaves no row and the held source remains unchanged. Exact code/test SHA `3a04ef65f5fe55ad8af4a5e46fbaab78973e6496` passed CircleCI. This confirms the 0179 source-family guard behavior; it does not add a compensation writer or close the multi-row route-role/reward/reserve contract.