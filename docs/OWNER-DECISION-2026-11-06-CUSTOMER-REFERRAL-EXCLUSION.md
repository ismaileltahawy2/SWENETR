# Owner decision — customer referral exclusion

**Decision date:** 2026-11-06  
**Scope:** commission attribution, vertical registration referrals, horizontal stockout routing, and referral settlement.

## Binding policy

1. A customer account participates in commerce as a buyer only. Customer participation, customer referral codes, customer registration ancestry, and customer-side horizontal activity create **no commission entitlement**.
2. Horizontal transaction referrals are merchant-only. A merchant may route a sale to another trusted merchant when its stock is exhausted, or the system may select an eligible trusted merchant to rescue the sale. The route must be recorded as an order-specific, ordered merchant path.
3. The horizontal transaction-referral pool is attributable only to distinct source/referring merchants that routed the sale onward. The final receiving/executing merchant is excluded from the horizontal reward cohort. In A→B→C, A and B share equally; C executes and receives no horizontal referral commission. The full route, including C and the terminal hop, remains immutable evidence. This 2026-11-05 owner decision supersedes the earlier interpretation that included every distinct original and receiving merchant.
4. The vertical registration-referral pool must not pay customer accounts. Only independently verified eligible merchant-side registration ancestry may receive that component. The existing fallback principle applies: if only the merchant side has eligible attribution, it receives the full vertical component; if no eligible merchant ancestry exists, the amount remains held and is classified to the appropriate owner-only Budget Surplus reason after the settlement's accounting guards pass.
5. The customer may not receive a referral commission merely for placing an order, sharing a code, participating in a route, or being the source of buyer attribution. Customer referral ancestry must be excluded from reward planning, snapshots, settlement writes, reversals, and customer-facing earnings views.
6. These rules do not change the approved 2.5% eligible gross-sale commission rate, the 50/20/20/10 component split, the buyer-pays-commission rule, or the Association component. They change only referral beneficiary eligibility and attribution.
7. All referral rewards remain held. This decision does not authorize reserve release, payout, production migration, deployment, or merge.

## Required implementation and acceptance work

- Remove customer ancestry as a commission-bearing input from the referral attribution resolver and immutable settlement snapshot; retain buyer identity only for order/customer operations.
- Restrict vertical referral beneficiary resolution to eligible merchant-side registration chains. Validate account role at the resolver and database boundary; do not rely only on planner input.
- Preserve complete ordered merchant route hops and equal horizontal distribution among distinct source/referring merchants only; exclude the final executing merchant from the horizontal reward cohort.
- Update planner, settlement writer, path-contribution ledger, migration guards, reversal/compensation logic, and role-scoped read models so customer accounts cannot receive referral rewards through direct or indirect paths.
- Replace customer-tree reward fixtures with merchant-only and no-merchant-attribution fixtures. Add negative tests for customer actors/ancestors and ensure the full referral pool remains conserved between held merchant rewards and correctly classified surplus.
- Audit historical rows without rewriting immutable allocations or inventing new beneficiaries. Existing settled/held facts require a separately evidenced migration/reconciliation plan; do not retroactively pay or claw back funds automatically.
- Keep the writer fail-closed until all schema, role, route-lineage, atomicity, idempotency, reversal, and populated-database compatibility gates pass.

## Status

**DECISION RECORDED — BRANCH IMPLEMENTATION PRESENT; EXACT-HEAD CI VERIFIED; PRODUCTION NOT VERIFIED.** The implementation evidence below supersedes the initial unimplemented checkpoint. The branch remains Draft and unmerged; no production migration, historical financial rewrite, payout, reserve release, or deployment has occurred.


## Implementation and regression evidence — 2026-11-06

- Runtime referral attribution no longer loads customer registration ancestry as a commission-bearing input. The versioned settlement snapshot keeps the legacy customer ancestry slot explicitly empty; the builder rejects customer ancestry evidence.
- The vertical registration-referral tree is merchant-only. The resolver and migration guard enforce merchant-role beneficiaries within verified merchant ancestry.
- Horizontal transaction referral evidence remains tied to the full ordered merchant route for the fulfilled order. The existing v2 A→B→C database-guard test verifies accepted route evidence and rejects forged, missing, reordered, unrelated-order, wrong-allocation, and wrong-chain evidence.
- Migration 0153 enforces empty customer ancestry on new settlement snapshots, merchant-role/verified-merchant-ancestry beneficiaries, and merchant-only path contribution rows. Migration 0154 updates the v2 attribution snapshot guard introduced in 0149; both are present and complementary.
- Added direct SQLite regression coverage: an otherwise valid v2 route snapshot is rejected if a caller injects customer ancestry; customer path contribution inserts are rejected; and a customer-role aggregate referral beneficiary is rejected at the database boundary.
- Exact PR #72 head `6f32103147b6902a90d40cf29999220ba21e0800`: CircleCI `ci/circleci: verify = success`. This verifies the configured branch checks, not production D1 behavior.
- No historical rows were rewritten or reallocated. The branch remains Draft and unmerged; no payouts, clawbacks, reserve releases, production migrations, or deployments were performed.


## Horizontal beneficiary clarification — owner decision 2026-11-05

The final executing merchant is not a horizontal referral beneficiary. For a route A→B→C where C executes the sale, A and B divide the horizontal component equally; C receives no horizontal referral commission. The terminal merchant and final hop remain in the immutable route evidence and continue to participate in merchant ancestry evidence for the separate vertical component. This correction supersedes any earlier document or test that included every original and receiving merchant in the horizontal cohort.


## Exact-head verification after horizontal executor exclusion — 2026-11-06

- Exact PR #72 head `6f32103147b6902a90d40cf29999220ba21e0800`: CircleCI `ci/circleci: verify = success`.
- Horizontal beneficiaries are now exactly distinct route source merchants; the final receiving/executing merchant is excluded. A→B→C pays A and B equally; C remains immutable route and vertical-ancestry evidence only.
- Migration 0155 enforces source-only beneficiary membership at the v2 snapshot database boundary. Tests cover terminal-beneficiary injection rejection, source-cohort validation, one-hop A→B, and A→B→C route roles.
- A writer-level SQLite regression seeds both merchant and customer registration ancestry and verifies that only the merchant path creates a vertical reward. Customer ancestry is not loaded into attribution or materialized.
- Exact-head CI verifies the configured branch checks; PR #72 remains Draft and unmerged. No production D1 migration, historical rewrite, payout, reserve release, or deployment occurred.


## TAHAWY path enforcement verification — 2026-11-06

The pure TAHAWY referral planner now independently rejects customer ancestry and customer-side entitlements, even if a caller bypasses the normal snapshot builder. The vertical TAHAWY pool is merchant-only, with exact pool conservation and merchant-chain distribution. Exact PR #72 head 6f32103147b6902a90d40cf29999220ba21e0800 reports CircleCI success. This remains branch-level held accounting only; no claim payout, conversion, or live-wallet transfer occurred.
