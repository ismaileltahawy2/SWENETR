> **DATED INVARIANT REGISTER — CURRENT POLICY RECONCILIATION (2026-11-27).** The old Section 4.4 referral-policy conflict gate, old Section 4.5 weighting ambiguity, old 20%-total-referral proposal, and buyer-pays-full wording are superseded. New invariants must follow [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md). The resolved current rules are 50% project / 10% Association / 20% independent horizontal merchant-only / 20% independent vertical; only the two vertical 10% sides may resolve a verified-absent side within the vertical pool; no horizontal↔vertical transfer; root-to-leaf weights 1:2:4:8:...; customers have no horizontal referral entitlement; both transaction parties are excluded; unverified evidence remains held; and customer/merchant partial cancellation is permitted under distinct role-specific rules. Historical conflict text below is provenance only and cannot block or redefine new writes.

# SWENETR — Cross-Domain Invariants and State-Machine Catalogue
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Source:** Current source inspection plus dated owner-policy documents.  
**Status:** Architecture catalogue / acceptance baseline. This is not an activation authorization or a claim that every path is end-to-end accepted.

## 1. Invariant hierarchy

## 0A. Source and runtime scope

This invariant catalogue is based on the GitHub development branch and owner policy decisions. It describes the target SWENETR architecture; it does not establish that the owner-designated primary Trade source implements all listed invariants. Trade's inspected checkout has a much smaller commerce surface and a separate migration lineage. See [the authoritative source parity register](./SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md). Every invariant must be tagged as policy-approved, source-implemented, tested at a named environment, or still planned/unverified before it is used as release evidence.



When layers disagree on a new-write policy, enforce this order: (1) latest explicit owner decision and its effective scope; (2) the canonical current policy baseline; (3) immutable policy/version snapshots solely for historical replay; (4) source/schema guards and tests as implementation evidence, not policy authority; (5) dated audits and historical documents for provenance only. If the baseline is ambiguous, fail closed and hold affected financial decisions.

1. Direct, latest owner decision and its explicit effective scope.
2. Immutable policy/version snapshot already persisted on an order/allocation/settlement.
3. Database constraints and server-owned domain command.
4. Current policy document reconciled to the above.
5. Pure helper or UI presentation.

A code helper, migration comment or UI label cannot override an owner policy. A later policy must not silently reinterpret historical order/ledger facts. If the controlling new-order policy is ambiguous, fail closed and hold affected financial decisions for review.

## 2. Global cross-domain invariants

### 2.1 Identity and authority
- Actor identity is derived from authenticated server context, not caller-selected IDs, route visibility, agent name or UI role.
- Every read/write is scoped to the exact account, merchant, tenant, resource and capability.
- Owner authority is configured and server-verified. A reviewer must have a live, scoped grant and must be independent of the requester.
- An agent workload identity is not a human identity and cannot approve its own action.

### 2.2 Commercial facts
- Merchant-listed price, buyer commission, seller net, order gross and currency/precision are separate facts.
- New ordinary-sale commission is 2.50% of eligible gross sale value. New orders assign 1.25% to the buyer and 1.25% to the seller, separately from merchant-listed gross; neither party bears the other's share.
- The order stores immutable price, currency, payer, rate, split, policy version, tree-weighting version and idempotency identity as applicable.
- Product edits, price changes, FX display quotes or policy changes must not rewrite accepted historical orders.

### 2.3 Financial separation and conservation
- The current destination model is 50% project / 10% Merchant Association / 20% independent horizontal merchant referral / 20% independent two-sided vertical registration referral. The split is fixed absent direct owner authorization.
- Component identity is preserved from allocation through reserve, reward, hold, surplus, reversal and reconciliation.
- Project share, vertical referral, horizontal referral, Association, Budget Surplus, TAHAWY aggregation and any future SWENETR backing/fee records are separate ledgers.
- Cash minor-unit reserves and TAHAWY precision holds are separate financial instruments. A TAHAWY hold is not a cash reserve, payout, FX event or wallet credit.
- For every allocation: sum(component amounts) = total commission amount, including explicitly recorded remainder/held dispositions. No floating-point accounting.
- Only confirmed absence of eligible beneficiaries may route an unearned amount to Budget Surplus. Invalid/incomplete evidence is not absence; it remains held/reviewable.
- A settlement/hold/preview/approval record is not proof of a payout or live-currency movement.

