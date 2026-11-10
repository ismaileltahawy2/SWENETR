# PDSE P0-A — Order-to-Financial-Descendant Provenance Audit

**Checkpoint:** 2026-11-10  
**Status:** source-backed lineage audit and acceptance contract; no implementation authorization  
**Upstream dependency:** approved immutable currency-definition release tuple  
**Required tuple:** `(currency, currency_minor_digits, currency_definition_release_id)`

## 1. Scope and evidence inspected

This audit follows the existing product/order snapshot through fulfillment allocation, component accruals, reserves, Association, Referral Tree, Transaction Referral, Budget Surplus, FX reporting conversion and TAHAWY claim aggregation.

Source evidence:
- `src/lib/api/commerce.functions.ts`, blob `8466f381fe78f9db6fa9894e2f6ca11bdffe2b0c`
- `src/lib/commerce/referral-settlement-writer.ts`, blob `c0f0619fb769d4cd849be2f91f6f51af2be5a3d7`
- `src/lib/commerce/referral-settlement-snapshot.ts`, blob `e851c2102df976112f31b7f52b1dbef81b9024dd`
- `src/lib/commerce/referral-settlement-attribution.ts`, blob `615691eb97b4ca84dfd9bd10dd2d1596adb36bd8`
- `src/lib/commerce/currency-conversion-writer.ts`, blob `bf1bd261d4a3e04d6ca4414765ce84b667c0fe5c`
- `src/lib/commerce/currency-minor-units.ts`, blob `42ec5715cf92456f025e692be7e586b21b328f0e`

## 2. Observed lineage and gaps

| Source family | Current source-backed behavior | Missing provenance / required extension |
|---|---|---|
| Order → commission allocation | Fulfillment reads order currency and `commission_basis_minor`; inserts allocation with currency, gross and component minor amounts in guarded batch | Allocation does not carry source-time minor digits or release ID. Add the exact order tuple and require source-order/allocation equality in insert predicate and readback |
| Four commission TAHAWY component accruals | Four held rows (project, Referral Tree, Transaction Referral, Association) are created in the fulfillment batch with currency and rule version | No source-time precision digits/release ID. Carry the exact allocation tuple; do not recalculate from runtime Intl |
| Referral reserve | Combined Referral Tree + Transaction Referral amount is held in a reserve row with allocation linkage | Reserve has amount and allocation identity but no explicit tuple in the inspected writer. Resolve through immutable allocation FK/identity and include tuple in read model/readback; do not independently resolve precision |
| Association minor-unit rewards/reserve/surplus | Fulfillment writes rewards/reserve/Surplus with currency and allocation identity; minor-unit conservation is checked against allocation | No explicit digits/release ID in descendants. Inherit the allocation tuple and verify exact equality in write guards/readback |
| Association TAHAWY rewards and TAHAWY surplus | Held beneficiary awards and fractional remainder carry currency, amount and allocation linkage; fulfillment checks exact expected counts and component values | No source-time digits/release ID. Preserve the tuple through claim source resolution; do not treat TAHAWY quantity as fiat or use runtime precision as historical truth |
| Referral Tree rewards and path contributions | Dedicated settlement writer derives rows from verified attribution; stores currency, rule versions, ancestry/path evidence, beneficiary aggregate and exact readback | Expected rows and persisted rows contain currency but no minor digits/release ID. Extend snapshot, bulk insert columns, exactReadback key sets and replay equality with allocation tuple |
| Transaction Referral rewards and route-role evidence | Dedicated writer stores currency, beneficiary aggregate, route participant roles/hop evidence, reclassifications and exact readback | Currency only; no source precision/release identity. Extend reward, route evidence and reclassification identity/readback with the same immutable allocation tuple; route evidence remains non-monetary |
| Referral Budget Surplus and reserve reclassification | Referral writer stores currency and amount, source allocation/reserve and exact destination/reclassification readback | No precision digits/release ID in destination rows. Inherit allocation tuple; never combine with a different release merely because currency code matches |
| FX reporting/comparison conversion | Conversion writer stores source/target minor digits, immutable rate snapshot ID, rounding rule and conversion rule version; checks digits against current runtime Intl | No source/target currency-definition release IDs. Runtime Intl is not historical provenance. Add independent source and target release IDs, validate them against approved purpose-scoped releases, and include them in idempotency/readback. Settlement remains disallowed |
| TAHAWY aggregation claim | Claim reads held source entitlement, stores source amount/currency/minor digits and uses first-primary session; cash settlement and issuance are disabled | Claim currently derives digits from current runtime Intl and does not preserve source release ID. It must inherit the exact source entitlement/allocation tuple and include it in claim idempotency/readback. Never recompute historical digits at claim time |

