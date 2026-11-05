# Owner decision — customer referral exclusion

**Decision date:** 2026-11-06  
**Scope:** commission attribution, vertical registration referrals, horizontal stockout routing, and referral settlement.

## Binding policy

1. A customer account participates in commerce as a buyer only. Customer participation, customer referral codes, customer registration ancestry, and customer-side horizontal activity create **no commission entitlement**.
2. Horizontal transaction referrals are merchant-only. A merchant may route a sale to another trusted merchant when its stock is exhausted, or the system may select an eligible trusted merchant to rescue the sale. The route must be recorded as an order-specific, ordered merchant path.
3. The horizontal transaction-referral pool is attributable only to distinct eligible merchants actually evidenced as participants in that order's route. It is not attributable to the buyer and must not be inferred from buyer identity or customer referral ancestry.
4. The vertical registration-referral pool must not pay customer accounts. Only independently verified eligible merchant-side registration ancestry may receive that component. The existing fallback principle applies: if only the merchant side has eligible attribution, it receives the full vertical component; if no eligible merchant ancestry exists, the amount remains held and is classified to the appropriate owner-only Budget Surplus reason after the settlement's accounting guards pass.
5. The customer may not receive a referral commission merely for placing an order, sharing a code, participating in a route, or being the source of buyer attribution. Customer referral ancestry must be excluded from reward planning, snapshots, settlement writes, reversals, and customer-facing earnings views.
6. These rules do not change the approved 2.5% eligible gross-sale commission rate, the 50/20/20/10 component split, the buyer-pays-commission rule, or the Association component. They change only referral beneficiary eligibility and attribution.
7. All referral rewards remain held. This decision does not authorize reserve release, payout, production migration, deployment, or merge.

## Required implementation and acceptance work

- Remove customer ancestry as a commission-bearing input from the referral attribution resolver and immutable settlement snapshot; retain buyer identity only for order/customer operations.
- Restrict vertical referral beneficiary resolution to eligible merchant-side registration chains. Validate account role at the resolver and database boundary; do not rely only on planner input.
- Preserve complete ordered merchant route hops and equal horizontal distribution among distinct merchants that actually participated in that order's route.
- Update planner, settlement writer, path-contribution ledger, migration guards, reversal/compensation logic, and role-scoped read models so customer accounts cannot receive referral rewards through direct or indirect paths.
- Replace customer-tree reward fixtures with merchant-only and no-merchant-attribution fixtures. Add negative tests for customer actors/ancestors and ensure the full referral pool remains conserved between held merchant rewards and correctly classified surplus.
- Audit historical rows without rewriting immutable allocations or inventing new beneficiaries. Existing settled/held facts require a separately evidenced migration/reconciliation plan; do not retroactively pay or claw back funds automatically.
- Keep the writer fail-closed until all schema, role, route-lineage, atomicity, idempotency, reversal, and populated-database compatibility gates pass.

## Status

**DECISION RECORDED — IMPLEMENTATION NOT YET VERIFIED.** The current settlement branch still contains customer-ancestry planning/snapshot logic. No code, migration, or test is represented as changed by this decision record.