### 2.4 Retry, concurrency and evidence
- Every material write has stable idempotency identity and an explicit terminal-state policy.
- Ambiguous external acknowledgement requires authoritative readback/reconciliation, not blind retry.
- Immutable source snapshots and append-only audit evidence are retained; corrections use linked compensating entries.
- Local SQLite, local Worker/D1, CI, hosted D1 and production acceptance are separate evidence classes.

## 3. Commerce state machines

### 3.1 Order lifecycle — directly verified in migration 0010

```text
pending  -> accepted -> fulfilled
   |           |
   v           v
cancelled   cancelled

fulfilled and cancelled are terminal.
```

Database transition guard permits only:
- `pending → accepted`
- `pending → cancelled`
- `accepted → fulfilled`
- `accepted → cancelled`

Same-state updates may occur for unrelated fields, but a terminal order status cannot be reopened by this transition guard. A future refund/return/dispute process must be a separate, explicit state machine and must not reopen the original fulfilled order.

### 3.2 Inventory and stock claim

- Order creation and stock reservation must be atomic at the owning commerce command boundary.
- Concurrent final-unit orders must not oversell stock.
- Cancellation restores reserved stock exactly once and writes one attributable event.
- Fulfillment consumes the exact order snapshot and is idempotent under retries.
- Stockout detection is a route-context input; it is not itself a referral reward or financial posting.

**Acceptance required:** concurrent final-unit checkout, cancellation/fulfillment race, rollback injection, replay, and persisted readback in the Worker/D1 harness; hosted D1 remains a separate gate.

### 3.3 Stockout route journey

- A route is a durable, ordered journey between merchants for the exact canonical product.
- The route record is routing evidence only; migration 0108 explicitly says it does not create financial entitlements.
- Route participant, origin, receiving merchant/product, canonical identity, order linkage, notification, restock and terminal hide evidence must remain linked.
- The snapshot helper permits one to four hops (origin plus up to three reroutes); the current owner eligibility decision limits each merchant/product/stockout episode to three further horizontal entitlements, with verified restock starting a new episode.
- The final executing merchant is excluded from horizontal referral reward. Customer is not a horizontal merchant-referral beneficiary.
- A route must not be changed by the original merchant after the system/customer has committed to the next hop except through an explicit, audited correction contract.

**Open:** complete route-to-order-to-referral writer and customer-consent UI acceptance must be traced end-to-end.

## 4. Commission and entitlement state machines

### 4.1 Commission calculation
- Rate: 250 basis points (2.50%) of eligible gross sale value.
- Arithmetic: integer minor units and deterministic rounding.
- Allocation: 50% project / 10% Association / 20% horizontal / 20% vertical, with exact conservation and no cross-mechanism transfers.
- Buyer fee is separately snapshotted; merchant-listed gross is not silently modified.
- Allocation policy version and per-order facts are immutable.

### 4.2 Reserve lifecycle
- Reserve identity, source allocation, amount, currency, component/bucket and audit linkage are immutable.
- Migration 0014 directly verifies that `released` and `reversed` are terminal statuses and cannot be reopened or rewritten.
- Any release/reversal must use a separately authorized workflow with exact source/destination, idempotency, audit and conservation; no direct status mutation is authorized by the terminal-state guard.
- Referral reserve reclassification requires a predeclared exact held destination; migration 0246 replaces the insert guard to enforce this.

**Open:** publish one canonical state diagram across legacy commission reserve, referral reserve reclassification, V3 settlement and line-level compensation. Do not assume their status enums are interchangeable.