The observed pattern is consistent: current financial writers preserve currency code and monetary integer amounts, and some paths preserve digits; none of the inspected downstream writer payloads carries a complete immutable source-time release tuple.

This is not evidence that current EGP-only arithmetic is already wrong or that a balance is missing. It is a provenance limitation that blocks safe multi-release/multi-currency activation and historical precision reconstruction.

## 3. Canonical propagation rule

The immutable tuple originates at the verified product and is snapshotted by the order. It then propagates unchanged:

`Product → Order → Commission Allocation → Component Accruals / Reserves / Association / Referral / Surplus / TAHAWY`

For an FX conversion, source and target are separate identities:

`(source_currency, source_minor_digits, source_release_id)`
and
`(target_currency, target_minor_digits, target_release_id)`

A currency code match is not sufficient to merge rows across release identities. Rule version, FX rate snapshot and source release identity remain separate dimensions.

No downstream writer may:
- derive historical source precision from current `Intl`;
- silently default missing digits to 2;
- infer a release ID from a currency code or rate snapshot;
- substitute the currently active release for a product/order's pinned release;
- merge aggregates across different release IDs;
- backfill legacy rows without independently verifiable source evidence.

## 4. Writer-specific acceptance requirements

1. **Fulfillment allocation:** source order tuple must be selected from first-primary authoritative state; allocation insert predicate binds the full tuple; exact readback checks all tuple fields; immutable source/order values remain unchanged.
2. **Component accruals/reserves:** each dependent row inherits allocation tuple exactly; replay and terminal-state guards compare it; held status remains distinct from paid status.
3. **Association:** minor-unit rewards, held remainder, TAHAWY rewards and TAHAWY surplus preserve separate amount domains and the same source tuple. Conservation remains per source allocation; no TAHAWY/minor-unit netting.
4. **Referral settlement:** snapshot, expected payload, bulk insert, reserve reclassification, all beneficiary/path/route evidence, surplus, audit and exact readback use the same tuple. The tuple is provenance, not an additional entitlement.
5. **FX:** source and target releases are independently validated for the conversion purpose; idempotency identity includes both release IDs and both precision values; reporting/comparison remain non-settlement only.
6. **TAHAWY claim:** claim inherits source release from its entitlement/allocation chain. Claim-time runtime precision lookup must not overwrite source provenance. Existing disabled issuance/live-wallet behavior remains unchanged.
7. **Read models/UI:** all monetary DTOs expose complete tuple or explicit unknown state; aggregation partitions by the full tuple; formatting uses the row's pinned digits; unknown historical amounts are excluded from precision-dependent totals and visibly classified as unknown.

## 5. Cross-family test matrix

- Create one product/order under release R1; assert every allocation, component accrual, reserve and descendant preserves R1.
- Activate R2; existing R1 order and descendants remain R1.
- Same currency code and same digits under R1/R2 remain separate aggregation groups.
- Retry each writer with identical tuple reuses exact prior rows; changed release/digits under same idempotency identity conflicts.
- Lost acknowledgement requires exact tuple readback before success.
- Attempt to insert one descendant with a mismatched release ID or digits; transaction fails closed.
- Association minor-unit and TAHAWY conservation are checked independently with exact beneficiary sets and explicit held remainder.
- Referral Tree path and Transaction Referral route evidence remain intact while aggregate rewards inherit tuple; no route role becomes a monetary entitlement.
- FX conversion preserves two independent release tuples and cannot be used for settlement.
- TAHAWY claim preserves source tuple even if runtime Intl metadata changes.
- Unknown legacy source tuple remains unknown and is excluded from precision-dependent aggregates; no assumed EGP/2.
- Full populated-migration tests preserve existing values; hosted first-primary D1 concurrency and lost-ack tests are separate evidence requirements.

## 6. Execution gate

**Completed:** static source trace and a unified propagation contract for all inspected downstream source families.

**Still blocked:** source/legal clearance, canonical release/purpose/event schema, governance lifecycle decisions, initial release approval, populated migration design, source-specific writer implementation authorization, and hosted D1 concurrency evidence.

**Not authorized:** any runtime source change, schema/migration, backfill, registry seed/activation, financial writer, ledger update, UI/API implementation, payout, reserve release, merge or deployment.

This document changes no commission rate, entitlement, distribution, reserve, payout, currency rule or historical financial state.
