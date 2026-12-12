> **ARCHIVED — 2026-12-07.** Historical buyer-pays-full commission snapshot contract; not new-order payer authority.
> This file is preserved unchanged below as historical evidence only. It is not an active policy, architecture, priority queue, implementation status or authorization source. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

> **Current-policy notice — 2026-11-28:** This v4 buyer-pays contract is historical compatibility documentation only. New orders follow [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md): OFF allows order creation/acceptance with commercial snapshots only and blocks fulfillment; after the protected gate opens, the same accepted order is activated in place with v5 shared 1.25% buyer / 1.25% seller and exact TAHAWY snapshots derived from its original gross, quantity and currency-definition snapshot. No replacement order is created and commercial order fields remain unchanged. Gate opening does not authorize collection, settlement, payout, vault promotion, deployment, or public release.

# Historical v4 Buyer-Paid 2.50% Commission — Order Snapshot Contract

> **Compatibility notice — 2026-11-24:** This document records the historical v4 buyer-pays-full-2.50% contract and its implementation history. It is not the active payer policy for new orders. New v5 ordinary-sale orders use a shared payer split: buyer 1.25%, seller 1.25%, total 2.50%. Existing v4 snapshots remain immutable and must continue to validate under their original rule. Use MERCHANT-LISTED-PRICE-COMMISSION-POLICY.md and COMMISSION-ENTITLEMENT-CORE.md for current policy, and COMMISSION-PENDING-VAULT-DESIGN-20261124.md for gate-closed fulfillment.
>
> **Superseded gate note — 2026-11-28:** The earlier gate-independent behavior described here is no longer the current order lifecycle. The gate is default-OFF: new orders may be created and accepted with commercial snapshots only, but fulfillment is blocked while OFF. After ON, the same accepted order is activated in place from its original commercial snapshot before fulfillment; no replacement order is created. This amendment does not authorize collection, payout, settlement, reserve release, pending-vault promotion, production migration, or deployment.


**Status:** Implemented in branch code as the prepared post-launch buyer-paid 2.5% order contract, including API, database guards, checkout display, and local Worker/D1 regression coverage. The project is not launched; no qualifying sales/completed transactions have occurred and no commission has been collected. This contract must not be treated as an active pre-launch charge. CircleCI `ci/circleci: verify` passed for corrected test commit `400938c4256eceb1c208197dee2b9093513d5b1a` and documentation head `cc355dd03665148c8d4077856e138cb41f833378`. A subsequent audit added explicit coverage for the separately guarded authenticated customer identity link. CircleCI `ci/circleci: verify` passed on that test commit `ab2a1b2affd327996e7c8470ab164221d64aa918`. CircleCI `ci/circleci: verify` passed on code/test head `961203f423a25b88378187e8716a1f79967512f6` and documentation head `99b04010c087560b7b3c14332b625cde1e33c73b`. Production D1 upgrade/concurrency and payment collection remain unverified. Production D1 upgrade/concurrency and payment collection remain unverified.  
**Scope:** Ordinary completed sales only. Auction policy remains separately gated.

## 1. Governing policy

- Commission is **2.50% of eligible gross sale value**, calculated from the merchant-listed sale amount before commission.
- After explicit project launch and activation of this approved checkout flow, the **buyer bears the entire commission**. Seller commission contribution is zero. This payer rule is dormant before launch.
- The merchant-listed product price remains unchanged and visible as its own line.
- After launch, the buyer sees the commission as a separate fee line before confirming the order; before launch, no commission fee line or price difference is shown.
- After launch, buyer payable amount is gross sale value plus the separate commission. Before launch, buyer payable amount is only the merchant gross sale value.
- Internal distribution of the total commission remains 50% project / 20% registration-referral tree / 20% transaction referral / 10% Association. Payer responsibility does not change component allocation.
- Calculate the fee once on the full order gross using integer minor units and half-up rounding. Do not round per unit, calculate from profit, or apply the rate to a total that already includes the fee.

## 2. Existing schema invariant that must remain intact