### 4.3 Association
- Eligibility is based on exact canonical product identity/specification and at least three qualifying fulfilled sales of the same product.
- Exclude the seller and duplicate merchant listings.
- Equal distribution applies only to distinct eligible merchants.
- Ineligible/ambiguous product matches are held; do not use approximate similarity as proof.
- Indivisible remainder is explicitly accounted under the approved rule; the current pure helper returns an undistributed remainder and does not itself write Budget Surplus.

**Open:** trace all Association writers, remainder handling, reversal and merchant-facing visibility to one persisted acceptance matrix.

### 4.4 Referral model — historical policy-conflict record (resolved 2026-11-27)

This subsection records the policy conflict as it appeared in the 2026-11-17 snapshot. It is resolved for new policy by SWENETR-CANONICAL-POLICY-BASELINE-20261127.md. The 2026-11-17 addendum is archived and is not current authority.

- New registration-tree weighting direction is toward larger shares for descendants nearer the executor; the explicitly recorded three-position ratio is **1:2:4**. The four-ancestor example A/B/C/D does not have an unambiguously recorded numeric fourth weight, so do not assume 1:2:4:8. **Current implementation mismatch:** new order creation persists V2 (4:2:1); V1's 1:2:4 geometric implementation is not yet confirmed for the four-ancestor example. Preserve historical versions and add a distinct explicit rule version only after the complete four-ancestor schedule is confirmed.
- Horizontal transaction referral is merchant-only. Eligible prior merchants split equally; the final executing merchant and customers are excluded.
- Latest owner direction describes one **20% total referral pool** split into a 10% customer-side path and 10% merchant-side path, with the available path receiving 20% when the other path is absent. Customers do not earn for links/product suggestions. The qualifying basis for the customer-side 10% remains undefined. Current V3 code still accepts a `vertical_customer` beneficiary; keep this path blocked pending owner definition.
- The older source model records 20% vertical + 20% horizontal. The complete 100% new-order component schedule is therefore not yet reconciled: the unmatched 20 percentage points must not be silently discarded or reassigned.

**Blocked:** new financial allocation changes, V3 subpath activation, reserve settlement, payout, or policy migration until the full component arithmetic and customer-side qualifying event are reconciled. Historical policy snapshots remain immutable.

## 5. TAHAWY and future wallet boundaries

- TAHAWY is exact integer precision tied to its source currency and minor-unit context. Unlike currencies must not be summed.
- TAHAWY accruals, account aggregation claims, cash reserves, TAHAWY holds, Budget Surplus and any future SWENETR backing are distinct.
- Migration 0072 creates an append-only aggregation book and explicitly does not issue SWENETR or move live currency.
- V3 TAHAWY hold transitions from `preparing` to `held` only after exact source lines are present; the hold is not payout/conversion/FX and is separate from `commission_reserves`.
- Claim/reversal must bind exact source entitlement, beneficiary, amount, original currency/precision, order and idempotency key. Source identity is not reopened by compensation.
- The latest controlling wallet specification says SWENETR denomination remains unresolved and no issuance, conversion, redemption, cash settlement or market trading is active. Historical 100,000,000-per-SWENETR arithmetic is planning-only, not an operational denomination.
- FX is presentation-only for an explicitly selected indicative product price; stale/missing/unsupported quote falls back to original merchant price. FX must not affect commission, TAHAWY, wallet or settlement facts.

## 6. Agent mission/task/effect state machines

### 6.1 Mission lifecycle — directly verified in source

States:
`draft`, `planned`, `authorized`, `running`, `succeeded`, `partially_succeeded`, `failed`, `cancelled`, `needs_human_review`.

Key transitions/evidence:
- `draft → planned` requires validated plan.
- `planned → authorized` requires validated plan and allow policy, or valid approval where policy requires it.
- `authorized → running` requires dispatch and policy revalidation.
- `running → succeeded/partially_succeeded/failed` requires all tasks terminal and an exact task-count/evidence match.
- `running → cancelled` requires a cancellation request and all tasks terminal.
- `needs_human_review → authorized/failed/cancelled` requires review resolution and the relevant policy/task evidence.
- `succeeded`, `partially_succeeded`, `failed`, `cancelled` are terminal.

