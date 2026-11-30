> **HISTORICAL V2 COMPATIBILITY DESIGN — NOT CURRENT POLICY AUTHORITY (2026-11-27).** This design is retained for interpretation/replay of versioned historical V2 components only. New referral allocations must use the independent V4 vertical/horizontal model; no cross-mechanism transfer is permitted. Current policy: [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md).

# V2 Held Referral Component — Evidence Resolution Design Gate

**Status:** Design only. No schema migration, resolver, release writer, payout, or production behavior is authorized by this document.

**Decision anchor:** 2026-11-19 owner approval. An otherwise valid sale may fulfill while vertical ancestry is unverified. The full vertical component remains held; it is not absent, is not sent to Budget Surplus, and is never transferred to the horizontal component. Horizontal settlement remains independent.

## 1. Current implemented boundary

The V2 materializer now persists an immutable `commission_referral_held_components` row for the vertical component when ancestry is unverified. The writer inserts the hold and independently attributable horizontal destinations in one D1 batch. The exact read-back verifier checks the committed settlement header, held component, reclassifications, rewards, and surplus rows. The read-only owner audit reconciles the full referral reserve against reclassified and held amounts.

The current reconciliation contract requires:
- the source referral reserve to remain `reserved` and equal the immutable aggregate referral pool;
- vertical reclassifications plus held vertical components to equal the immutable vertical component;
- horizontal reclassifications to equal the immutable horizontal component;
- the aggregate of all reclassified and held components to equal the reserve exactly;
- reward rows to remain `held`.

There is no implemented evidence-resolution workflow. A held row is currently a terminally held fact for the existing writer/audit contract, not an instruction to release funds.

## 2. Critical evidence rule

A later resolution must prove the referral relationship **as it existed at the original order/fulfillment boundary**. It must not rebuild ancestry from the current live referral tree: accounts can change, links can be rejected/reversed, and later edges cannot prove historical attribution.

Acceptable evidence must be authoritative, immutable, order-bound, time-bound, role-bound, and cryptographically tied to the original held component and fulfillment-time snapshot. A current tree query, user-supplied IDs, referral code, text claim, or a hash without retrievable source evidence is insufficient.

If contemporaneous historical proof cannot be obtained, the component remains held. It must not be silently treated as verified absence, expired, forfeited, transferred to the horizontal pool, or moved to Budget Surplus.

## 3. Resolution outcomes

Only two outcomes may be considered after a complete evidence review:

1. **Verified present:** resolve the held vertical component into the beneficiaries proven by the historical path, using the exact tree weighting rule version and currency/precision snapshot captured for the original order. The final executing account is excluded wherever the approved tree policy requires it. Remainder allocation must be deterministic and conserve every minor unit.
2. **Verified absent:** resolve the held vertical component to the permitted referral Budget Surplus destination only when authoritative evidence proves that no eligible vertical path existed at fulfillment. This is not equivalent to missing, incomplete, unavailable, or contradictory evidence.

Any other result — incomplete, conflicting, tampered, temporally unbound, duplicate, revoked, or unverifiable — leaves the full amount held and creates no destination.

## 4. Append-only resolution model

Do not update or delete the original held-component row. Add a separate resolution aggregate and line ledger in a future migration:

- Resolution header: stable ID, source held-component ID, settlement/allocation/order/reserve IDs, outcome, evidence manifest digest, evidence-policy version, original referral tree rule version, currency/precision snapshot, idempotency key, actor/reviewer IDs, timestamps, and committed state.
- Resolution evidence rows: immutable source locator/type, captured-at and effective-at timestamps, subject/role, evidence digest, verification result, and reviewer/audit reference. Store enough source identity to retrieve the underlying authoritative proof; a digest alone is not proof.
- Resolution destination lines: source held-component ID, destination kind (tree reward or referral Budget Surplus), destination ID, amount, currency, and deterministic line idempotency key.

Required database guards:
- one committed resolution per held-component ID; a preparing/failed attempt must not consume or unlock the hold;
- every line must reference the exact source held component and match its allocation, order, reserve, currency, component, and amount bounds;
- sum of committed resolution lines cannot exceed the source held amount;
- verified-present may create only tree-reward destinations; verified-absent may create only the approved referral Budget Surplus destination;
- no horizontal reward, horizontal surplus, project share, Association share, TAHAWY pool, or unrelated allocation may be a destination;
- all rows are append-only; correction requires a separate compensating record and a new audited decision, never mutation/deletion;
- settlement, evidence, destination rows, and commit marker are written in one atomic batch with conditional guards and exact read-back.

