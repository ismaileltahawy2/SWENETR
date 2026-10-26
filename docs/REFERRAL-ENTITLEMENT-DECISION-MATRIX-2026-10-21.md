# Referral entitlement decision matrix — 2026-10-21

Status: implementation contract for review and testing; not a payout authorization.

## Non-negotiable invariants

- Signup referral attribution is not, by itself, a sale-level earning.
- The platform commission is calculated once at 1% of eligible gross sale value.
- The existing referral bucket is 40% of that commission. Never create another 40% bucket or charge the sale twice.
- Eligibility must be independently evidenced for each mechanism. A referral code, account role, or arithmetic helper is not sufficient evidence.
- Unresolved claims remain held for review. Move value to budget surplus only when the approved rules establish that no party is entitled to it.
- No payout is enabled by this document. No self-referral rule is assumed; it remains an explicit owner decision.

## Required per-order evidence

Each mechanism must eventually persist an immutable decision record linked to the order and commission allocation, containing at minimum:

- order/allocation identity and currency/minor-unit amount;
- mechanism identifier (generation tree or merchant reroute);
- qualifying parties and their roles at decision time;
- source evidence and its stable reference;
- qualification result and a machine-readable reason;
- versioned rule identifier and decision timestamp;
- idempotency key and reversal linkage, where applicable.

Evidence for one mechanism must not automatically qualify the other.

## Decision matrix

| Generation-tree evidence | Merchant-reroute evidence | Required disposition |
|---|---|---|
| Qualifies | Qualifies | Split the existing referral bucket equally between both mechanisms. Any indivisible minor unit follows the documented deterministic rounding rule; total must remain exactly equal to the referral bucket. |
| Qualifies | Does not qualify conclusively | Award the full existing referral bucket to the generation-tree mechanism. |
| Does not qualify conclusively | Qualifies | Award the full existing referral bucket to merchant reroute. |
| Does not qualify | Does not qualify | If both non-entitlements are conclusively established under the approved rules, send the unearned referral bucket to budget surplus. If either result is uncertain, hold it for review. |
| Evidence missing, conflicting, or stale | Any result | Treat the affected mechanism as unresolved; do not pay it or silently reassign its share. |

## Lifecycle requirements

1. **Accepted to fulfilled:** Create one commission allocation and one set of per-mechanism decisions atomically with the terminal order transition. Enforce uniqueness at the database boundary.
2. **Retry:** Repeating fulfillment must not duplicate allocation, evidence, reserve, reward, surplus entry, or order event.
3. **Cancellation before fulfillment:** No commission allocation, referral reserve, or referral surplus entry is created; inventory is restored once.
4. **Return/refund/dispute after fulfillment:** A separately approved reversal workflow must reverse each original ledger fact at most once and preserve beneficiary/currency linkage. The current full-reversal guard is not a complete refund lifecycle.
5. **Rounding:** Every minor unit must be accounted for. A rounding difference is not a new commission and must not be described as unallocated money if it was assigned to one side.
6. **Audit:** Each status change and human review must have immutable evidence. Adjustments remain disabled until a governed adjustment workflow exists.

## Acceptance tests before integration can be called complete

- Valid evidence for both mechanisms: split the one 40% bucket; prove all platform buckets still sum to exactly 1% commission.
- Only generation-tree qualifies and merchant reroute is conclusively ineligible: award the full existing referral bucket to generation-tree.
- Only merchant reroute qualifies and generation-tree is conclusively ineligible: award the full existing referral bucket to merchant reroute.
- Either mechanism unresolved: hold the entire referral bucket until the decision is resolved.
- Neither qualifies conclusively: referral bucket sent to surplus exactly once.
- Neither qualifies conclusively only after review; missing or contradictory evidence remains held.
- Repeated evaluation and concurrent fulfillment: one allocation and one mechanism decision per idempotency key.
- Cancellation, post-fulfillment return/refund, reversal retry, and beneficiary mismatch: no duplicate or cross-beneficiary ledger effects.
- Signup attribution from a customer, merchant, or supplier does not change the referred account role and creates no earning without a qualifying completed sale.
- Self-referral scenarios remain blocked from automatic settlement until the owner explicitly approves a policy.

## Current implementation boundary

The current code includes integer-minor-unit 1% calculation, 50/40/10 conservation, a dual-mechanism split arithmetic helper, and a pure decision helper that awards the full bucket to the sole qualifying mechanism only when the other is conclusively ineligible; unresolved evidence holds the whole bucket. Unit tests cover the approved decision matrix and minor-unit conservation. Migrations 0014–0016 create an immutable `referral_entitlement_decisions` table and add database guards for evidence and amount boundaries, immutable history, sequential revisions, and nonblank audit reason/rule/idempotency metadata. Schema tests cover the new revision and metadata constraints. These schema tests are distinct from a fresh CI result, which must be checked for each new commit. However, the fulfillment path does not yet write independently evidenced decisions to this table or settle resulting amounts into the beneficiary ledger. Fulfillment therefore remains conservative: referral claims stay held until the two mechanism-specific decisions are wired to trusted evidence. The schema records decisions but does not authorize payouts. The full lifecycle above is not complete. This contract is a test/implementation checklist, not a statement that those gaps are closed.