### 6.2 Task execution lifecycle — directly verified in source

States:
`queued`, `policy_checked`, `dispatched`, `claimed`, `running`, `succeeded`, `failed`, `denied`, `expired`, `cancelled`, `abstained`, `needs_human_review`.

Key transition gates:
- policy evaluation precedes dispatch;
- capability is revalidated before dispatch;
- claim binds exact dispatch and workload identity;
- a valid live lease is required;
- execution-start evidence must be persisted before an effect;
- successful result requires validation;
- failure/abstention/review require explicit records;
- cancellation/failure after uncertain effects requires reconciliation;
- terminal states cannot be reopened.

### 6.3 Effect and reconciliation boundary

Conceptual lifecycle:
`prepared → approval/policy revalidation → execution-started → executed/unknown → independently verified → reconciled/closed`.

This is a control-plane sequence, not one interchangeable status enum. Effect intent preparation is inert; the agent runtime must revalidate lease, task, policy, capability, approval, payload hash and expiry immediately before execution. An ambiguous outcome must be read back and reconciled; no blind retry.

The current schema constraint `agent_effect_execution_attempts.effect_id UNIQUE` means only one persisted attempt row per effect. Do not design multi-attempt retries until a separate versioned schema/idempotency decision resolves this limit.

### 6.4 Secret quarantine and cleanup leases

- Quarantine state is pending/recovered; recovery must be tied to a confirmed external delete and an atomic status/audit transition.
- Cleanup leases reduce overlapping work but do not guarantee exactly-once external deletion. External delete must be idempotent.
- Lease expiry/replacement fences stale recovery and failure-metadata writes. D1 clock is authoritative for lease claim/expiry predicates.
- Production scheduler remains disabled pending timeout/renewal design, hosted D1 evidence and non-production provider rehearsal.

## 7. Cross-context event/command invariants

| Event/command | Authoritative owner | Required invariant |
|---|---|---|
| `OrderPlaced` | Order context | Atomic stock claim + immutable order and commission/payer snapshot + idempotency identity |
| `OrderFulfilled` | Fulfillment/order context | One confirmed terminal sale fact; downstream finance consumes exact persisted order snapshot |
| `StockoutDetected` | Inventory context | Evidence of exhausted stock; no automatic financial entitlement |
| `RouteHopAccepted` | Route context | Exact ordered merchant/product hop, consent/notification and reroute limit |
| `CommissionAllocated` | Commission context | 2.5% basis and 50/20/20/10 components conserve exactly; policy versions immutable |
| `ReferralEntitlementPrepared` | Referral finance context | Verified ancestry/route snapshot; correct weighting version; no duplicate beneficiary or cross-pool transfer |
| `AssociationEntitlementPrepared` | Association context | Exact product identity, qualifying fulfilled sales, seller exclusion and remainder evidence |
| `TAHAWYClaimRecorded` | TAHAWY context | Exact source claim consumed once; currency context preserved; no wallet/payout implication |
| `CompensationExecuted` | Finance/TAHAWY context | Exact source-line reversal and return legs; requester/approver separation; atomic or recoverable journal |
| `AgentEffectExecuted` | Domain command owns business fact; agent owns attempt evidence | Domain writer and agent audit correlate; neither substitutes for the other |

These are domain event contracts. A durable outbox/event bus is not assumed to exist. Use same-D1 atomic batches where sufficient; introduce an outbox only for a concrete cross-system delivery/recovery requirement.

## 8. Required acceptance matrix before release

