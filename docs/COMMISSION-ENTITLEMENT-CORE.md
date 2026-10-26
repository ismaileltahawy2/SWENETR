# SWENETR Commission Policy — Owner Approved
Effective: 2026-10-26

This is a fixed financial policy. No code, agent, migration, test, or automated process may change the split without the owner's personal and direct authorization.

## Fixed split of total commission
- 50% SWENETR project — sacred and fixed; only the owner may personally and directly authorize a new split.
- 20% referral-code registration/login tree.
- 20% transaction referral/reroute, divided equally among verified entitled distinct merchants.
- 10% Merchant Association, divided equally among eligible distinct merchants matching the verified product description/identity, regardless of their number.

The two referral mechanisms are separate components and ledgers. They must not be combined into a discretionary 40% pool or paid twice.

## Referral tree
For each qualifying transaction, referral-code attribution must be verified. In the ancestry chain, each parent is entitled to half of the child account's referral-tree entitlement, recursively up the verified tree. Store the ancestry snapshot and each participant's individual amount, depth, evidence, state and rule version. Prevent cycles, self-referrals, duplicate ancestry and duplicate payouts. The whole tree must reconcile to the 20% tree component. Ambiguous attribution is reserved for review; only confirmed unearned amounts go to the separate Budget Surplus ledger.

## Transaction referral
The transaction-referral component is 20% of total commission, divided equally among verified distinct merchants entitled to the qualifying completed sale/reroute. Deduplicate merchants and exclude self-purchases, duplicate claims, cancelled/returned/reversed orders and fraud. Record indivisible remainders explicitly; never change the project's 50%.

## Association
The Association component is 10% of total commission, divided equally among distinct eligible merchants matching the verified product identity/description. Exclude the seller and duplicate listings for the same merchant. Ambiguous matches remain in review reserve. A confirmed absence of eligible merchants routes the unearned amount to Budget Surplus. Record indivisible minor-unit remainders explicitly.

## TAHAWY arithmetic
TAHAWY precision must be active in the project calculator and every sale-derived commission calculation:
- 100,000,000 TAHAWY equals one smallest currency unit.
- TAHAWY are internal precision units, not independently spendable.
- Accumulate fractional amounts exactly and settle to the smallest currency unit only when a whole unit is reached.
- Avoid intermediate rounding loss. Persist currency precision, rate snapshot/version, calculation version, TAHAWY remainder, and settlement/rounding events for audit.
- Use exact integer arithmetic and range checks; never guess missing exchange rates.

## Budget Surplus privacy and access control
- Every confirmed unearned TAHAWY/minor-unit amount is routed directly to the separate Budget Surplus ledger with a distinct, auditable reason and idempotency key.
- Budget Surplus is not a normal operating budget, merchant balance, referral pool, or Association pool. It must never be silently reassigned to another component.
- The surplus ledger and its balances/details are visible only to the project owner through the private developer interface. Merchants, customers, referral participants, Association participants, ordinary administrators, and AI agents must not be able to read it.
- Enforce this restriction server-side on every read and export; hiding a UI element is not authorization. Deny access by default and test unauthorized roles and direct API calls.
- Review-pending or ambiguous entitlements remain in a protected review reserve until evidence resolves them; they must not be booked as confirmed surplus prematurely.

## Accounting invariants
1. Component targets remain 50/20/20/10.
2. Each sale has one idempotent allocation snapshot.
3. All individual payments, reserves, and approved surplus/remainder entries reconcile exactly to the total commission.
4. Funds cannot move between components.
5. Uncertain entitlement stays protected in review reserve; confirmed non-entitlement goes to Budget Surplus.
6. Retries, returns, reversals and repeated fulfillment cannot duplicate or erase entitlements.
7. Do not enable real-money payouts until migrations, authorization, legal/policy review, and reconciliation tests pass.

## Mandatory acceptance tests
- A 1,000 EGP qualifying sale with 10 EGP commission allocates 5 EGP project, 2 EGP tree, 2 EGP transaction referral and 1 EGP Association.
- Multi-level tree tests verify every parent receives half the child entitlement and the tree sums exactly to its 20% component.
- Transaction-referral tests prove equal distribution among eligible distinct merchants.
- Association tests prove equal distribution among merchants sharing verified product identity for any merchant count.
- Missing/unverified codes, ambiguous attribution, confirmed no-entitlement, odd minor units, duplicate listings and idempotent retries are covered.
- TAHAWY accumulation tests prove that many fractional accruals settle without losing or creating value.
- Budget Surplus tests prove direct routing of confirmed unearned amounts, immutable audit reasons, idempotency, and owner-only access through the developer interface, including rejection of direct API access by every other role.


## Implementation status — 2026-10-26 (do not interpret as completed payouts)

Implemented in source:
- Pure fixed-split helper calculateFixedCommissionComponents for 50/20/20/10 with deterministic largest-remainder conservation and tests.
- Exact TAHAWY arithmetic helper using bigint, with fraction-preserving settlement helper and arithmetic tests.
- Additive migrations 0064–0067 for v2 component snapshots, referral-tree and transaction-referral reward ledgers, generated referral codes, ancestry edges, version-aware database split validation, per-component caps, and fail-closed payout-state guards.
- Local D1 smoke checks now assert the new commission columns, tables, split guard, referral component caps and payout gates.
- Budget Surplus owner-only server endpoint and private developer ledger screen; owner identity is configured separately and access fails closed if unset.

Not yet complete:
- placeOrder/fulfillment still calls the legacy 50/40/10 allocator. The new v2 helper and schema are not yet the active end-to-end transaction path.
- The order's existing referral_code is currently only text and is not verified registration ancestry or proof of a merchant-to-merchant reroute. Never infer one mechanism from the other.
- Referral-tree ancestry verification, reroute evidence, component-by-component dispositions, full TAHAWY accrual/settlement and reconciliation are not yet wired end-to-end.
- The private surplus screen reads the existing minor-unit surplus ledger; it is not yet a complete TAHAWY accrual ledger.
- No commission payout may be enabled until these gaps have implementation tests and reconciliation proof.

Last recorded CircleCI verification for commit abc97582af09420197db718c59fd7aba35ac0fea succeeded. That verifies the repository's configured CI checks at that commit, not the unfinished end-to-end financial workflow above.