## 5. Conservation equation and audit behavior

The existing audit currently treats the entire held-component amount as outstanding. Once resolutions exist, the audit must distinguish original held amount from its unresolved balance.

For each held component:

`originalHeld = unresolvedHeld + sum(committedResolutionDestinations)`

For the allocation:

`referralReserve = existingVerticalReclassifications + existingHorizontalReclassifications + unresolvedVerticalHeld + committedVerticalResolutionDestinations`

The vertical total must still equal the immutable vertical share; the horizontal total must still equal the immutable horizontal share. The aggregate must equal the original referral reserve exactly. Do not count both the original held row and its resolved destination as active balances. Preserve the original held row as historical evidence, but report its outstanding balance as zero after a fully committed resolution.

The read-only owner audit must expose, separately:
- original held amount;
- resolved-to-tree amount;
- resolved-to-referral-surplus amount;
- unresolved held balance;
- evidence outcome and evidence manifest digest;
- resolution ID and commit timestamp;
- aggregate and component conservation results.

A mismatch, missing destination, duplicate line, unexpected extra row, or non-exact read-back returns an audit failure; it must never be normalized or repaired silently.

## 6. Idempotency, concurrency, and rollback

The idempotency key must bind the held-component ID, evidence manifest digest, outcome, policy version, and canonical destination plan. Reusing the key with different evidence or a different destination plan must reject. Replaying the same committed request must return the exact prior resolution after read-back.

The database, not a preflight-only application read, must enforce the one-resolution and amount-ceiling invariants. Competing owner requests must not resolve the same hold twice or allocate more than its amount. A batch failure, zero-row conditional write, failed audit insert, lost acknowledgement, or partial destination write must leave the hold unresolved and all prior ledger facts unchanged. Lost acknowledgements may return success only after exact committed read-back of the full header, evidence set, and destination set.

## 7. Required adversarial test matrix

Before implementation acceptance, author and execute tests for:
- verified-present one-beneficiary, multi-beneficiary, odd-minor-unit, and zero-share paths;
- verified-absent with exact Budget Surplus reason and amount;
- missing evidence, current-tree-only evidence, future-dated evidence, wrong role, wrong order, wrong allocation, wrong reserve, wrong currency/precision, and mismatched fulfillment timestamp;
- evidence digest mismatch, canonicalization mismatch, duplicate evidence IDs, contradictory sources, revoked/reversed edges, and tampered destination snapshots;
- a second resolution for the same held component, same idempotency key with changed evidence, and changed destination plan;
- two independent owner requests racing to resolve one held component;
- destination insert failure, evidence insert failure, commit-marker failure, zero-row guard, and commit-then-throw lost acknowledgement;
- attempted vertical-to-horizontal transfer, project/Association/TAHAWY destination, over-allocation, and mixed-currency aggregation;
- populated upgrade from existing 0252 rows and complete ordered migration chain;
- independent-client hosted D1 contention and rollback, not only same-process SQLite tests.

## 8. Implementation order and release gates

1. Inspect migration 0252 and all current trigger/view definitions at the exact branch HEAD; document their actual SQL contracts before designing additive migration 0253.
2. Add pure resolution-plan and conservation functions with unit tests; no database writes.
3. Add migration 0253 append-only resolution/evidence/destination tables and database guards, with populated-upgrade and rollback tests.
4. Add the owner-only resolver using only historical evidence sources; no client-selected beneficiary or amount.
5. Extend exact read-back and the read-only owner audit to report unresolved and resolved balances separately.
6. Run the full ordered migration chain, Bun tests, typecheck, lint, Worker build, and hosted independent-client D1 contention tests. Record exact commit and CI evidence.
7. Keep all payout, reserve release, live-currency movement, SWENETR issuance, production migration, merge, and deployment gates closed until separately authorized and reviewed.

## 9. Explicit non-goals

This design does not authorize payout, reserve status transition, beneficiary wallet credit, currency conversion, TAHAWY issuance, horizontal reallocation, automatic expiry/forfeiture, or production activation. It does not change the 2.5% gross-sale commission or the approved 50/20/20/10 allocation. It does not supersede the official project foundation date of 2026-10-01.