| Area | Minimum positive evidence | Minimum negative/failure evidence | Environment gate |
|---|---|---|---|
| Identity/tenant | Valid principal reads/writes own scope | Cross-account/merchant/tenant access denied | Worker/RPC + CI; production security review separate |
| Orders/stock | Order and stock claim atomic | Final-unit race, cancellation race, duplicate replay, rollback | Local Worker/D1, then hosted D1 |
| Commission | Exact 2.5%, 50/20/20/10 conservation | Overflow, malformed snapshot, wrong payer, wrong policy version, replay | Pure + SQLite + Worker/D1; finance/legal review separate |
| Referral | Verified exact ancestry/route and versioned allocation | Unknown/missing evidence, cycles, duplicates, wrong weighting, cross-pool reallocation | Populated migration + Worker/D1; owner policy reconciliation first |
| Association | Exact product and three fulfilled-sale eligibility | Approximate match, seller/duplicate listing, restock/eligibility race, remainder | Populated SQLite/Worker; full route/UI trace |
| TAHAWY | Exact source/hold/claim and compensation | Cross-currency sum, double claim, missing destination, partial return, wallet leakage | SQLite/Worker; legal/accounting gate |
| Agent | Scoped task, approval, lease, effect evidence and verification | Stale grant/lease, self-approval, ambiguous outcome, failed audit, tenant mismatch | CI + local Worker/D1; provider rehearsal/hosted D1 separate |
| Notifications | Scoped notification and read acknowledgement | Cross-user read, stockout audit reclassification, duplicate delivery | Local D1; channel delivery test if provider added |
| Release | Reproducible build and all journey gates | Missing config/secret, rollback failure, unresolved critical risk | Staging rehearsal + explicit owner release authorization |

## 9. Owner decision gates

1. Confirm the exact numeric weighting for the four-ancestor A/B/C/D chain. The directional preference and three-position 1:2:4 order are recorded; do not assume a fourth weight. Historical rows remain versioned and immutable.
2. Confirm the total referral pool/subpath model: 20% total (10% + 10%) or the repository's two independent 20% mechanisms (vertical + horizontal), including the horizontal merchant-only clarification.
3. Confirm no further wallet/denomination changes before any future SWENETR issuance/settlement design. Current implementation remains disabled.
4. Any later change to commission split, buyer payer, reserve release, payout, public exposure or production deployment requires separate explicit owner authorization.

**No production state, financial balance, migration, payout, public release or external provider effect was changed or activated by this catalogue.**




## 0B. Canonical invariant amendments — 2026-11-27

This addendum controls over any older dated conflict, open-decision or acceptance text in this snapshot. Apply it with [the canonical policy baseline](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [policy-to-architecture traceability](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261127.md).

1. **Referral policy is resolved:** destination components are 50% project / 10% Association / 20% horizontal merchant-only / 20% vertical registration. Horizontal and vertical pools never transfer value to one another. Verified absence routes only the affected mechanism's unearned amount to Budget Surplus; unverified/incomplete evidence stays held. The old subsection 4.4 conflict text and its “unmatched 20 percentage points” gate are historical only.
2. **Vertical weighting is resolved:** root-to-leaf 1:2:4:8:... for new verified ancestry; 4:2:1 is historical only. The prior statement that the fourth weight is undefined is superseded.
3. **Payer rule is shared:** buyer 1.25% and seller 1.25% of the 2.50% gross-sale commission, each independently snapshotted. Do not use buyer-pays-full behavior for new orders.
4. **Horizontal referral is merchant-only:** customers earn no horizontal commission for links or product suggestions. Customer-side vertical attribution uses the buyer's verified registration ancestry, excluding the buyer principal.
5. **Partial cancellation is permitted to both customer and merchant under distinct role permissions.** Every cancellation is an append-only delta; preserve original order/commission snapshots; atomically and idempotently update remaining quantity, stock, commission effect and cancellation evidence. The older customer-read-only text is historical and must not constrain the approved target journey. Runtime completeness remains subject to exact tests.
6. **TAHAWY** is 100,000,000 units per smallest live-currency unit, exact precision within its original currency context; it is not directly spendable, a separate currency or a parallel commission book. No live↔SWENETR conversion or mining is active.
7. These resolutions do not authorize settlement, payout, production D1 activation or deployment. Pending, held, funded, settled and reversed remain distinct states.

Update the acceptance matrix and state diagrams against these resolved invariants; do not reopen owner decisions by quoting the dated 2026-11-17 conflict inventory.