Current migration \`0009_order_snapshot_integrity.sql\` requires:

\`orders.total_minor = orders.unit_price_minor * orders.quantity\`

Current order creation also stores \`commission_basis_minor\` as the same merchant gross basis. Do not repurpose \`total_minor\` to mean buyer payable total; doing so would violate the established order arithmetic and historical snapshot contract.

The schema retains:
- \`unit_price_minor\`: merchant-listed unit price;
- \`total_minor\`: merchant gross subtotal, unchanged;
- \`commission_basis_minor\`: eligible gross commission basis;
- a separate immutable buyer commission amount;
- a separate immutable buyer payable total.

## 3. Required immutable order snapshot

The coordinated migration/runtime change must persist, at order creation:

- \`commission_rate_rule_version = commission-rate-v2-250bp\`;
- \`commission_rate_basis_points = 250\`;
- \`commission_payer_rule_version = commission-payer-v1-buyer-full-fee\`;
- \`commission_payer = buyer\`;
- \`commission_split_rule_version = commission-split-v2-50-20-20-10\`;
- \`buyer_commission_minor = round_half_up(commission_basis_minor * 250 / 10000)\`;
- \`seller_commission_minor = 0\`;
- \`buyer_payable_total_minor = total_minor + buyer_commission_minor\`.

All amounts must be exact safe integers in the order currency's minor unit. The future migration must not infer or backfill payer/rate snapshots for historical orders. Existing rows retain NULL/unknown snapshot provenance.

The current product-entry path is EGP-only. Until a versioned currency-precision registry is approved and propagated, new order snapshot writes for unsupported currencies must fail closed; do not infer precision from runtime \`Intl\` metadata.

## 4. Database guards

The migration must:
1. Validate the complete snapshot on insert: policy versions, buyer payer, 250 bps, exact half-up fee, seller fee zero, gross basis equality, and buyer payable total arithmetic.
2. Make all new snapshot fields immutable from insert onward.
3. Reject partial snapshots (some fields populated while others are NULL).
4. Preserve legacy rows with no snapshot without rewriting them.
5. Keep order lifecycle transitions and the existing \`total_minor = unit_price_minor * quantity\` invariant unchanged.
6. Bind commission allocation creation to the same order gross, currency, rate version and split version.
7. Ensure idempotent order retries return the originally persisted fee snapshot; never recalculate an existing order under a newer policy.

## 5. Runtime and UI integration

- Order placement calculates the full-order gross and buyer fee once, then writes the order and complete snapshot in the same atomic D1 batch.
- The order response and retry response return merchant gross, buyer commission, and buyer payable total as distinct fields.
- Storefront checkout shows three separate values: merchant subtotal, SWENETR commission payable by buyer, and buyer total.
- Merchant product listing price and merchant dashboard base sales remain based on the merchant-listed price; do not silently increase or reduce the merchant's listed price.
- Fulfillment uses the immutable gross/rate/split snapshot and must not derive the commission from \`buyer_payable_total_minor\`.
- No payment collection or payout is enabled by this contract.

## 6. Required regression matrix

- 2.50% arithmetic on a single item and multi-item order, rounding once on full gross.
- Boundary values around half-minor-unit rounding and safe-integer overflow.
- Buyer pays 100% of commission; seller contribution is exactly zero.
- Buyer payable total equals gross plus commission; gross remains equal to \`unit_price_minor * quantity\`.
- Insert rejects incorrect payer, rate, policy version, fee, split version, or payable total.
- Any post-insert mutation of snapshot fields is rejected.
- Legacy orders remain unchanged and retain unknown/null payer snapshot.
- Idempotency replay returns the original stored snapshot.
- Fulfillment allocation uses gross, not buyer payable total, and is exactly once.
- Clean and populated SQLite migrations; local Wrangler D1 migration apply twice; built Worker/D1 integration; exact-head CircleCI.

## 7. Explicit non-goals and gates

- No auction rate or auction payer/allocation is inferred here.
- No historical buyer charge or restatement is due. No qualifying historical sales/completed transactions exist. The 1.00% → 2.50% change is a forward launch-policy replacement only; preserve historical schema/records without creating correction entries, receivables, reserves, or backdated entitlements.
- No real-money collection, payout, reserve release, FX, TAHAWY conversion, or production migration is authorized.
- Do not integrate the separate PR #50/#51/#52 equal buyer/seller split unchanged; it conflicts with the buyer-pays decision.


## Implementation checkpoint — 2026-11-05

- Added `migrations/0153_buyer_paid_commission_order_snapshot.sql`: legacy rows retain NULL snapshots; new order writes opt into a validated immutable snapshot through `commission_snapshot_required=1`; database guards enforce buyer payer, 250 bps, 50/20/20/10 split version, full buyer fee, zero seller fee, gross preservation, and buyer payable arithmetic.
- Updated `placeOrder` to compute the buyer fee from the complete gross order basis and persist the snapshot in the same stock/order/event batch. Idempotent and concurrent retry paths return the stored snapshot instead of recalculating it.
- Updated storefront checkout to show merchant gross, the separate 2.50% buyer commission, and buyer payable total. The merchant-listed unit price and `orders.total_minor` remain unchanged.
- Unsupported non-EGP order currencies fail closed until the currency precision registry is approved and propagated.
- Added database migration regression coverage for valid, partial, invalid-payer, invalid-rate, incorrect-fee, incorrect-total, immutable, legacy-null, and unsupported-currency cases.
- Exact working-branch head `241b1c3713a0b174442da1abda6a1f8e6949a89f` reports CircleCI `ci/circleci: verify = success`.
- **Still not done:** project launch/public release, real payment collection, payment-provider integration, production D1 migration, live concurrency acceptance, seller payout, auction fee implementation, or FX/currency-registry activation. No historical financial restatement is required or authorized because there are no qualifying historical sales.


## Fulfillment binding implementation checkpoint — 2026-11-05

- Added `hasValidBuyerPaidCommissionOrderSnapshot`, which validates the complete stored policy/payer/rate/split/gross/fee/payable/seller-net contract using the same pure arithmetic function as checkout.
- The fulfillment API reads all snapshot fields and rejects missing, legacy, partial or mismatched snapshots before creating or replaying a commission allocation.
- Added migration `0154_commission_allocation_order_snapshot_guard.sql`: for snapshot-required orders, commission allocation inserts must match the exact order gross, currency, 250bp rate version, buyer payer, split version, commission total, zero seller fee, buyer payable total and seller net. A second trigger requires a matching allocation before a snapshot-required order can become fulfilled.
- The migration intentionally does not rewrite or initialize legacy orders whose snapshot flag is zero. The runtime fails closed for those orders pending separate owner-reviewed reconciliation.
- Added tests for the complete snapshot validator, valid allocation/fulfillment, and a tampered order payer snapshot rejected at the allocation database boundary. Updated the Worker/D1 fixture orders and local D1 trigger smoke checks.
- Exact head `d31b3353b0446e897e40f3fb0e7668a61ab18226`: CircleCI `ci/circleci: verify = success`, including full Bun tests, local D1 migration apply twice, Worker build and RPC integration harness.

**Remaining gates:** test migration 0154 against a populated production-like copy, run D1 concurrency/rollback stress on the supported environment, reconcile legacy accepted orders without snapshots, and obtain approval before any production migration. No collection, payout, reserve release or historical restatement execution is enabled.


## Economic and attribution snapshot immutability follow-up — 2026-11-09

A focused review found that the original 0153 guard protected the newly added commission payer/rate/amount fields, while the order's underlying gross basis and currency were not all covered by that trigger. The earlier quantity/unit-price arithmetic guard and post-allocation attribution guard did not provide a complete insert-to-fulfillment immutability boundary for every new buyer-paid order.

- Added migration `0182_buyer_paid_order_economic_snapshot_immutable.sql`.
- For orders with `commission_snapshot_required=1`, the migration prevents updates to product, merchant, quantity, merchant unit price, merchant gross total, commission basis, currency, referral code, and canonical product identity.
- The guard does not block order status transitions or ordinary non-financial customer/order workflow fields.
- Legacy orders with `commission_snapshot_required=0` are deliberately outside this new trigger and remain subject to their separate manual-reconciliation controls.
- Added `tests/buyer-paid-order-economic-snapshot-immutable.test.ts` covering currency/basis mutation, coordinated gross/quantity/price mutation, product/merchant reassignment, referral attribution mutation, status transition, and foreign-key integrity.
- The corrected migration enumeration and direct `canonical_product_id` mutation test passed CircleCI on `400938c4256eceb1c208197dee2b9093513d5b1a`; documentation head `cc355dd03665148c8d4077856e138cb41f833378` also passed.
- Migration `0070_order_customer_account_link.sql` independently freezes `customer_user_id`. A follow-up regression now explicitly asserts that this authenticated customer attribution cannot be changed after order creation; CircleCI `ci/circleci: verify` passed for that assertion on `ab2a1b2affd327996e7c8470ab164221d64aa918`.


## Test-harness correction — 2026-11-09

A post-CI source audit found that the new regression test's migration filename regular expression was over-escaped, so it would not enumerate the SQL migration set. The test now uses the correct digit/SQL filename matcher and explicitly attempts to mutate `canonical_product_id`. The earlier CircleCI success is not treated as validation of this corrected test. CircleCI `ci/circleci: verify` reports success for corrected test commit `400938c4256eceb1c208197dee2b9093513d5b1a` and documentation head `cc355dd03665148c8d4077856e138cb41f833378`.


## Authenticated customer identity immutability regression — 2026-11-09

The order snapshot review confirmed that `customer_user_id` is guarded separately by migration `0070_order_customer_account_link.sql`, rather than by migration 0182. Added a direct mutation assertion to `tests/buyer-paid-order-economic-snapshot-immutable.test.ts` to ensure that the pre-existing identity trigger rejects changing a buyer's authenticated account link. The test is committed in `ab2a1b2affd327996e7c8470ab164221d64aa918`; exact-head CircleCI is pending.


## Persisted snapshot currency validation — 2026-11-09

The runtime snapshot validator previously checked rate, payer, arithmetic, split, and gross consistency but did not independently inspect the persisted order currency. The insert trigger already restricts current new ordinary-sale snapshots to EGP and the economic snapshot guard freezes currency, but the runtime validator now also requires `currency === 'EGP'` as a fail-closed defense-in-depth check. `updateOrderStatus` passes the stored currency into the validator, and the pricing regression rejects an otherwise valid snapshot changed to USD. Code commits: `f446ebc346dc8822e89a64b3cb87a03d774f178b`, `6b481639203c665f1b3cdc82408c1c3e44a2ae58`, and `961203f423a25b88378187e8716a1f79967512f6`. CircleCI `ci/circleci: verify` passed on exact code/test head `961203f423a25b88378187e8716a1f79967512f6` and documentation head `99b04010c087560b7b3c14332b625cde1e33c73b`.


## Idempotent retry snapshot revalidation — 2026-11-09

The order-placement idempotency replay path now reloads the complete persisted buyer-paid snapshot and, when `commission_snapshot_required=1`, validates the original unit price, quantity, currency, gross, commission basis, policy/rate/payer/split versions, fee amounts, buyer payable total, and seller net before returning success. A malformed or inconsistent new snapshot fails closed; the retry does not recalculate a new fee or create another order. Legacy rows with `commission_snapshot_required=0` remain on their separate historical path and are not backfilled. Code commit: `d6ff69cc0d98c68f049af69a5a464b6483ee1595`. CircleCI `ci/circleci: verify` passed for that code commit and plan/documentation head `4330844abeb9c0c786ff1b43f8233e81d03a2f1b`. The newest documentation-only head is checked separately.


## Order idempotency-key immutability — 2026-11-09

A focused retry-identity review found that migration 0060 created a unique index for `orders.idempotency_key` but did not prevent later mutation. Replacing or clearing a committed order's key could make a retry with the original key appear to be a new request. Added migration `0183_order_idempotency_key_immutable.sql` to reject any change to the key, including NULL-to-value initialization after insertion. The regression fixture now starts with a non-NULL key and verifies replacement is rejected. This preserves legacy NULL keys without backfilling them. Code/migration commits: `62d37936ac424dc7bca420063ef224440d5d0b44`, `3f00b81d8710e59b3df3c3ae49965850282633e6`, `385fdc157c091b03d0ee85700d4b01d41a0af552`. CircleCI `ci/circleci: verify` passed for migration commit `62d37936ac424dc7bca420063ef224440d5d0b44`, trigger-test commit `3f00b81d8710e59b3df3c3ae49965850282633e6`, and the non-NULL-key regression commit `385fdc157c091b03d0ee85700d4b01d41a0af552`.


## Registration referral algorithm snapshot regression — 2026-11-09

The broader order-attribution audit confirmed that `referral_tree_rule_version` is separately frozen by migration `0161_registration_tree_weighting_version_snapshots.sql`. Added a direct mutation assertion to the same order-integrity regression, ensuring a committed order cannot be reinterpreted under a different vertical referral weighting algorithm. Test commit: `6e06b0856b3f462fa1f2cf1b8162260e568d9eac`; CircleCI `ci/circleci: verify` passed for that test commit and documentation head `3d1bce676d13d05434e6bb1939ff20f578f89ec9`.


The migration-0183 regression was extended to cover both identity cases: changing a previously stored non-NULL key is rejected, and a legacy order with a NULL key cannot be assigned a new key after insertion; the NULL remains unchanged. Test commit `ea902366a4ef45895630e0389f597582df1b00e1` passed CircleCI; the later integrated Worker/D1 test and documentation head `aca3b6c3020c34f2534ced93bc6e1eb1eb2f2402` also passed CircleCI. The newest documentation-only head is tracked separately.


## Corrupted-snapshot idempotent retry Worker regression — 2026-11-09

Extended `scripts/test-http-rpc-security.mjs` to exercise the actual `placeOrder` Worker RPC against disposable local D1: after creating a valid same-key order, the test deliberately drops only the commission-snapshot immutability trigger and tampers with `buyer_commission_minor`; replaying the original idempotency key must fail closed and leave stock/order/event counts unchanged. This tests the new retry validator at the real server-function boundary rather than only its pure helper. Commit `ede708072de3a30f5b60040c665630b02f379cf3`; CircleCI `ci/circleci: verify` passed on exact branch head `aca3b6c3020c34f2534ced93bc6e1eb1eb2f2402`, including this Worker/D1 regression. The deliberate trigger removal occurs only in the disposable local test database.


## Pre-launch activation audit — open discrepancy, 2026-11-21

The controlling owner instruction is that no commission or buyer/project price difference is to be applied before explicit launch. A source read of the current working branch found that the checkout currently renders the 2.5% buyer-fee preview in `src/routes/index.tsx`, and `placeOrder` currently calculates and persists the buyer-paid 250bp snapshot in `src/lib/api/order.functions.ts` for new branch orders. The branch has not been publicly deployed and no qualifying real transactions or collections have occurred, so this is not evidence of a live customer charge.

**Implementation gap:** the current branch does not yet contain a launch-state feature gate around that preview/snapshot path. The policy documents now say the fee is dormant before launch, but the branch code would show/calculate it if this checkout path were exposed or used in a pre-launch environment.

No code change was made in this audit because adding a launch gate would change checkout/order activation behavior beyond the requested rate-only policy replacement. Before any preview/public exposure or launch, obtain the owner's explicit decision whether to add a default-off launch gate that hides the fee and prevents commission snapshot creation until activation. Until then, do not deploy or expose this branch checkout as a live ordering surface.


## Corrective source audit — pre-launch commission gate is present, 2026-11-21

The earlier section titled **“Pre-launch activation audit — open discrepancy”** is superseded by this source-level reinspection. The current working-branch files do contain a default-off launch gate:

- `src/lib/commerce/commission-launch-gate.ts` enables the fee only when the protected server binding `SWENETR_COMMISSION_LAUNCH_ENABLED` is exactly the string `"true"`. Missing, malformed, differently-cased, or whitespace-padded values remain disabled.
- `src/lib/bindings.server.ts` declares the launch switch as a server/Worker binding, not a client-controlled setting.
- `src/lib/api/product.functions.ts` exposes a private/no-store read of the server-derived launch status. The storefront uses this value to suppress the fee preview while the switch is off.
- `src/lib/api/order.functions.ts` independently reads the protected server binding. It does not trust the client flag: a stale/mismatched client value is rejected. With the gate off, the order keeps the merchant-listed gross total, sets `commission_snapshot_required=0`, and leaves all buyer-fee snapshot fields null. The 250bp calculation is invoked only when the protected launch switch is on.
- The storefront's pre-launch message states that no fee is added and no commission snapshot is stored. The ordinary order remains an unpaid order request; this gate does not enable payment collection.

The pure gate regression in `tests/commission-launch-gate.test.ts` verifies fail-closed behavior for absent, false, malformed, differently-cased, and whitespace-padded values, and accepts only exact `"true"`.

**Disposition:** the previously recorded source-level implementation gap is resolved in the current branch source; no new launch-gate code change is required. The owner's policy remains controlling: 2.5% applies only after explicit launch, with no pre-launch buyer/project fee, price uplift, collection, or historical restatement. The launch switch must remain unset/false until the owner explicitly authorizes launch. A deployment environment's actual secret/variable value and an exact-head Worker/D1 regression proving the disabled path are not independently verified by this source inspection; keep those as open verification items. No production setting, transaction, commission record, reserve, payout, or deployment was changed by this audit.

## Isolated Worker checkout test alignment — 2026-11-21

A follow-up static review found that the Worker/D1 security harness was not aligned with the newly required launch-state input: its 22 `placeOrder` RPC calls omitted `commissionLaunchEnabled`, while the server validator requires a boolean and the test fixture asserts a complete 250bp snapshot. Its isolated Wrangler config also omitted the protected launch variable, which correctly defaults to disabled. The harness therefore could not reliably exercise the intended post-launch commission path.

Corrected only the disposable test harness:

- `wrangler.http-rpc-test.jsonc` now sets `SWENETR_COMMISSION_LAUNCH_ENABLED="true"` for this isolated test Worker and its synthetic local D1 database only.
- `scripts/test-http-rpc-security.mjs` now routes all 22 order-placement calls through a helper that supplies `commissionLaunchEnabled: true`, matching the isolated server binding.
- Production/default configuration and the server-side fail-closed launch gate are unchanged. No production secret, deployment variable, order, commission record, reserve, payout, or public release was touched.

The corrected files were fetched again after writing; the helper delegates to the real RPC function, all 22 order calls use it, and the isolated config contains the explicit test-only opt-in. At the time this paragraph was first added, CircleCI was pending. The later exact-head result is recorded in the following section: commit `dcb21054e04b3e9510ea9794a444949667493f71` completed `ci/circleci: verify` successfully.
## CircleCI exact-head verification and branch-lineage hold — 2026-11-21

CircleCI combined status for commit `dcb21054e04b3e9510ea9794a444949667493f71` is **success** (`ci/circleci: verify`). The branch's `.circleci/config.yml` confirms that this single `verify` job executes, in order, frozen Bun dependency installation, UI/adaptation checks, lint, typecheck, the discovered TypeScript test suite, local D1 migration smoke test, interrupted-migration rollback rehearsal, D1 backup/restore rehearsal, Cloudflare Worker build, server-transport check, currency-precision runtime test, HTTP/RPC security integration test, and production bundle build. The Worker/RPC test is included for `fix/commission-reserve-terminal-states`; it was not skipped by the branch filter. Thus the exact-head successful CircleCI job covers the corrected isolated commission-enabled Worker test harness as well as the rest of the listed verification steps.

This proves the CircleCI job completed successfully on the cited commit. It does not prove production deployment variables are set, authorize launch, or constitute a deployment. The production commission gate remains default-off until the owner explicitly authorizes launch.

A separate comparison of `main` against `fix/commission-reserve-terminal-states` reports a **diverged** history (`ahead_by=9206`, `behind_by=62`). Treat this as a repository-lineage/reconciliation blocker: do not merge, rebase, force-push, or reset either branch until the intended canonical branch and ancestry are explicitly resolved. This audit made no branch-history changes.