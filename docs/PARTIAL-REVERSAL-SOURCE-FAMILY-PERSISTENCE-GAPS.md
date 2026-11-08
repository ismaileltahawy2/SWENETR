# Partial Reversal — Source-Family Persistence and Authorization Gaps

Date: 2026-11-08  
Branch: `feat/partial-reversal-on-referral-settlement-stack-20261104`  
Audited head: `ce1ecd0291680c5056396f8662b740b5a708e372`  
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
